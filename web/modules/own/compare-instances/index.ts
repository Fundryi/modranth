import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { forIntl } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { aboveMessages, addingNow, addProjects, emptyButton, fittingVersions, InstallFailed, kindsOf, type Job } from '../../shared/add.ts'
import { iconUrl } from '../../shared/cdn.ts'
import { contentPage, loaderName, type Target, type Version } from '../../shared/content.ts'
import { whyHeld } from '../../shared/gate.ts'
import { CHEVRON_DOWN } from '../../shared/icons.ts'
import { clashText, loadClashes, type Clash } from '../../shared/needs.ts'
import { tool } from '../../shared/places.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { compare, shortVersions, toEntries, type Entry, type ListedItem, type Pair } from './compare.ts'
import { strings } from './strings.ts'

interface Instance {
  id: string
  name: string
  loader: string
  game_version: string
  icon_path?: string | null
  last_played?: string | null
  link?: unknown
}

interface InstancePage {
  instance?: { value?: { install_stage?: string; content_locked?: boolean; quarantined?: boolean } }
  playing?: { value: unknown }
  loading?: { value: unknown }
}

interface View {
  reason: string
  whyNot(): string
  draw(): void
}

type State = 'waiting' | 'adding' | 'failed'

const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const LAST = 'with'
const COMPARE: Shape[] = [['path', { d: 'M4 4h5v16H4zM15 4h5v16h-5zM12 2v20' }]]

const report = { lastError: null as string | null, missing: 0, versions: 0, states: 0, only: 0, same: 0, added: 0 }

const kindOf = ({ type }: Entry) => (type === 'resourcepack' || type === 'datapack' || type === 'shader' ? strings[type] : '')

