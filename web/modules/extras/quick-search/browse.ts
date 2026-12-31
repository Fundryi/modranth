import type { ReadyApi } from '../../../loader/src/api.ts'
import { hiddenIn } from '../../shared/hidden.ts'
import type { TypeId } from './tags.ts'

interface Ref<T> {
  value: T
}

interface Filter {
  type: string
  option: string
  negative?: boolean
}

interface FilterType {
  id: string
  query_param: string
  options: Array<{ id: string; method?: string; value?: string; query_value?: string }>
}

interface BrowseManager {
  projectType: Ref<string>
  view: { query: Ref<string>; filters: Ref<Filter[]>; filterTypes: Ref<FilterType[]> }
}

const MANAGER = 'modrinth:browseManagerContext'
const CONTEXT_PARAMS = ['i', 'ai', 'shi', 'env', 'sid', 'wid', 'from']
const STATUS = 'server_status'
const FRAMES = 60

const optionValue = (option: FilterType['options'][number]) => option.query_value || (option.method === 'or' || option.method === 'and' ? option.value : option.id)

function applyTo({ projectType, view }: BrowseManager, query: Record<string, string[]>): void {
  const filters: Filter[] = hiddenIn(projectType.value).map((option) => ({ type: 'advanced', option, negative: true }))
  for (const [param, values] of Object.entries(query)) {
    for (const type of view.filterTypes.value.filter((t) => t.query_param === param && t.id !== 'advanced')) {
      for (const option of type.options) if (values.includes(String(optionValue(option)))) filters.push({ type: type.id, option: option.id, negative: false })
    }
  }
  view.query.value = query.q?.[0] ?? ''
  view.filters.value = [...view.filters.value.filter((f) => f.type === STATUS), ...filters]
}

function usable(manager: BrowseManager | undefined): manager is BrowseManager {
  const view = manager?.view
  return typeof manager?.projectType?.value === 'string' && Array.isArray(view?.filters?.value) && Array.isArray(view.filterTypes?.value) && typeof view.query?.value === 'string'
}

function openAgain(app: ReadyApi, target: string): void {
  const page = document.querySelector('.router-view')?.firstElementChild
  const stop = app.onRoute(({ path }) => {
    stop()
    if (path !== '/') return
    let frames = 0
    const back = () => {
      if (app.route().path !== '/') return
      if (page?.isConnected !== false && ++frames < FRAMES) requestAnimationFrame(back)
      else app.router.replace(target)
    }
    requestAnimationFrame(back)
  })
  app.router.replace('/')
}

export function openBrowse(app: ReadyApi, type: TypeId, query: Record<string, string[]>): void {
  const path = `/browse/${type}`
  const route = app.route()
  if (!route.path.startsWith('/browse/')) return app.push({ path, query })
  const context = Object.fromEntries(CONTEXT_PARAMS.flatMap((name) => (route.query[name] === undefined ? [] : [[name, [route.query[name]].flat()]])))
  const params = new URLSearchParams()
  for (const [name, values] of Object.entries({ ...context, ...query })) for (const value of values) params.append(name, value)
  const manager = app.componentProvide<BrowseManager>(MANAGER)
  if (!usable(manager)) {
    app.report('state of the open browse page not reachable')
    return openAgain(app, `${path}?${params}`)
  }
  if (manager.projectType.value === type) {
    applyTo(manager, query)
    return
  }
  app.router.replace(`${path}?${params}`)
  let frames = 0
  const settle = () => {
    if (manager.projectType.value === type) applyTo(manager, query)
    else if (++frames < FRAMES) requestAnimationFrame(settle)
    else app.report('browse page did not switch to the chosen project type, filters not set')
  }
  requestAnimationFrame(settle)
}
