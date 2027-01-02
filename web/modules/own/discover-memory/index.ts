import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { downloads } from '../../shared/downloads.ts'
import { hiddenIn } from '../../shared/hidden.ts'
import { button, useStyles } from '../../shared/window.ts'
import { keep, own, toQuery, UNSET, usable, type Filter, type FilterType, type Memory } from './memory.ts'
import { strings } from './strings.ts'

interface Ref<T> {
  value: T
}

interface Sort {
  name: string
}

interface BrowseManager {
  projectType: Ref<string>
  toggles?: Ref<Array<{ id: string; model: Ref<boolean> }>>
  view: {
    query: Ref<string>
    filters: Ref<Filter[]>
    filterTypes: Ref<FilterType[]>
    overriddenProvidedFilterTypes: Ref<string[]>
    sort: Ref<Sort>
    maxResults: Ref<number>
    refreshing: Ref<boolean>
    isServerType: Ref<boolean>
    linkOverridesAdvancedPrefs: Ref<boolean>
    applySavedAdvancedPrefs(): void
    onFilterChange(): void
  }
}

interface State {
  type: string
  memory: Memory
  hide: boolean | null
}

const MANAGER = 'modrinth:browseManagerContext'
const CONTEXT = ['i', 'ai', 'shi', 'env', 'sid', 'wid', 'from']
const CANCEL = ['wheel', 'touchstart', 'mousedown', 'keydown']
const RETURN_MS = 2000
const WAIT_MS = 30000
const HELD_FRAMES = 10

const report = { saved: 0, restored: 0, returned: 0 }

const typeOf = (path: string) => path.match(/^\/browse\/([^/]+)$/)?.[1]
const address = () => location.pathname + location.search
const same = (a: string, b: string) => new URL(a, location.origin).href === new URL(b, location.origin).href
const search = (of: string) => [...new URL(of, location.origin).searchParams].filter(([key]) => !CONTEXT.includes(key)).map(String).sort().join()
const viewport = () => document.querySelector<HTMLElement>('.app-viewport')

