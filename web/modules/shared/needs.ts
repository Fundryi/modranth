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
const QUILT_FABRIC_API = 'qvIfYCYJ'
const FABRIC_KOTLIN = 'Ha28R6CL'
const QUILT_KOTLIN = 'lwVhp9o5'
export const LOADER_APIS = [FABRIC_API, QUILT_FABRIC_API, 'Aqlf1Shp']
const QUILT_OWN: Record<string, string> = { [FABRIC_API]: QUILT_FABRIC_API, [FABRIC_KOTLIN]: QUILT_KOTLIN }
const STANDS_FOR: Record<string, string[]> = {
  [QUILT_FABRIC_API]: [FABRIC_API],
  Aqlf1Shp: [FABRIC_API],
  [QUILT_KOTLIN]: [FABRIC_KOTLIN],
  sk9rgfiA: ['AANobbMI', '4ZqxOvjD'],
}

export const standsFor = (one: string, project: string): boolean => one === project || !!STANDS_FOR[one]?.includes(project)

export const has = (item: Item, project: string): boolean => !!item.project && standsFor(item.project.id, project)

export const quiltOwn = (loader: string, project: string): string | undefined => (loader === 'quilt' ? QUILT_OWN[project] : undefined)

export const otherPin = (needs: Need[], project: string, version: string | undefined): string | null => {
  const about = needs.filter((need) => need.type === 'required' && need.project === project)
  return about.some((need) => !need.version || need.version === version) ? null : (about[0]?.version ?? null)
}

export const clashes = (needs: Need[], project: string, version: string | undefined): boolean => {
  const about = needs.filter((need) => need.project === project)
  return about.some((need) => need.type === 'incompatible' && (need.version ? need.version === version : about.every((one) => one.type === 'incompatible')))
}

export function atOdds({ items, needs }: Needs, coming: Version): Item | undefined {
  const own = (coming.dependencies ?? []).flatMap((need): Need[] => (need.project_id ? [{ project: need.project_id, type: need.dependency_type, version: need.version_id ?? null }] : []))
  return items.find((item) => item.enabled && item.project && item.project.id !== coming.project_id && (clashes(needs.get(item.version?.id ?? '') ?? [], coming.project_id, coming.id) || clashes(own, item.project.id, item.version?.id)))
}

const merged = new WeakMap<Item[], { from: unknown[]; items: Item[] | null }>()

export function allItems(api: ReadyApi, page: ContentPage): Item[] | null {
  const manager = page.manager()
  if (!manager) return null
  const own = manager.items.value
  const { kind } = manager.target.value
  const managed = !!manager.managed?.value
  const instances = api.contentQuery<Array<{ id: string; link?: unknown }>>(['instances', 'list'])
  const pack = api.contentQuery<Item[]>(['linkedModpackContent', manager.persistKey])
  const all = api.contentQuery<{ contentItems?: Item[] | null }>(['instances', 'content', manager.persistKey])?.contentItems
  const from = [kind, managed, instances, pack, all]
  const before = merged.get(own)
  if (before?.from.every((value, i) => value === from[i])) return before.items
  const linked = !Array.isArray(instances) || instances.some(({ id, link }) => id === manager.persistKey && link)
  const known = kind === 'instance' ? (!linked || Array.isArray(pack)) && (!managed || Array.isArray(all)) : !managed
  const items = !known ? null : linked || managed ? [...new Map([...(linked ? (pack ?? []) : []), ...(all ?? []), ...own].map((item) => [item.file_path ?? item.file_name, item])).values()] : own
  merged.set(own, { from, items })
  return items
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
    has,
  }
}
