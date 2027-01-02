import type { ReadyApi } from '../../loader/src/api.ts'
import { listed } from '../../loader/src/texts.ts'
import { loadVersions, type ContentPage, type Item, type Version } from './content.ts'
import { words } from './words.ts'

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
  const linked = !Array.isArray(instances) || instances.some(({ id, link }) => id === manager.persistKey && link)
  const from = [kind, managed, linked, pack, all]
  const before = merged.get(own)
  if (before?.from.every((value, i) => value === from[i])) return before.items
  const known = kind === 'instance' ? (!linked || Array.isArray(pack)) && (!managed || Array.isArray(all)) : !managed
  const items = !known ? null : linked || managed ? [...new Map([...(linked ? (pack ?? []) : []), ...(all ?? []), ...own].map((item) => [item.file_path ?? item.file_name, item])).values()] : own
  merged.set(own, { from, items })
  return items
}

async function needsIn(api: ReadyApi, versions: Map<string, Version>): Promise<Map<string, Need[]>> {
  const pinned = [...versions.values()].flatMap((version) => (version.dependencies ?? []).flatMap((need) => (!need.project_id && need.version_id ? [need.version_id] : [])))
  const targets = pinned.length ? await loadVersions(api, pinned) : new Map<string, Version>()
  return new Map(
    [...versions].map(([id, version]) => [
      id,
      (version.dependencies ?? []).flatMap((need): Need[] => {
        const project = need.project_id ?? targets.get(need.version_id ?? '')?.project_id
        return project ? [{ project, type: need.dependency_type, version: need.version_id ?? null }] : []
      }),
    ]),
  )
}

export async function loadNeeds(api: ReadyApi, items: Item[]): Promise<Needs> {
  const versions = await loadVersions(api, items.flatMap((item) => item.version?.id ?? []))
  return {
    items,
    versions,
    needs: await needsIn(api, versions),
    has,
  }
}

export function keepNeeds(api: ReadyApi) {
  let known: Needs = { items: [], versions: new Map(), needs: new Map(), has }
  const asked = new Set<string>()
  const unasked = (items: Item[]) => items.filter((item) => item.version && !asked.has(item.version.id))
  return {
    now: (items: Item[]): Needs | null => (unasked(items).length ? null : { ...known, items }),
    async load(items: Item[]): Promise<Needs> {
      const fresh = unasked(items)
      const more = await loadNeeds(api, fresh)
      known = { ...more, versions: new Map([...known.versions, ...more.versions]), needs: new Map([...known.needs, ...more.needs]) }
      for (const item of fresh) if (item.version) asked.add(item.version.id)
      return { ...known, items }
    },
  }
}

export interface Clash {
  here: string[]
  coming: string[]
}

export function findClashes({ items, needs }: Pick<Needs, 'items' | 'needs'>, coming: Version[]): Map<string, Clash> {
  const on = items.flatMap((item) => (item.enabled && item.project && item.project_type === 'mod' ? [{ project: item.project.id, version: item.version?.id, title: item.project.title }] : []))
  const next = coming.map(({ id, project_id }) => ({ project: project_id, version: id }))
  type Mod = { project: string; version: string | undefined }
  const excludes = (a: Mod, b: Mod) => clashes(needs.get(a.version ?? '') ?? [], b.project, b.version)
  const apart = (a: Mod) => (b: Mod) => a.project !== b.project && (excludes(a, b) || excludes(b, a))
  return new Map(next.flatMap((mod): Array<[string, Clash]> => {
    const here = [...new Set(on.filter(apart(mod)).map(({ title }) => title))]
    const others = next.filter(apart(mod)).map(({ project }) => project)
    return here.length || others.length ? [[mod.project, { here, coming: others }]] : []
  }))
}

const LONGEST_WAIT_MS = 4000

export function loadClashes(api: ReadyApi, items: Item[], coming: Version[]): Promise<Map<string, Clash>> {
  const load = async () => {
    const versions = coming.length ? await loadVersions(api, items.flatMap((item) => (item.enabled && item.project_type === 'mod' && item.version?.id) || [])) : new Map<string, Version>()
    return findClashes({ items, needs: await needsIn(api, new Map([...versions, ...coming.map((version) => [version.id, version] as const)])) }, coming)
  }
  return new Promise((resolve) => {
    const cancel = api.after(LONGEST_WAIT_MS, () => resolve(new Map()))
    load()
      .catch((e: unknown) => {
        api.loadFailed('what these mods do not work with', e)
        return new Map<string, Clash>()
      })
      .then((found) => {
        cancel()
        resolve(found)
      })
  })
}

export const clashText = (here: string[], others: string[]): string =>
  !here.length ? (others.length ? words.clash({ mods: listed(others) }) : '') : others.length ? words.clashBoth({ mods: listed(here), others: listed(others) }) : words.clashHere({ mods: listed(here) })
