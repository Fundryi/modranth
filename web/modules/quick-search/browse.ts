import type { ReadyApi } from '../../loader/src/api.ts'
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
const APP_FILTERS = ['server_status', 'advanced']
const FRAMES = 60

const optionValue = (option: FilterType['options'][number]) => option.query_value || (option.method === 'or' || option.method === 'and' ? option.value : option.id)

function applyTo({ view }: BrowseManager, query: Record<string, string[]>): void {
  const filters: Filter[] = []
  for (const [param, values] of Object.entries(query)) {
    for (const type of view.filterTypes.value.filter((t) => t.query_param === param)) {
      for (const option of type.options) if (values.includes(String(optionValue(option)))) filters.push({ type: type.id, option: option.id, negative: false })
    }
  }
  view.query.value = query.q?.[0] ?? ''
  view.filters.value = [...view.filters.value.filter((f) => APP_FILTERS.includes(f.type)), ...filters]
}

function usable(manager: BrowseManager | undefined): manager is BrowseManager {
  const view = manager?.view
  return typeof manager?.projectType?.value === 'string' && Array.isArray(view?.filters?.value) && Array.isArray(view.filterTypes?.value) && typeof view.query?.value === 'string'
}

export function openBrowse(app: ReadyApi, type: TypeId, query: Record<string, string[]>): void {
  const path = `/browse/${type}`
  const route = app.route()
  const manager = route.path.startsWith('/browse/') ? app.componentProvide<BrowseManager>(MANAGER) : undefined
  if (!usable(manager)) {
    if (route.path.startsWith('/browse/')) app.report('state of the open browse page not reachable')
    app.push({ path, query })
    return
  }
  if (manager.projectType.value === type) {
    applyTo(manager, query)
    return
  }
  const params = new URLSearchParams()
  for (const name of CONTEXT_PARAMS) for (const value of [route.query[name] ?? []].flat()) params.append(name, value)
  for (const [name, values] of Object.entries(query)) for (const value of values) params.append(name, value)
  app.router.replace(`${path}?${params}`)
  let frames = 0
  const settle = () => {
    if (manager.projectType.value === type) applyTo(manager, query)
    else if (++frames < FRAMES) requestAnimationFrame(settle)
    else app.report('browse page did not switch to the chosen project type, filters not set')
  }
  requestAnimationFrame(settle)
}
