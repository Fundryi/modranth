import type { ReadyApi } from '../../loader/src/api.ts'
import { loadVersions, type ContentPage, type Item, type Version } from './content.ts'

export interface Need {
  project: string
  type: string
  version: string | null
}

export interface Needs {
  items: Item[]
  versions: Map<string, Version>
  needs: Map<string, Need[]>
  has(item: Item, project: string): boolean
}

const FABRIC_API = 'P7dR8mSH'
const STANDS_FOR: Record<string, string[]> = {
  qvIfYCYJ: [FABRIC_API],
  Aqlf1Shp: [FABRIC_API],
  lwVhp9o5: ['Ha28R6CL'],
  sk9rgfiA: ['AANobbMI'],
}

export function allItems(api: ReadyApi, page: ContentPage): Item[] | null {
  const manager = page.manager()
  if (!manager) return null
  const own = page.items()
  const managed = !!manager.managed?.value
  const alone = managed ? null : own
  if (manager.target.value.kind !== 'instance') return alone
  const pack = api.contentQuery<Item[]>(['linkedModpackContent', manager.persistKey])
  const all = api.contentQuery<{ contentItems?: Item[] | null }>(['instances', 'content', manager.persistKey])?.contentItems
  if (!Array.isArray(pack) || (managed && !Array.isArray(all))) return alone
  const byFile = new Map([...pack, ...(all ?? []), ...own].map((item) => [item.file_name, item]))
  return [...byFile.values()]
}

export async function loadNeeds(api: ReadyApi, items: Item[]): Promise<Needs> {
  const versions = await loadVersions(api, items.flatMap((item) => item.version?.id ?? []))
  const pinned = [...versions.values()].flatMap((version) => (version.dependencies ?? []).flatMap((need) => (!need.project_id && need.version_id ? [need.version_id] : [])))
  const targets = pinned.length ? await loadVersions(api, pinned) : new Map<string, Version>()
  const needs = new Map(
    [...versions].map(([id, version]) => [
      id,
      (version.dependencies ?? []).flatMap((need): Need[] => {
        const project = need.project_id ?? targets.get(need.version_id ?? '')?.project_id
        return project ? [{ project, type: need.dependency_type, version: need.version_id ?? null }] : []
      }),
    ]),
  )
  return {
    items,
    versions,
    needs,
    has: (item, project) => !!item.project && (item.project.id === project || !!STANDS_FOR[item.project.id]?.includes(project)),
  }
}