const content: StrategyHooks = {
  ready(api) {
    let view: View | null = null
    const page = contentPage(api)

    const instances = (): Instance[] => {
      const all = api.contentQuery<Instance[]>(['instances', 'list'])
      return Array.isArray(all) ? all : []
    }
    const contentOf = async (instance: Instance): Promise<ListedItem[]> => {
      const of = { instanceId: instance.id }
      const [added, pack] = await Promise.all([api.appCommand<ListedItem[]>(ITEMS, of), instance.link ? api.appCommand<ListedItem[]>(PACK, of) : []])
      return [...pack, ...added]
    }
    const read = async (instance: Instance) => toEntries(await contentOf(instance))

    const show = () => {
      const manager = page.manager()
      const all = instances()
      const here = all.find(({ id }) => id === manager?.persistKey)
      const others = all.filter((instance) => instance !== here).sort((a, b) => (b.last_played ?? '').localeCompare(a.last_played ?? ''))
      if (!manager || !here || !others.length) return
      const target: Target = manager.target.value
      const runs = (other: Instance) => (other.loader === target.loader ? target.gameVersion : `${loaderName(target.loader)} ${target.gameVersion}`)
      const alike = (other: Instance) => other.game_version === target.gameVersion && other.loader === target.loader
      const last = api.stored<Record<string, string>>(LAST) ?? {}
      let other = others.find(({ id }) => id === last[here.id]) ?? others.find(alike) ?? others[0]
      const own = api.componentProvide<InstancePage>('modrinth:InstancePageContext')
      const jobs: Job[] = []
      const states = new Map<string, State>()
      const reasons = new Map<string, string>()
      const added = new Set<string>()
      let present = new Map<string, Entry>()
      let installed: ListedItem[] = []
      let clashes = new Map<string, Clash>()
      let running = false
      let turn = 0
      let fits: Map<string, Version> | null = null
      let offline = false
      let missing: Entry[] = []
      let rows: Array<() => void> = []

      const select = el(document, 'select', { class: 'modranth-compare-select', attrs: { 'aria-label': strings.other } }, others.map(({ id, name }) => el(document, 'option', { text: name, attrs: { value: id } })))
      const picture = el(document, 'span', { class: 'modranth-compare-picture' })
      const pick = el(document, 'span', { class: 'modranth-compare-pick' }, [select, picture, icon(document, 16, CHEVRON_DOWN)])
      const same = el(document, 'span', { class: 'modranth-compare-same', attrs: { role: 'status' } })
      const list = el(document, 'div', { class: 'modranth-compare-list modranth-sections', attrs: { tabindex: '0', role: 'group', 'aria-label': strings.title } })
      const note = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })
      const again = button(strings.again, () => void loadFits())
      const addAll = button('', () => add(together()), 'main')

      const whyNot = (): string => {
        const now = own?.instance?.value
        if (now?.content_locked || now?.quarantined) return strings.locked
        if (now?.install_stage !== 'installed' || manager.busy?.value) return strings.installing
        if (own?.playing?.value || own?.loading?.value) return strings.playing
        return whyHeld(here.id)
      }
      const stateOf = ({ key, project }: Entry) => (present.has(key) || (project && added.has(project)) ? 'added' : (states.get(project ?? '') ?? (project && addingNow(here.id)?.project === project ? 'adding' : undefined)))
      const needsLoader = ({ type }: Entry) => !kindsOf(manager).includes(type)
      const versionFor = ({ project }: Entry) => (project ? fits?.get(project) : undefined)
      const addable = () => (mine.reason ? [] : missing.filter((entry) => [undefined, 'failed'].includes(stateOf(entry)) && !needsLoader(entry) && versionFor(entry)))
      const clashOf = ({ project }: Entry) => {
        const clash = clashes.get(project ?? '')
        const [there, coming] = [true, false].map((isThere) => missing.filter((entry) => clash?.coming.includes(entry.project ?? '') && ['added', 'adding', 'waiting'].includes(stateOf(entry) ?? '') === isThere).map(({ name }) => name))
        return { here: [...(clash?.here ?? []), ...(there ?? [])], coming: coming ?? [] }
      }
      const together = () => addable().filter((entry) => !clashOf(entry).here.length)
      const add = (entries: Entry[]) => {
        for (const entry of entries) {
          const version = versionFor(entry)
          if (!entry.project || !version) continue
          states.set(entry.project, 'waiting')
          jobs.push({ project: entry.project, type: entry.type, version })
        }
        mine.draw()
        void work()
      }
      let refused = ''
      const work = async () => {
        if (running) return
        running = true
        refused = ''
        present = await read(here).catch(() => present)
        for (const { project } of present.values()) if (project) added.add(project)
        refused = await addProjects(api, here.id, jobs, added, {
          stopped: () => view !== mine || !!whyNot(),
          changed(project, state, e) {
            if (state === 'added') {
              states.delete(project)
              report.added++
            } else if (state === 'stopped') states.delete(project)
            else states.set(project, state)
            if (state === 'failed') {
              reasons.set(project, message(e))
              report.lastError = message(e)
              if (!(e instanceof InstallFailed)) api.report(`project not added (${message(e)})`)
            }
            mine.draw()
          },
        })
        running = false
        for (const [project, state] of states) if (state === 'waiting') states.delete(project)
        if (view !== mine) return
        mine.draw()
        if (!app.element.contains(document.activeElement)) (addAll.hidden ? list : addAll).focus({ preventScroll: true })
      }

      const mine: View = {
        reason: whyNot(),
        whyNot,
        draw() {
          mine.reason = whyNot()
          for (const row of rows) row()
          const all = together()
          const count = all.length
          addAll.textContent = strings.addAll({ count })
          addAll.hidden = count < 2
          const projects = new Set(all.map(({ project }) => project))
          const isAgainst = all.filter(({ project }) => clashes.get(project ?? '')?.coming.some((other) => projects.has(other))).length
          const leftOut = addable().length - count
          const against = addAll.hidden ? '' : [isAgainst ? strings.clashes({ count: isAgainst }) : '', leftOut ? strings.clashesHere({ count: leftOut }) : ''].filter(Boolean).join(' ')
          const text = mine.reason || refused || (offline ? strings.offline : against)
          if (note.textContent !== text) note.textContent = text
          again.hidden = !offline || !!mine.reason
        },
      }

      const loadFits = async () => {
        const at = turn
        const wanted = missing.flatMap((entry) => (entry.project && !needsLoader(entry) ? [{ project: entry.project, type: entry.type }] : []))
        offline = false
        mine.draw()
        try {
          const found = await fittingVersions(api, wanted, target)
          const odds = await loadClashes(api, installed, wanted.flatMap(({ project, type }) => (type === 'mod' ? (found.get(project) ?? []) : [])))
          if (at === turn) {
            clashes = odds
            fits = found
          }
        } catch (e) {
          if (at === turn) offline = true
          report.lastError = message(e)
          api.loadFailed('versions that fit', e)
        }
        if (view === mine && at === turn) mine.draw()
      }

      const line = (entry: Entry, right: Array<Node | string>) =>
        el(document, 'li', { class: 'modranth-entry' }, [
          entryIcon(entry.icon),
          el(document, 'span', { class: 'modranth-compare-name' }, [
            el(document, 'span', { class: 'modranth-strong modranth-cut', text: entry.name, attrs: { title: entry.name } }),
            ...(kindOf(entry) ? [el(document, 'span', { class: 'modranth-compare-kind', text: kindOf(entry) })] : []),
          ]),
          ...right,
        ])
      const status = (text: string, kind = '') => el(document, 'span', { class: `modranth-status ${kind}`, text })
      const failure = ({ project }: Entry) => {
        const text = status(strings.notAdded, 'warn')
        text.title = reasons.get(project ?? '') ?? ''
        return text
      }
      const adder = (entry: Entry, usable: boolean) => {
        const press = button(strings.add, () => add([entry]), 'small')
        press.setAttribute('aria-label', strings.addProject({ project: entry.name }))
        press.disabled = !usable
        return press
      }
      const missingLine = (entry: Entry, from: Instance) => {
        const right = el(document, 'span', { class: 'modranth-compare-right' })
        let drawn = ''
        const draw = () => {
          const state = stateOf(entry)
          const clash = clashOf(entry)
          const warning = clashText(clash.here, clash.coming)
          const next = [state, !!fits, mine.reason, warning].join()
          if (next === drawn) return
          drawn = next
          const focused = right.contains(document.activeElement)
          if (!entry.project) right.replaceChildren(status(strings.foreign))
          else if (state === 'added') right.replaceChildren(status(strings.added, 'good'))
          else if (state === 'adding' || state === 'waiting') right.replaceChildren(status(strings[state]))
          else if (needsLoader(entry)) right.replaceChildren(status(strings.needsLoader))
          else if (!fits) right.replaceChildren()
          else if (!versionFor(entry)) right.replaceChildren(status(strings.notYet({ version: entry.type === 'mod' ? runs(from) : target.gameVersion })))
          else right.replaceChildren(...(state === 'failed' ? [failure(entry)] : warning ? [el(document, 'span', { class: 'modranth-tag warn modranth-clash', text: warning })] : []), adder(entry, !mine.reason))
          if (focused) (right.closest('li')?.nextElementSibling?.querySelector<HTMLElement>('button:not(:disabled)') ?? list).focus({ preventScroll: true })
        }
        rows.push(draw)
        return line(entry, [...(entry.enabled ? [] : [el(document, 'span', { class: 'modranth-tag', text: strings.offThere })]), right])
      }
      const stateTag = ({ here: a, there: b }: Pair) => (a.enabled === b.enabled ? [] : [el(document, 'span', { class: 'modranth-tag', text: a.enabled ? strings.offThere : strings.offHere })])
      const versionLine = (pair: Pair) => {
        const [now, there] = shortVersions(pair.here.version, pair.there.version)
        const full = strings.numbers({ here: pair.here.version, there: pair.there.version })
        return line(pair.here, [...stateTag(pair), el(document, 'span', { class: 'modranth-compare-numbers', text: strings.numbers({ here: now, there }), attrs: { title: full } })])
      }
      const group = (title: string, lines: HTMLElement[]) => (lines.length ? [el(document, 'section', {}, [el(document, 'h3', { text: title }), el(document, 'ul', {}, lines)])] : [])
      const say = (text: string) => list.replaceChildren(el(document, 'p', { text }))

      const load = async () => {
        const at = ++turn
        const from = other
        if (!from) return
        fits = null
        clashes = new Map()
        offline = false
        refused = ''
        missing = []
        rows = []
        for (const [project, state] of states) if (state === 'failed') states.delete(project)
        picture.replaceChildren(entryIcon(iconUrl(from.icon_path)))
        same.textContent = ''
        say(strings.reading)
        mine.draw()
        try {
          const [mineNow, theirs] = await Promise.all([contentOf(here), read(from)])
          if (view !== mine || at !== turn) return
          installed = mineNow
          present = toEntries(mineNow)
          const found = compare(present, theirs, forIntl())
          missing = found.missing
          Object.assign(report, { missing: missing.length, versions: found.versions.length, states: found.states.length, only: found.only.length, same: found.same })
          same.textContent = strings.same({ count: found.same })
          const groups = [
            ...group(strings.missing({ count: missing.length }), missing.map((entry) => missingLine(entry, from))),
            ...group(strings.versions({ count: found.versions.length }), found.versions.map(versionLine)),
            ...group(strings.states({ count: found.states.length }), found.states.map((pair) => line(pair.here, stateTag(pair)))),
            ...group(strings.only({ count: found.only.length }), found.only.map((entry) => line(entry, []))),
          ]
          if (groups.length) list.replaceChildren(...groups)
          else say(found.same ? strings.nothing : strings.empty)
          list.scrollTop = 0
          if (missing.some(({ project }) => project)) await loadFits()
          else mine.draw()
        } catch (e) {
          report.lastError = message(e)
          api.loadFailed('content of the two instances', e)
          if (view === mine && at === turn) say(strings.unread)
        }
      }
      select.value = other?.id ?? ''
      select.addEventListener('change', () => {
        other = others.find(({ id }) => id === select.value)
        const known = new Set(all.map(({ id }) => id))
        api.store(LAST, Object.fromEntries(Object.entries({ ...last, ...api.stored<Record<string, string>>(LAST), [here.id]: select.value }).filter((ids) => ids.every((id) => known.has(id)))))
        void load()
      })

      const app = aboveMessages(
        openWindow(api, {
          title: strings.title,
          onClose() {
            if (view === mine) view = null
          },
        }),
      )
      view = mine
      app.body.classList.add('modranth-compare-body')
      app.body.append(
        el(document, 'div', { class: 'modranth-line modranth-compare-head' }, [
          ...strings.pair.parts({ here: el(document, 'span', { class: 'modranth-cut', text: here.name }), other: pick }).map((part) => (part instanceof Node ? part : el(document, 'span', { text: String(part).trim() }))),
          same,
        ]),
        list,
      )
      app.footer.append(note, again, button(words.close, app.close), addAll)
      void addingNow(here.id)?.done.then((ids) => {
        for (const id of ids) added.add(id)
        if (view === mine) mine.draw()
      })
      void load()
    }

    api.onDomChange(() => {
      if (view && view.reason !== view.whyNot()) view.draw()
    })
    const shown = () => {
      const manager = page.manager()
      return manager?.target.value.kind === 'instance' && instances().some(({ id }) => id !== manager.persistKey)
    }
    emptyButton(api, page, 'compare-instances', { label: () => strings.tool, shapes: COMPARE, changes: false, shown, onClick: show })
    tool(api, page, 'compare-instances', {
      label: () => strings.tool,
      tip: () => strings.toolTip,
      shapes: COMPARE,
      shown,
      onClick: show,
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
