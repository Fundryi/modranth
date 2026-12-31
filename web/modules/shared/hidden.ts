const KEY = 'modrinth-advanced-exclusion-filters'
const PROJECT_KINDS = ['mod', 'plugin', 'datapack']
const ONLY_FOR: Array<[start: string, types: string[]]> = [
  ['telemetry', ['mod', 'plugin', 'modpack', 'server']],
  ['system_interactions', ['mod', 'plugin', 'modpack']],
]

const isKind = (id: string) => PROJECT_KINDS.includes(id)
const isOffered = (id: string, type: string | null) => {
  if (isKind(id)) return type !== null && isKind(type) && id !== type
  return type === null || ONLY_FOR.every(([start, types]) => !id.startsWith(start) || types.includes(type))
}
const fieldOf = (id: string) => (isKind(id) ? 'all_project_types' : 'disclosure_types')

export function hiddenIn(type: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && isOffered(id, type)) : []
  } catch {
    return []
  }
}

export const hiddenQuery = (ids: string[], server: boolean): string[] => ids.map((id) => (server ? `!${id}` : `${fieldOf(id)}!=${id}`))

export const hiddenFilter = (ids: string[]): string => ids.map((id) => `${fieldOf(id)} NOT IN [${JSON.stringify(id)}]`).join(' AND ')
