const KEY = 'modrinth-advanced-exclusion-filters'
const PROJECT_KINDS = ['mod', 'plugin', 'datapack']

const isKind = (id: string) => PROJECT_KINDS.includes(id)
const fieldOf = (id: string) => (isKind(id) ? 'all_project_types' : 'disclosure_types')

export function hiddenIn(type: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(ids) ? ids.map(String).filter((id) => !isKind(id) || (type !== null && isKind(type) && id !== type)) : []
  } catch {
    return []
  }
}

export const hiddenQuery = (ids: string[], server: boolean): string[] => ids.map((id) => (server ? `!${id}` : `${fieldOf(id)}!=${id}`))

export const hiddenFilter = (ids: string[]): string => ids.map((id) => `${fieldOf(id)} NOT IN [${JSON.stringify(id)}]`).join(' AND ')
