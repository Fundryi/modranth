export interface Filter {
  type: string
  option: string
  negative?: boolean
}

export interface FilterOption {
  id: string
  method?: string
  value?: string
  query_value?: string
  sub_options?: FilterOption[]
}

export interface FilterType {
  id: string
  query_param: string
  options: FilterOption[]
  allows_custom_options?: string
}

interface Kept extends Filter {
  param: string
  value: string
}

export interface Memory {
  filters: Kept[]
  sort: string
  count: number
}

export const UNSET: Memory = { filters: [], sort: 'relevance', count: 20 }

const HANDLED_BY_APP = ['advanced', 'server_status', 'project_id']
const FROM_INSTANCE = ['game_version', 'server_game_version', 'environment', 'mod_loader', 'modpack_loader', 'plugin_loader', 'plugin_platform', 'shader_loader']
const PROJECT_KINDS = ['mod', 'plugin', 'datapack']

export const excludes = (type: string, id: string) => !PROJECT_KINDS.includes(id) || (PROJECT_KINDS.includes(type) && id !== type)
export const own = (filter: Filter) => !HANDLED_BY_APP.includes(filter.type)
const free = (filter: Filter) => !FROM_INSTANCE.includes(filter.type)

function find(options: FilterOption[], id: string): FilterOption | undefined {
  for (const option of options) {
    const found = option.id === id ? option : find(option.sub_options ?? [], id)
    if (found) return found
  }
  return undefined
}

function address(option: FilterOption, negative: boolean, server: boolean): string | undefined {
  if (server) return negative ? `!${option.id}` : option.id
  if (option.query_value) return negative ? undefined : option.query_value
  const value = option.method === 'or' || option.method === 'and' ? option.value : option.id
  return negative ? value?.replace(':', '!=') : value
}

export function keep(filters: Filter[], types: FilterType[], server: boolean, before: Memory | undefined, instance: boolean): Kept[] {
  const kept = filters.filter((filter) => own(filter) && (!instance || free(filter))).flatMap(({ type: id, option: name, negative = false }): Kept[] => {
    const type = types.find((found) => found.id === id)
    const option = type && find(type.options, name)
    const value = option ? address(option, negative, server) : type?.allows_custom_options && !negative ? name : undefined
    return type && value ? [{ type: id, option: name, negative, param: type.query_param, value }] : []
  })
  const all = instance ? [...(before?.filters ?? []).filter((filter) => !free(filter)), ...kept] : kept
  return all.filter((filter, at) => all.findIndex((other) => other.type === filter.type && other.option === filter.option) === at)
}

export const usable = (memory: Memory, instance: boolean) => (instance ? memory.filters.filter(free) : memory.filters)

export function toQuery(memory: Memory, server: boolean, instance: boolean, excluded: string[]): Array<[string, string]> {
  const query = usable(memory, instance).map(({ param, value }): [string, string] => [param, value])
  if (memory.sort !== UNSET.sort) query.push([server ? 'ss' : 's', memory.sort])
  if (memory.count !== UNSET.count) query.push(['m', String(memory.count)])
  if (query.length) for (const id of excluded) query.push(['a', server ? `!${id}` : `${PROJECT_KINDS.includes(id) ? 'all_project_types' : 'disclosure_types'}!=${id}`])
  return query
}
