import type { KeyedPlace, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { isComputed, renew, type Computed } from '../../shared/computed.ts'
import type { Item } from '../../shared/content.ts'
import { BOX } from '../../shared/icons.ts'
import { tallerCards } from './heights.ts'
import { findMods, modOf, plain, type Found, type Mod } from './mods.ts'
import { strings } from './strings.ts'

interface Instance {
  id: string
  name: string
  game_version: string
  link?: unknown
}

interface Group {
  id: string
  instances: Instance[]
}

interface View {
  search: { value: string }
  activeTab: { value: string }
  displayState: { value: { group: string } }
  tabInstances: { value: Instance[] }
  instanceGroups: Computed<Group[]>
}

interface Content {
  mods: Mod[]
  at: number
  stale: boolean
  failed: boolean
}

interface Spot extends KeyedPlace {
  found: Found
}

interface AppEvents {
  on(type: 'instance', handler: (event: { instance_id: string }) => void): () => void
}

const OWN = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const PAGE = 'section[data-library-page-background]'
const CARD = '[data-library-instance-card]'
const SHORTEST = 3
const TYPING_MS = 250
const AT_ONCE = 2
const SHOW_EVERY_MS = 600
const READ_AGAIN_MS = 15000
const NAMED = 8

const report = { attached: false, reads: 0, lastError: null as string | null, lastRead: null as null | { instances: number; ms: number } }

const usable = (view: View | undefined): view is View =>
  isComputed(view?.instanceGroups) && typeof view.search?.value === 'string' && typeof view.activeTab?.value === 'string' && typeof view.displayState?.value?.group === 'string' && Array.isArray(view.tabInstances?.value)

const isOnlyName = (query: string, instances: Instance[]): boolean => query.includes(' ') && instances.some(({ name }) => plain(name).startsWith(query))

const withState = (mod: string, enabled: boolean): string => (enabled ? mod : strings.off({ mod }))

const label = ({ name, version, enabled }: Mod): string => withState(`${name} ${version}`.trim(), enabled)

function withoutSearch<T>(search: View['search'], read: () => T): T {
  Object.defineProperty(search, 'value', { configurable: true, get: () => '' })
  try {
    return read()
  } finally {
    delete (search as Partial<View['search']>).value
  }
}

const content: StrategyHooks = {
  ready(api) {
    const contents = new Map<string, Content>()
    const reading = new Set<string>()
    let page: Element | null = null
    let view: View | null = null
    let restore = () => {}
    let query = ''
    let found = new Map<string, Found>()
    let progress: { done: number; all: number } | null = null
    let run = 0
    let stopTimer = () => {}
    let path = api.route().path
    let drag: { activeInstanceGroupDrag?: unknown } | undefined
    const heights = tallerCards(() => drag?.activeInstanceGroupDrag)

    const asked = (): string => {
      if (!view || view.activeTab.value !== 'installed') return ''
      const text = plain(view.search.value)
      return text.length < SHORTEST ? '' : text
    }
    const match = (text: string): Map<string, Found> => {
      const hits = new Map<string, Found>()
      if (text) {
        for (const [id, { mods }] of contents) {
          const hit = findMods(mods, text)
          if (hit) hits.set(id, hit)
        }
      }
      return hits
    }
    const show = () => {
      found = match(asked())
      if (view) renew(view.instanceGroups)
      cards.refresh()
      note.refresh()
    }

    const read = async ({ id, game_version, link }: Instance) => {
      reading.add(id)
      report.reads++
      const old = contents.get(id)
      const next: Content = { mods: old?.mods ?? [], at: Date.now(), stale: false, failed: false }
      contents.set(id, next)
      try {
        const args = { instanceId: id }
        const lists = await Promise.all([api.appCommand<Item[]>(OWN, args), link ? api.appCommand<Item[]>(PACK, args) : []])
        next.mods = lists.flat().map((item) => modOf(item, game_version))
      } catch (e) {
        next.failed = true
        report.lastError = message(e)
      } finally {
        reading.delete(id)
      }
    }
    const unread = (): Instance[] => {
      const now = Date.now()
      return (view?.tabInstances.value ?? []).filter(({ id }) => {
        const known = contents.get(id)
        return !reading.has(id) && (!known || ((known.stale || known.failed) && now - known.at > READ_AGAIN_MS))
      })
    }
    const look = async () => {
      const text = asked()
      if (!view || !text || isOnlyName(text, view.tabInstances.value)) return
      const waiting = unread()
      if (!waiting.length) return again()
      const mine = ++run
      const at = performance.now()
      const all = waiting.length
      let shownAt = at
      let done = 0
      progress = { done, all }
      note.refresh()
      const work = async () => {
        for (let next = waiting.shift(); next && mine === run; next = waiting.shift()) {
          await read(next)
          done++
          if (mine !== run) return
          progress = { done, all }
          if (performance.now() - shownAt < SHOW_EVERY_MS) continue
          shownAt = performance.now()
          show()
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, work))
      if (mine !== run) return
      progress = null
      report.lastRead = { instances: all, ms: Math.round(performance.now() - at) }
      show()
      again()
    }
    const plan = (ms: number) => {
      stopTimer()
      stopTimer = api.after(ms, () => void look())
    }
    const again = () => {
      if (view?.tabInstances.value.some(({ id }) => contents.get(id)?.stale)) plan(READ_AGAIN_MS)
    }
    const changedQuery = () => {
      const next = asked()
      if (next === query) return
      query = next
      run++
      progress = null
      stopTimer()
      if (query) plan(TYPING_MS)
      cards.refresh()
      note.refresh()
    }

    const attach = (next: View) => {
      const { instanceGroups, search, displayState } = next
      const { fn } = instanceGroups
      const extended = (old?: Group[]): Group[] => {
        const text = asked()
        queueMicrotask(changedQuery)
        found = match(text)
        if (!found.size) return fn(old)
        const name = search.value.toLowerCase()
        const all = withoutSearch(search, () => fn(old)).map((group) => ({ ...group, instances: group.instances.filter((instance) => found.has(instance.id) || instance.name.toLowerCase().includes(name)) }))
        return displayState.value.group === 'Group' ? all : all.filter((group) => group.instances.length)
      }
      view = next
      instanceGroups.fn = extended
      report.attached = true
      restore = () => {
        restore = () => {}
        heights.undo()
        drag = undefined
        if (instanceGroups.fn === extended) instanceGroups.fn = fn
        renew(instanceGroups)
        view = null
        run++
        progress = null
        query = ''
        found = new Map()
        stopTimer()
        report.attached = false
      }
      renew(instanceGroups)
    }

    const cards = api.islands<Spot>({
      id: 'find-by-mod',
      places() {
        const fits = heights.fit(!!view && found.size > 0)
        if (!view || !found.size) return []
        return [...document.querySelectorAll<HTMLElement>(CARD)].flatMap((card): Spot[] => {
          const hit = found.get(card.dataset.instanceId ?? '')
          const parent = card.querySelector(':scope>.flex-col.justify-center')
          const picture = fits ? null : card.firstElementChild
          return hit && parent ? [{ parent, before: null, ...(picture && { marks: { 'data-modranth-find-by-mod-low': picture } }), key: JSON.stringify([hit.best.icon, ...hit.all.map(label)]), found: hit }] : []
        })
      },
      render(element, { found: { best, all } }, onUnmount) {
        element.className = 'modranth-find-by-mod'
        element.append(
          best.icon ? el(document, 'img', { attrs: { src: best.icon, alt: '' } }) : el(document, 'span', { class: 'modranth-find-by-mod-box' }, [icon(document, 16, BOX)]),
          el(document, 'span', { class: 'modranth-find-by-mod-name', text: best.version ? best.name : label(best) }),
        )
        if (best.version) element.append(' ', el(document, 'span', { class: 'modranth-find-by-mod-version', text: withState(best.version, best.enabled) }))
        if (all.length > 1) element.append(el(document, 'span', { class: 'modranth-find-by-mod-more', text: strings.more({ count: all.length - 1 }) }))
        const names = all.slice(0, NAMED).map(label)
        if (all.length > NAMED) names.push(strings.more({ count: all.length - NAMED }))
        api.tooltip(element, names.join(', '), onUnmount)
      },
    })

    const failures = () => (view && query && !isOnlyName(query, view.tabInstances.value) ? view.tabInstances.value.filter(({ id }) => contents.get(id)?.failed).length : 0)
    const noteText = () => (progress ? strings.looking(progress) : failures() ? strings.unread({ count: failures() }) : '')
    const note = api.island({
      id: 'find-by-mod-note',
      key: noteText,
      place() {
        return page && view && noteText() ? { parent: page } : null
      },
      render(element) {
        element.className = 'modranth-find-by-mod-note'
        element.setAttribute('role', 'status')
        element.textContent = noteText()
      },
    })
    api.markHidden(() => {
      if (!progress || !page) return []
      const nothing = api.t('app.library.search.no-results.title')
      return [...page.querySelectorAll(':scope>div>div.text-base.text-primary')].filter((line) => line.textContent?.trim() === nothing)
    }, 'find-by-mod')

    const lookAtPage = () => {
      if (page?.isConnected || (!page && path !== '/')) return
      const next = path === '/' ? document.querySelector(PAGE) : null
      if (!next && !page) return
      restore()
      page = next
      if (!next) return
      const now = api.componentProvide<View>('modrinth:libraryView')
      if (usable(now)) {
        drag = api.componentProvide('modrinth:libraryInstanceGroupDrag')
        attach(now)
      } else api.report('the search of the library cannot look for mods')
    }
    const events = api.rootProvide<AppEvents>('modrinth:appEvents')
    if (typeof events?.on !== 'function') api.report('changes of instances are not noticed')
    else {
      api.onDispose(
        events.on('instance', ({ instance_id }) => {
          const known = contents.get(instance_id)
          if (!known) return
          known.stale = true
          if (query && !progress) plan(Math.max(TYPING_MS, known.at + READ_AGAIN_MS + 1 - Date.now()))
        }),
      )
    }
    api.onRoute((route) => {
      path = route.path
      lookAtPage()
    })
    api.onDomChange(lookAtPage)
    api.onDispose(() => restore())
    lookAtPage()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
