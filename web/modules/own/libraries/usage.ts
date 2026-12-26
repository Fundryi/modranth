import type { Item } from '../../shared/content.ts'
import type { Needs } from '../../shared/needs.ts'

export interface LibraryItem extends Item {
  size?: number
  project?: Item['project'] & { categories?: string[]; additional_categories?: string[] }
}

export interface Usage {
  neededBy: Map<string, Item[]>
  unused: LibraryItem[]
  unclear: Item[]
}

const LIBRARIES_IN_MORE_CATEGORIES = new Set(
  Object.values({
    almanac: 'Gi02250Z',
    azurelib: '7zlUOZvb',
    bookshelf: 'uy4Cnpcm',
    cristelLib: 'cl223EMc',
    curios: 'vvuO3ImH',
    fzzyConfig: 'hYykXjDp',
    geckolib: '8BmcQJ2H',
    lithostitched: 'XaDC71GB',
    malilib: 'GcWjdA9I',
    midnightlib: 'codAaoxh',
    patchouli: 'nU0bVIaL',
    rhino: 'sk9knFPE',
    searchables: 'fuuu3xnx',
    sophisticatedCore: 'nmoqTijg',
    terrablender: 'kkmrDlKT',
    trinkets: '5aaWibi9',
    yacl: '1eAoo2KR',
    yungsApi: 'Ua7DFN59',
  }),
)

function isLibrary({ project, project_type }: LibraryItem): boolean {
  if (!project || project_type !== 'mod') return false
  const categories = [...(project.categories ?? []), ...(project.additional_categories ?? [])]
  return LIBRARIES_IN_MORE_CATEGORIES.has(project.id) || (categories.length > 0 && categories.every((category) => category === 'library'))
}

export function usageOf({ items, needs, has }: Needs): Usage {
  const wants = items.flatMap((item) => (needs.get(item.version?.id ?? '') ?? []).filter((need) => need.type !== 'incompatible').map((need) => ({ item, ...need })))
  const usage: Usage = { neededBy: new Map(), unused: [], unclear: items.filter((item) => item.project_type === 'mod' && !needs.has(item.version?.id ?? '')) }
  for (const item of items) {
    if (!item.project) continue
    const users = wants.filter((want) => has(item, want.project) && want.item.project?.id !== item.project?.id)
    const requiredBy = new Map(users.flatMap((user) => (user.type === 'required' && user.item.project_type === 'mod' ? [[user.item.project?.id, user.item] as const] : [])))
    if (requiredBy.size) usage.neededBy.set(item.id, [...requiredBy.values()])
    if (!users.length && isLibrary(item)) usage.unused.push(item)
  }
  return usage
}
