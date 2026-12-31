import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed as listOf } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, loaderName, type ContentManager } from '../../shared/content.ts'
import { isSearching } from '../../shared/crash-search.ts'
import { CHEVRON_DOWN } from '../../shared/icons.ts'
import { notice, tool } from '../../shared/places.ts'
import { button, cross, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { candidates, createCheck, type Candidate, type Named } from './check.ts'
import { lineOf, shortName, showMove } from './copy.ts'
import { createMoves, loaderFor, textOf, type Instance, type Saved } from './move.ts'
import { compareEntries, newerVersions, type GameVersion, type State } from './ready.ts'
import { strings } from './strings.ts'

interface Line {
  candidate: Candidate
  name: string
  row: HTMLElement
  next: HTMLElement
  status: HTMLElement
  state: State
}

interface PageContext {
  openSettings?(tab: number): void
  instance?: { value?: Instance }
}

const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const ITEMS = 'plugin:instance|instance_get_content_items'
const FILES = 'plugin:files|file_list'
const WORLDS = 'saves'
const PACKS = ['modrinth_modpack', 'server_project_modpack', 'imported_modpack']
const UP: Shape[] = [['path', { d: 'M12 19V5M5 12l7-7 7 7' }]]

const report = { lastError: null as string | null, copies: 0 }

const createLine = (candidate: Candidate): Line => ({ candidate, name: candidate.name, state: { kind: 'looking' }, ...lineOf(candidate, candidate.item.enabled ? null : words.disabled) })

function drawLine({ state, next, status }: Line, looking: boolean): void {
  const label = state.kind === 'ready' ? strings.ready : state.kind === 'looking' ? (looking ? strings.wait : strings.notChecked) : state.label
  const version = state.kind === 'ready' ? (state.version ?? strings.same) : ''
  if (status.textContent !== label) {
    status.textContent = label
    status.className = `modranth-status${state.kind === 'ready' ? ' good' : state.kind === 'notYet' ? ' warn' : ''}`
  }
  if (next.textContent !== version) {
    next.textContent = version
    next.title = version
    next.classList.toggle('modranth-strong', state.kind === 'ready' && state.version !== null)
  }
}

function leaves({ link, shared_instance: shared }: Instance): string | null {
  if (shared || link?.type === 'shared_instance' || link?.type === 'modrinth_hosting') return strings.leavesOwner
  if (!link) return null
  return PACKS.includes(link.type) ? strings.leavesPack : strings.leavesServer
}

function lost({ java_path: path, extra_launch_args: args, custom_env_vars: variables, hooks, force_fullscreen: isFull, game_resolution: size, sandbox }: Instance): string | null {
  const own: Array<[unknown, string]> = [
    [path, strings.javaPath],
    [args?.length, strings.javaArguments],
    [variables?.length, strings.variables],
    [Object.values(hooks ?? {}).some(Boolean), strings.hooks],
    [size || typeof isFull === 'boolean', strings.windowSize],
    [Object.values(sandbox ?? {}).some((value) => value !== null), strings.sandbox],
  ]
  const names = own.flatMap(([isSet, name]) => (isSet ? [name] : []))
  return names.length ? strings.notCopied({ what: listOf(names) }) : null
}

function offText(notYet: number, unknown: number): string {
  if (notYet && unknown) return strings.offBoth({ count: notYet + unknown })
  if (notYet) return strings.offNotReady({ count: notYet })
  return unknown ? strings.offUnknown({ count: unknown }) : strings.allCome
}

const content: StrategyHooks = {
  ready(api) {
    const page = contentPage(api)
    let listed: GameVersion[] | null = null
    let from = ''
    let choices: string[] = []

    const gameVersions = (): GameVersion[] => {
      const all = api.rootProvide<{ gameVersions?: { value?: GameVersion[] } }>('modrinth:tags')?.gameVersions?.value
      return Array.isArray(all) ? all : []
    }
    const allVersions = () => gameVersions().map((entry) => entry.version)
    const newer = (manager: ContentManager): string[] => {
      const all = gameVersions()
      const { gameVersion } = manager.target.value
      if (all !== listed || gameVersion !== from) {
        listed = all
        from = gameVersion
        choices = newerVersions(all, gameVersion)
      }
      return choices
    }

    const moves = createMoves(api, allVersions, () => box?.refresh())

    const show = () => {
      const manager = page.manager()
      const versions = manager ? newer(manager) : []
      const newest = versions[0]
      const context = api.componentProvide<PageContext>('modrinth:InstancePageContext')
      const source = context?.instance?.value
      if (!manager || !newest) return
      if (!source) return api.report('the instance of the page is not reachable')
      const { gameVersion, loader } = manager.target.value
      const order = allVersions()

      let lines: Line[] = []
      let check = createCheck(api, [], order)
      let target = newest
      let open = true
      let looking = false
      let failed = false
      let isRead = !source.link && !source.shared_instance
      let loaderOf: ((minecraft: string) => string | null) | null = null

      const select = el(document, 'select', { class: 'modranth-ready-select', attrs: { id: 'modranth-ready-version' } }, versions.map((version) => el(document, 'option', { text: version, attrs: { value: version } })))
      const counts = el(document, 'span', { class: 'modranth-ready-counts', attrs: { role: 'status' } })
      const bar = el(document, 'div', { class: 'modranth-ready-bar', attrs: { 'aria-hidden': 'true' } })
      const problem = el(document, 'span', { class: 'grow', attrs: { role: 'alert' } })
      const trouble = el(document, 'div', { class: 'modranth-line' }, [el(document, 'span', { class: 'modranth-dot bad' }), problem, button(strings.again, () => void look(), 'small')])
      const list = el(document, 'ul', { class: 'modranth-ready-list', attrs: { tabindex: '0', 'aria-label': strings.list } })
      const empty = el(document, 'div', { class: 'modranth-ready-empty', text: strings.empty })
      const willBeOff = el(document, 'div')
      const worlds = el(document, 'div', { attrs: { hidden: '' } })

      const unfinished = (): Saved | undefined => moves.unfinished(source.id).find((saved) => saved.target === target)
      const make = button(strings.copy({ version: target }), () => {
        const saved = unfinished()
        closed()
        showMove(api, moves, saved ? moves.goOn(saved) : moves.begin(source, target), { app, onClose: (fn) => { closed = fn } })
      }, 'main')

      const use = (items: Named[]) => {
        lines = candidates(items, loader).map(createLine)
        check = createCheck(api, lines.map((line) => line.candidate), order)
        list.replaceChildren(...lines.sort(compareEntries).map((line) => line.row))
        list.hidden = !lines.length
        empty.hidden = !!lines.length || !isRead
      }

      const draw = (sort = false) => {
        if (!open) return
        const count: Record<State['kind'], number> = { ready: 0, notYet: 0, unknown: 0, looking: 0 }
        for (const line of lines) {
          line.state = check.judge(line.candidate, target)
          count[line.state.kind]++
          drawLine(line, looking)
        }
        if (sort) list.replaceChildren(...lines.sort(compareEntries).map((line) => line.row))
        const tag = (kind: string, amount: number, text: string) => (amount ? [el(document, 'span', { class: `modranth-tag ${kind}`, text })] : [])
        counts.setAttribute('aria-busy', String(looking))
        counts.replaceChildren(
          ...(looking && count.looking ? [strings.looking({ done: lines.length - count.looking, all: lines.length })] : []),
          ...tag('good', count.ready, strings.readyCount({ count: count.ready })),
          ...tag('warn', count.notYet, strings.notYetCount({ count: count.notYet })),
          ...tag('', count.unknown, strings.unknownCount({ count: count.unknown })),
        )
        const part = (kind: string, amount: number) => {
          const element = el(document, 'span', { class: kind })
          element.style.flexGrow = String(amount)
          return element
        }
        bar.replaceChildren(part('good', count.ready), part('warn', count.notYet), part('rest', count.unknown + count.looking))
        trouble.hidden = looking || !failed
        problem.textContent = trouble.hidden ? '' : count.looking ? strings.failed({ count: count.looking }) : strings.whyOffline

        const isLocked = !!(source.quarantined || source.content_locked)
        const isOpen = isSearching(source.id)
        const isKnown = isRead && !looking && !failed && !count.looking
        const hasLoader = loader === 'vanilla' || !!loaderOf?.(target)
        willBeOff.textContent = isLocked ? strings.locked : isOpen ? strings.whySearching({ name: shortName(source.name) }) : looking ? strings.wait : !isKnown ? '' : !hasLoader ? strings.noLoader({ loader: loaderName(loader), version: target }) : lines.length ? offText(count.notYet, count.unknown) : ''
        willBeOff.hidden = !willBeOff.textContent
        make.textContent = unfinished() ? strings.goOnCopy : strings.copy({ version: target })
        make.disabled = isLocked || isOpen || !isKnown || !hasLoader
      }

      const lookForLinks = async () => {
        const filesIn = (path: string) => api.appCommand<Array<{ name: string; type: string }>>(FILES, { instanceId: source.id, path })
        const folder = (await filesIn('')).find(({ name }) => name === WORLDS)
        const isAll = folder?.type === 'symlink'
        const count = folder?.type === 'directory' ? (await filesIn(WORLDS)).filter(({ type }) => type === 'symlink').length : 0
        worlds.textContent = isAll ? strings.allWorldsStay : count ? strings.worldsStay({ count }) : ''
        worlds.hidden = !worlds.textContent
      }
      const look = async () => {
        if (looking) return
        const checked = target
        looking = true
        failed = false
        draw()
        try {
          const loadLoaders = async () => {
            loaderOf ??= await loaderFor(api, loader)
          }
          const loadLines = async () => {
            if (!isRead) {
              const ask = (command: string) => api.appCommand<Named[]>(command, { instanceId: source.id })
              const [pack, own] = await Promise.all([source.link ? ask(PACK) : [], ask(ITEMS)])
              isRead = true
              use([...new Map([...pack, ...own].map((item) => [item.file_path, item])).values()])
            }
            await check.load(checked, () => draw(true), () => open)
          }
          await Promise.all([loadLoaders(), loadLines(), moves.look(source.id)])
        } catch (e) {
          failed = true
          report.lastError = message(e)
          api.loadFailed('versions for a newer Minecraft', e)
        }
        looking = false
        draw(true)
        if (open && checked !== target) void look()
      }
      select.addEventListener('change', () => {
        target = select.value
        draw(true)
        void look()
      })

      const pick = el(document, 'span', { class: 'modranth-ready-pick' }, [select, icon(document, 16, CHEVRON_DOWN)])
      const around = strings.fromVersionTo.parts({ version: gameVersion, choice: pick })
      const label = (parts: Array<string | Node>) => {
        const text = parts.join('').trim()
        return text ? [el(document, 'label', { text, attrs: { for: select.id } })] : []
      }

      let closed = () => {
        open = false
      }
      const app = openWindow(api, { title: strings.title, wide: true, onClose: () => closed() })
      const notes = [leaves(source), lost(source)].flatMap((text) => (text ? [el(document, 'div', { text })] : []))
      app.body.classList.add('modranth-ready-body')
      app.body.append(
        el(document, 'div', { class: 'modranth-ready-head' }, [
          el(document, 'div', { class: 'modranth-line' }, [...label(around.slice(0, around.indexOf(pick))), pick, ...label(around.slice(around.indexOf(pick) + 1)), counts]),
          bar,
          trouble,
          ...notes,
          worlds,
        ]),
        list,
        empty,
      )
      app.footer.append(el(document, 'div', { class: 'grow modranth-ready-note' }, [willBeOff, el(document, 'div', { text: strings.stays({ name: shortName(source.name), version: gameVersion }) })]))
      if (typeof context.openSettings === 'function') {
        const openVersionSetting = () => {
          app.close()
          context.openSettings?.(1)
        }
        app.footer.append(button(strings.setting, openVersionSetting))
      }
      app.footer.append(make)
      use(page.items() as Named[])
      lookForLinks().catch((e: unknown) => api.report(`worlds folder not read (${textOf(e)})`))
      void look()
    }

    const here = () => page.manager()?.persistKey ?? ''

    tool(api, page, 'pack-ready', {
      label: () => strings.tool,
      tip: () => strings.toolTip,
      shapes: UP,
      shown() {
        const manager = page.manager()
        return manager?.target.value.kind === 'instance' && newer(manager).length > 0
      },
      onClick() {
        const move = moves.ofInstance(here())
        if (move && move.now.kind !== 'stopped') showMove(api, moves, move)
        else show()
      },
    })

    const box = notice(api, page, 'pack-ready', {
      shown: () => !!moves.ofCopy(here()),
      key: () => {
        const found = moves.ofCopy(here())
        return found ? `${found.saved.id} ${found.move?.now.kind}` : ''
      },
      render(element, onUnmount) {
        const found = moves.ofCopy(here())
        if (!found) return
        const { saved, move } = found
        const kind = move?.now.kind ?? 'stopped'
        const isGood = kind === 'done'
        const text = isGood ? strings.noticeDone({ version: saved.target }) : kind === 'running' ? strings.noticeRunning : saved.isTorn ? strings.noticeTorn : strings.noticeStopped
        const open = () => showMove(api, moves, move && kind !== 'stopped' ? move : moves.goOn(saved))
        const line = el(document, 'div', { class: 'modranth-line' }, [
          el(document, 'span', { class: `modranth-dot${isGood ? ' good' : ''}` }),
          el(document, 'span', { class: 'grow', text }),
          ...(saved.isTorn ? [] : [button(kind === 'stopped' ? strings.goOn : strings.show, open, 'small')]),
        ])
        if (isGood && move) {
          const hide = cross(words.close, () => moves.leave(move))
          line.append(hide)
          api.tooltip(hide, words.close, onUnmount)
        }
        element.append(line)
      },
    })
    report.copies = moves.count()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