const content: StrategyHooks = {
  ready(api) {
    let manager: BrowseManager | undefined
    let here = typeOf(api.route().path) ? address() : null
    let left: { address: string; top: number } | null = null
    let link = false
    let dependentsOnly = false
    let base: string | null = null
    let sent: string | null = null
    let stopReturn = () => {}
    let status: Filter[] = [{ type: 'server_status', option: 'online' }]

    const memories = () => api.stored<Record<string, Memory>>('kinds') ?? {}
    const find = () => {
      if (!manager && here) {
        const found = api.componentProvide<BrowseManager>(MANAGER)
        if (Array.isArray(found?.view?.filters?.value) && Array.isArray(found.view.filterTypes?.value) && typeof found.projectType?.value === 'string' && typeof found.view.sort?.value?.name === 'string' && typeof found.view.isServerType?.value === 'boolean') manager = found
      }
      return manager
    }

    const read = (): State | null => {
      const found = find()
      const query = api.route().query
      if (!found || query.sid) return null
      const { view, projectType: { value: type } } = found
      if (type === 'server') status = view.filters.value.filter((filter) => filter.type === 'server_status')
      const hide = query.i && type !== 'modpack' ? found.toggles?.value.find(({ id }) => id === 'hide-installed')?.model.value : null
      return { type, memory: { filters: keep(view.filters.value, view.filterTypes.value, type === 'server', memories()[type], !!query.i), sort: view.sort.value.name, count: view.maxResults.value }, hide: hide ?? null }
    }
    const save = () => {
      const state = read()
      if (!state || (link && (base === null || base === JSON.stringify(state)))) return
      if (dependentsOnly && state.memory.filters.some(({ param }) => param === 'dep')) return
      const all = memories()
      if (JSON.stringify(all[state.type] ?? UNSET) !== JSON.stringify(state.memory)) {
        api.store('kinds', { ...all, [state.type]: state.memory })
        report.saved++
      }
      const began = base === null ? null : (JSON.parse(base) as State).hide
      if (state.hide !== null && state.hide !== began && state.hide !== (api.stored<boolean>('hide') ?? false)) api.store('hide', state.hide)
    }

    api.router.beforeEach(({ path, fullPath }) => {
      if (here) save()
      const type = typeOf(path)
      if (!type || (here && path === location.pathname)) return
      if (sent === path) {
        sent = null
        return
      }
      const query = new URL(fullPath, location.origin).searchParams
      link = [...query.keys()].some((key) => !CONTEXT.includes(key))
      base = null
      if (left && same(fullPath, left.address)) return
      dependentsOnly = link && query.has('dep')
      if (same(fullPath, address())) {
        link = true
        return
      }
      if (link || query.has('sid')) return
      const memory = memories()[type]
      const server = type === 'server'
      const before = [...query].length
      const text = here ? find()?.view.query.value : ''
      if (text) query.append('q', text)
      if (query.has('i') && !query.has('ai') && api.stored<boolean>('hide')) query.append('ai', 'true')
      if (memory && here) {
        if (memory.sort !== UNSET.sort) query.append('s', memory.sort)
      } else if (memory) for (const [key, value] of toQuery(memory, server, query.has('i'), hiddenIn(type))) query.append(key, value)
      if ([...query].length === before) return
      sent = path
      return `${path}?${query}`
    })

    const apply = (type: string) => {
      const found = find()
      const memory = memories()[type] ?? UNSET
      const query = api.route().query
      if (!found || query.sid || found.projectType.value === type) return
      const { view } = found
      const server = type === 'server'
      const filters = [
        ...(server ? status : []),
        ...hiddenIn(type).map((option) => ({ type: 'advanced', option, negative: true })),
        ...usable(memory, !!query.i).map(({ type: id, option, negative }) => ({ type: id, option, negative })),
      ]
      Object.defineProperty(view.isServerType, 'value', { configurable: true, value: server })
      try {
        view.filters.value = filters
      } finally {
        delete (view.isServerType as Partial<Ref<boolean>>).value
      }
      view.overriddenProvidedFilterTypes.value = []
      view.maxResults.value = memory.count
      void Promise.resolve().then(() => {
        if (found.projectType.value === type && view.linkOverridesAdvancedPrefs.value) view.applySavedAdvancedPrefs()
      })
      report.restored++
    }

    const goBack = (top: number) => {
      stopReturn()
      let until = 0
      let held = 0
      let frame = 0
      const step = () => {
        const box = viewport()
        held = box && Math.abs(box.scrollTop - top) <= 1 ? held + 1 : 0
        if (!held) box?.scrollTo(0, top)
        if (held > HELD_FRAMES || performance.now() > until) {
          report.returned++
          stopReturn()
        } else frame = requestAnimationFrame(step)
      }
      const begin = () => {
        if (frame || !find() || !document.querySelector('.app-viewport .project-card-container')) return
        until = performance.now() + RETURN_MS
        frame = requestAnimationFrame(step)
      }
      const stopWatch = api.onDomChange(begin)
      const stopWait = api.after(WAIT_MS, () => stopReturn())
      stopReturn = () => {
        stopWatch()
        stopWait()
        cancelAnimationFrame(frame)
        for (const name of CANCEL) removeEventListener(name, stopReturn, true)
        stopReturn = () => {}
      }
      for (const name of CANCEL) addEventListener(name, stopReturn, { capture: true, passive: true })
      begin()
    }
    api.onDispose(() => stopReturn())

    api.onRoute(({ path }) => {
      const type = typeOf(path)
      const before = here
      if (type) {
        here = address()
        if (before && new URL(before, location.origin).pathname === location.pathname) {
          if (search(before) !== search(here)) viewport()?.scrollTo({ top: 0, behavior: 'smooth' })
          return save()
        }
        stopReturn()
        if (before) {
          if (!link) apply(type)
          return
        }
        manager = undefined
        const back = left
        left = null
        if (back && same(here, back.address)) {
          link = false
          goBack(back.top)
        } else if (!link && memories()[type]) report.restored++
        return
      }
      stopReturn()
      if (before) left = { address: before, top: viewport()?.scrollTop ?? 0 }
      if (!path.startsWith('/project/')) left = null
      here = null
    })

    api.wrapGlobal('scrollTo', (real) => (...args: unknown[]) => {
      const to = args[0] as ScrollToOptions | undefined
      const box = here && to?.behavior === 'smooth' ? viewport() : null
      if (box) box.scrollTo(to)
      else (real as (...args: unknown[]) => void).apply(window, args)
    })

    useStyles(api)
    api.island({
      id: 'discover-memory',
      place() {
        if (!here && manager && api.componentProvide(MANAGER) !== manager) manager = undefined
        const found = find()
        if (!found) return null
        if (here && link && base === null && !found.view.refreshing.value) base = JSON.stringify(read())
        const panel = document.querySelector('#sidebar-teleport-target>div')
        const known = new Set(found.view.filterTypes.value.map(({ id }) => id))
        const isSet = found.view.filters.value.some((filter) => own(filter) && known.has(filter.type)) || (downloads.least > 0 && !found.view.isServerType.value)
        return panel && isSet ? { parent: panel, before: null } : null
      },
      render(element) {
        element.className = 'modranth-discover-memory'
        element.append(
          button(strings.clear, () => {
            const view = find()?.view
            if (!view) return
            view.filters.value = view.filters.value.filter((filter) => !own(filter))
            view.overriddenProvidedFilterTypes.value = []
            if (!view.isServerType.value) downloads.clear()
            view.onFilterChange()
          }),
        )
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
