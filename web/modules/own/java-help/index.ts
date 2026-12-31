import type { IslandPlace, IslandSpec, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import type { Item } from '../../shared/content.ts'
import { cannotStart, is32Bit, judge, memoryFor, type Range } from './advice.ts'
import { askGraphics, inVariables, missingVariables, namesFor, type Cards, type State, type Variables } from './graphics.ts'
import { strings } from './strings.ts'

interface Memory {
  maximum: number
}

interface Instance {
  id: string
  game_version: string
  loader: string
  loader_version?: string | null
  link?: unknown
  java_path?: string | null
  memory?: Memory | null
  custom_env_vars?: Variables | null
}

interface Java {
  parsed_version: number
  path: string
  architecture: string
}

interface AppEvents {
  on(type: 'process', handler: (event: { instance_id: string; event: string }) => void): () => void
}

type Part = 'memory' | 'install' | 'java' | 'graphics'

class Playing extends Error {}

interface Panel {
  box: HTMLElement
  settings: { instance: { value: Instance } }
  id: string
  mods: number | null
  isMemoryShown: boolean
  memory: { now: number; before: number; kept: Memory | null } | null
  java: { now: string; kept: string | null; before: number } | null
  isInstalling: boolean
  isWorking: boolean
  failed: { part: Part; isPlaying: boolean } | null
  isPlaying: boolean
  askedFor: string | null
  isSilent: boolean
  stop: Array<() => void>
}

interface KeptVariables {
  names: string[]
  hadNone: boolean
}

interface KeptValue {
  before: string | null
  after: string | null
}

type Kept = Record<string, KeptValue | KeptVariables>

const EDIT = 'plugin:instance|instance_edit'
const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK_COUNTS = 'plugin:instance|instance_get_linked_modpack_content_counts'
const INSTALL_JAVA = 'plugin:jre|jre_auto_install_java'
const READ_JAVA = 'plugin:jre|jre_get_jre'
const PROCESSES = 'plugin:process|process_get_by_instance_id'
const KEPT = 'kept.graphics'
const READ_AGAIN_MS = 2000
const FOCUS_AGAIN_MS = 400
const WARNING: Shape[] = [
  ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
  ['path', { d: 'M12 9v4' }],
  ['path', { d: 'M12 17h.01' }],
]

const gb = (mb: number) => Number((mb / 1024).toFixed(1))
const sizeOf = ({ from, to }: Range) => (from === to ? strings.size({ size: from }) : strings.range({ from, to }))

async function countMods(api: ReadyApi, { id, link, loader }: Instance): Promise<number | null> {
  if (loader === 'vanilla') return 0
  const [items, pack] = await Promise.all([
    api.contentQuery<{ contentItems?: Item[] | null }>(['instances', 'content', id])?.contentItems ?? api.appCommand<Item[]>(ITEMS, { instanceId: id }),
    link ? (api.contentQuery<Record<string, number>>(['linkedModpackContent', id, 'counts']) ?? api.appCommand<Record<string, number>>(PACK_COUNTS, { instanceId: id })) : { mod: 0 },
  ])
  if (link && !Object.keys(pack).length) return null
  return items.filter((item) => item.project_type === 'mod' && item.enabled).length + (pack.mod ?? 0)
}

const report = { memory: 'none', java: 'none', graphics: 'none' }

const settings: StrategyHooks = {
  ready(api) {
    const { os } = api.facts
    let panel: Panel | null = null
    let askedIn: Element | null = null
    let cards: Cards | null | undefined = os === 'macos' ? null : undefined
    const states = new Map<string, State>()

    const instanceOf = (open: Panel) => api.contentQuery<Instance>(['instances', 'summary', open.id]) ?? open.settings.instance.value
    const isRunning = async (id: string) => !!api.rootProvide<{ isStarting?(id: string): boolean }>('modrinth:instanceLaunchState')?.isStarting?.(id) || (await api.appCommand<unknown[]>(PROCESSES, { instanceId: id })).length > 0
    const nowPlaying = (open: Panel, isPlaying: boolean) => {
      open.isPlaying = isPlaying
      if (!isPlaying && open.failed?.isPlaying) open.failed = null
      if (panel === open) draw()
    }
    const refuseWhilePlaying = async (open: Panel) => {
      open.isPlaying = await isRunning(open.id)
      if (open.isPlaying) throw new Playing('the game runs')
    }

    const close = () => {
      for (const stop of panel?.stop ?? []) stop()
      panel = null
    }

    const current = (): Panel | null => {
      const box = document.getElementById('java-installation')
      if (panel && panel.box === box) return panel
      if (panel) close()
      if (!box) return null
      const settings = api.componentProvide<Panel['settings']>('modrinth:instanceSettings')
      const id = settings?.instance.value.id
      if (!settings || !id) return null
      const open: Panel = { box, settings, id, mods: null, isMemoryShown: false, memory: null, java: null, isInstalling: false, isWorking: false, failed: null, isPlaying: false, askedFor: null, isSilent: false, stop: [] }
      panel = open
      open.stop.push(api.onQueryChange(['instances', 'summary', id], draw))
      const stopEvents = api.rootProvide<AppEvents>('modrinth:appEvents')?.on('process', ({ instance_id: one, event }) => {
        if (one === id) nowPlaying(open, event === 'launched')
      })
      if (stopEvents) open.stop.push(stopEvents)
      isRunning(id)
        .then((isPlaying) => nowPlaying(open, isPlaying))
        .catch((e: unknown) => api.report(`running games not read (${message(e)})`))
      countMods(api, settings.instance.value)
        .then((mods) => {
          open.mods = mods
          if (panel === open) draw()
        })
        .catch((e: unknown) => api.report(`mods not counted (${message(e)})`))
      return open
    }

    const focus = (island: string) => {
      const target = document.activeElement === document.body ? document.querySelector<HTMLElement>(`[data-modranth-island="${island}"] button`) : null
      target?.focus({ preventScroll: true })
      return !!target
    }
    const change = async (open: Panel, part: Part, run: () => Promise<void>) => {
      if (open.isWorking || open.isPlaying) return
      const from = document.activeElement?.closest<HTMLElement>('[data-modranth-island]')?.dataset.modranthIsland
      open.isWorking = true
      open.failed = null
      draw()
      try {
        await refuseWhilePlaying(open)
        await run()
      } catch (e) {
        open.failed = { part: open.isInstalling ? 'install' : part, isPlaying: e instanceof Playing }
        if (!open.failed.isPlaying) api.report(`${open.failed.part} failed (${message(e)})`)
      } finally {
        open.isWorking = false
        open.isInstalling = false
        draw()
        if (from && !focus(from)) api.after(FOCUS_AGAIN_MS, () => focus(from))
      }
    }
    const edit = async (open: Panel, editInstance: Partial<Instance>) => {
      const { id } = open
      await refuseWhilePlaying(open)
      await api.appCommand(EDIT, { instanceId: id, editInstance })
      const key = ['instances', 'summary', id]
      const before = api.contentQuery(key)
      await new Promise<void>((resolve) => {
        const finish = () => {
          stopWatching()
          stopWaiting()
          resolve()
        }
        const stopWaiting = api.after(READ_AGAIN_MS, finish)
        const stopWatching = api.onQueryChange(key, () => {
          if (api.contentQuery(key) !== before) finish()
        })
        api.refreshQuery(key)
      })
      api.refreshQuery(['instances', 'list'])
    }

    const memoryNow = (open: Panel) => instanceOf(open).memory?.maximum ?? api.appSetting('memory')?.maximum ?? null
    const neededJava = (open: Panel) => {
      const { game_version: version, loader, loader_version: loaderVersion } = instanceOf(open)
      const major = api.contentQuery<number>(['instances', 'summary', open.id, 'recommended-java', version, loader, loaderVersion ?? null])
      const own = major ? api.contentQuery<Record<string, Java>>(['system', 'java-versions'])?.[major] : undefined
      return { major, own: own?.parsed_version === major ? own : undefined }
    }
    const readJava = (path: string) => api.contentQuery<Java | null>(['system', 'jre', path])
    const advice = (open: Panel) => {
      const now = memoryNow(open)
      const kib = api.contentQuery<number>(['system', 'memory', 'total'])
      const path = instanceOf(open).java_path
      const chosen = path ? readJava(path) : null
      if (now === null || !kib || open.mods === null || chosen === undefined) return null
      const total = kib / 1024 / 1024
      const range = memoryFor(open.mods, total)
      const java = chosen ?? neededJava(open).own
      const verdict = java && is32Bit(java.architecture) ? '32-bit' : range && judge(now / 1024, range, total)
      return range && verdict ? { now, total: Math.round(total), range, mods: open.mods, verdict } : null
    }
    const memoryLine = (open: Panel) => {
      const about = advice(open)
      if (open.memory && about?.now !== open.memory.now && !open.isWorking) open.memory = null
      if (!about || ((about.verdict === 'good' || about.verdict === 'more') && !open.isMemoryShown)) return null
      open.isMemoryShown = true
      report.memory = about.verdict
      return about
    }
    const setMemory = (open: Panel, size: number, now: number) =>
      change(open, 'memory', async () => {
        const kept = instanceOf(open).memory ?? null
        await edit(open, { memory: { maximum: size * 1024 } })
        open.memory = { now: size * 1024, before: now, kept }
      })

    const javaWarning = (open: Panel) => {
      const { java_path: path, game_version: version, loader } = instanceOf(open)
      const { major: needed, own } = neededJava(open)
      const java = path ? readJava(path) : null
      if (open.java && path !== open.java.now && !open.isWorking) open.java = null
      if (!needed || !path || !java) return null
      const isWrong = cannotStart(java.parsed_version, needed, version, loader)
      report.java = isWrong ? 'does not start' : 'fine'
      return { isWrong, version, loader, needed, now: java.parsed_version, path, own: own?.path }
    }
    const useJava = (open: Panel, about: NonNullable<ReturnType<typeof javaWarning>>) =>
      change(open, 'java', async () => {
        const read = async (path: string) => {
          const java = await api.appCommand<Java>(READ_JAVA, { path })
          if (java.parsed_version !== about.needed) throw new Error(`the app gave Java ${java.parsed_version}`)
          return java
        }
        let java = about.own ? await read(about.own).catch(() => null) : null
        if (!java) {
          open.isInstalling = true
          draw()
          java = await read(await api.appCommand<string>(INSTALL_JAVA, { javaVersion: about.needed }))
          open.isInstalling = false
        }
        if (panel !== open || instanceOf(open).java_path !== about.path) return
        await edit(open, { java_path: java.path })
        open.java = { now: java.path, kept: about.path, before: about.now }
      })

    const variablesNow = (open: Panel): Variables => instanceOf(open).custom_env_vars ?? api.appSetting('custom_env_vars') ?? []
    const programOf = (instance: Instance, own?: string): string | undefined => (os === 'windows' ? instance.java_path || own : undefined)
    const learnGraphics = async (program?: string): Promise<boolean> => {
      try {
        const answer = await askGraphics(api, { program })
        cards = answer.cards
        if (program && answer.state) states.set(program, answer.state)
        report.graphics = cards?.way ?? 'one card'
        return true
      } catch (e) {
        api.report(`graphics cards not read (${message(e)})`)
        return false
      }
    }
    const learnEarly = () => {
      const roots = cards === undefined ? [...document.querySelectorAll('[data-modal-root]')] : []
      const settings = roots.find((root) => [...root.querySelectorAll('button')].some((button) => button.textContent?.trim() === api.t('instance.settings.tabs.java.label'))) ?? null
      if (settings === askedIn) return
      askedIn = settings
      const instance = settings && api.componentProvide<Panel['settings']>('modrinth:instanceSettings')?.instance.value
      if (instance) void learnGraphics(programOf(instance)).then(draw)
    }
    const graphicsRow = (open: Panel) => {
      if (!cards) return null
      const program = programOf(instanceOf(open), neededJava(open).own?.path)
      if (cards.way !== 'windows') {
        const now = inVariables(variablesNow(open), cards.way)
        return now === 'own' ? null : { cards, program: '', state: null, isOn: now === 'on', isKnown: true }
      }
      if (!program) return null
      if (open.askedFor !== program) {
        open.askedFor = program
        open.isSilent = false
        void learnGraphics(program).then((isTold) => {
          if (open.askedFor === program) open.isSilent = !isTold
          draw()
        })
      }
      const state = states.get(program)
      return state?.choice === 'own' || (!state && open.isSilent) ? null : { cards, program, state, isOn: state?.choice === '2', isKnown: !!state }
    }
    const setGraphics = (open: Panel, { cards: { way }, program, state, isOn }: NonNullable<ReturnType<typeof graphicsRow>>) =>
      change(open, 'graphics', async () => {
        const key = state ? state.program.toLowerCase() : open.id
        const kept = api.stored<Kept>(KEPT)?.[key]
        const save = (value?: KeptValue | KeptVariables) => {
          const { [key]: _, ...rest } = api.stored<Kept>(KEPT) ?? {}
          const next = value ? { ...rest, [key]: value } : rest
          api.store(KEPT, Object.keys(next).length ? next : null)
        }
        if (way === 'windows') {
          if (!state) return
          const wish = isOn ? { choose: 'back', ...(kept && 'after' in kept ? kept : {}) } : { choose: 'strong' }
          const told = await askGraphics(api, { program, ...wish }).catch(() => null)
          const now = (told ?? (await askGraphics(api, { program }))).state
          if (now) states.set(program, now)
          if (!now || (now.choice === '2') === isOn) throw new Error('Windows kept the old choice')
          save(isOn ? undefined : { before: told?.state ? told.state.before : state.value, after: now.value })
          return
        }
        const now = variablesNow(open)
        if (!isOn) {
          const added = missingVariables(now, way)
          const hadNone = !instanceOf(open).custom_env_vars
          await edit(open, { custom_env_vars: [...now, ...added] })
          save({ names: added.map(([name]) => name), hadNone })
          return
        }
        const { names, hadNone } = kept && 'names' in kept && kept.names.length ? kept : { names: namesFor(way), hadNone: false }
        const left = now.filter(([name]) => !names.includes(name))
        const isDefault = hadNone && JSON.stringify(left) === JSON.stringify(api.appSetting('custom_env_vars') ?? [])
        await edit(open, { custom_env_vars: isDefault ? null : left })
        save()
      })

    const page = (open: Panel) => {
      const fields = open.box.closest<HTMLElement>('.transition-opacity')
      const outer = fields?.parentElement
      return fields && outer ? { fields, outer, isApp: fields.hasAttribute('inert') } : null
    }
    const failure = ({ failed }: Panel, part: Part) => failed?.part === part && (failed.isPlaying ? strings.playing : strings.notSaved)
    const button = (className: string, text: string, open: Panel, run: () => void, onUnmount: (fn: () => void) => void, hint?: string) => {
      const node = el(document, 'button', { class: `modranth-button ${className}`, text, attrs: { type: 'button' }, onClick: run })
      node.disabled = open.isInstalling
      if (open.isPlaying) node.setAttribute('aria-disabled', 'true')
      const said = open.isPlaying ? strings.playing : hint
      if (said) api.tooltip(node, said, onUnmount)
      return node
    }

    const part = (spec: IslandSpec & { key(): string }) => {
      let drawn: string | null = null
      const island = api.island({
        ...spec,
        render(element, onUnmount) {
          drawn = spec.key()
          onUnmount(() => {
            drawn = null
          })
          spec.render(element, onUnmount)
        },
      })
      return () => {
        if (spec.key() !== drawn) island.refresh()
      }
    }

    const memoryKey = () => {
      const open = current()
      const about = open && memoryLine(open)
      return JSON.stringify(open && about && [about.verdict, about.range, about.mods, open.memory, failure(open, 'memory'), open.isPlaying])
    }
    const memory = part({
      id: 'java-help-memory',
      place() {
        const open = current()
        const at = open && page(open)
        const section = document.getElementById('max-memory')?.closest('section')
        if (open && !at) return { missing: 'the fields of the Java settings' }
        if (!open || !at || !section || !memoryLine(open)) return null
        return at.isApp ? { parent: at.outer, before: at.fields } : { parent: section }
      },
      key: memoryKey,
      render(element, onUnmount) {
        const open = current()
        const about = open && memoryLine(open)
        if (!open || !about) return
        const { verdict, range, mods, total, now } = about
        element.className = 'modranth-line modranth-java-help-memory'
        const failed = failure(open, 'memory')
        const said = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })
        element.append(el(document, 'span', { class: `modranth-dot${failed ? ' bad' : open.memory || verdict === 'good' ? ' good' : ''}` }), said)
        if (open.memory && !failed) {
          const { before, kept } = open.memory
          said.append(...strings.nowSet.parts({ size: el(document, 'b', { text: strings.size({ size: gb(open.memory.now) }) }), before: gb(before) }))
          element.append(button('quiet', strings.undo, open, () => void change(open, 'memory', () => edit(open, { memory: kept }).then(() => void (open.memory = null))), onUnmount))
          return
        }
        const text = { range: el(document, 'b', { text: sizeOf(range) }), count: mods, total }
        said.append(...(failed ? [failed] : verdict === '32-bit' ? [strings.only32Bit] : verdict === 'high' ? strings.tooMuch.parts(text) : mods ? strings.fits.parts(text) : strings.fitsWithoutMods.parts(text)))
        if (verdict === 'good' || verdict === '32-bit') return
        const size = verdict === 'low' ? range.from : range.to
        element.append(button('small', strings.set({ size }), open, () => void setMemory(open, size, now), onUnmount))
      },
    })

    const javaRow = (open: Panel) => open.box.lastElementChild
    const javaState = () => {
      const open = current()
      if (!open || open.box.closest('[inert]')) return null
      const about = javaWarning(open)
      return about && (about.isWrong || open.java) ? { open, about } : null
    }
    const javaKey = () => {
      const state = javaState()
      return JSON.stringify(state && [{ ...state.about, path: '' }, state.open.java?.before, state.open.isInstalling, state.open.failed, state.open.isPlaying])
    }
    const javaText = part({
      id: 'java-help-java',
      tag: 'span',
      place(): IslandPlace | null {
        const state = javaState()
        const row = state?.about.isWrong ? javaRow(state.open) : null
        const valid = row?.querySelector(':scope>span:not([data-modranth-island])')
        return row && valid ? { parent: row, before: valid, marks: { 'data-modranth-java-wrong': row } } : null
      },
      key: javaKey,
      render(element) {
        const state = javaState()
        if (!state) return
        const { open, about } = state
        element.className = 'modranth-java-help-wrong'
        element.setAttribute('role', 'status')
        const text = (failure(open, 'install') && strings.notInstalled({ java: about.needed })) || failure(open, 'java') || (about.loader === 'forge' && about.now > about.needed ? strings.noStartForge : strings.noStart)({ version: about.version, java: about.now })
        element.append(icon(document, 16, WARNING), el(document, 'span', { text }))
      },
    })
    const javaButton = part({
      id: 'java-help-use',
      tag: 'span',
      place() {
        const state = javaState()
        const buttons = state && javaRow(state.open)?.querySelector(':scope>div')
        return buttons ? { parent: buttons, before: buttons.firstElementChild } : null
      },
      key: javaKey,
      render(element, onUnmount) {
        const state = javaState()
        if (!state) return
        const { open, about } = state
        const { java } = open
        const node =
          java && !about.isWrong
            ? button('quiet', strings.back({ java: java.before }), open, () => void change(open, 'java', () => edit(open, { java_path: java.kept }).then(() => void (open.java = null))), onUnmount)
            : button('main', (open.isInstalling ? strings.installing : about.own ? strings.use : strings.install)({ java: about.needed }), open, () => void useJava(open, about), onUnmount, about.own ? strings.useHint : strings.installHint)
        element.className = 'modranth-java-help-use'
        element.append(node)
      },
    })

    const graphicsKey = () => {
      const open = current()
      const row = open && graphicsRow(open)
      return JSON.stringify(open && row && [row.cards, row.isOn, row.isKnown, row.state?.choice, failure(open, 'graphics'), open.isPlaying])
    }
    const graphics = part({
      id: 'java-help-graphics',
      tag: 'section',
      place() {
        learnEarly()
        const open = current()
        const at = open && page(open)
        const section = open?.box.closest('section')
        if (!open || !at || !section || !graphicsRow(open)) return null
        return at.isApp ? { parent: at.outer } : { parent: at.fields, before: section.nextSibling }
      },
      key: graphicsKey,
      render(element, onUnmount) {
        const open = current()
        const row = open && graphicsRow(open)
        if (!open || !row) return
        const { strong, weak, way } = row.cards
        const isWindows = way === 'windows'
        const card = isWindows ? strong : strings.vendorCard({ vendor: strong })
        const other = isWindows ? weak : strings.vendorGraphics({ vendor: weak })
        const runs = row.isOn ? strings.runsOn({ card, other }) : isWindows && row.state?.choice !== '1' ? strings.windowsChooses({ strong, weak }) : strings.runsOn({ card: other, other: card })
        const toggle = el(document, 'button', { class: 'modranth-java-help-switch', attrs: { type: 'button', role: 'switch', 'aria-checked': String(row.isOn), 'aria-labelledby': 'modranth-java-help-graphics', 'aria-describedby': 'modranth-java-help-graphics-text' }, onClick: () => void setGraphics(open, row) }, [el(document, 'span')])
        if (open.isPlaying) {
          toggle.setAttribute('aria-disabled', 'true')
          api.tooltip(toggle, strings.playing, onUnmount)
        }
        element.className = `modranth-java-help-graphics${row.isKnown ? '' : ' waiting'}`
        element.append(
          el(document, 'div', {}, [
            el(document, 'h2', { text: strings.graphics, attrs: { id: 'modranth-java-help-graphics' } }),
            el(document, 'p', { text: failure(open, 'graphics') || (isWindows ? `${runs} ${strings.everyInstance}` : runs), attrs: { id: 'modranth-java-help-graphics-text' } }),
          ]),
          toggle,
        )
      },
    })

    function draw() {
      for (const update of [memory, javaText, javaButton, graphics]) update()
    }
    api.onDispose(close)
  },
  snapshot: () => ({ ...report }),
}

export default { settings } satisfies ModuleCode
