import type { PublicApi, ReadyApi } from '../../loader/src/api.ts'
import { perTurn } from './turn.ts'

export interface Item {
  id: string
  project_type: string
  file_name: string
  file_path?: string
  date_added?: string
  enabled: boolean
  installing?: boolean
  locked?: boolean
  has_update?: boolean
  update_version_id?: string | null
  project?: { id: string; slug?: string; title: string; icon_url?: string | null }
  version?: { id: string; version_number: string; date_published?: string }
  owner?: { name: string }
  synced_pack?: unknown
}

export interface Target {
  kind?: string
  gameVersion: string
  loader: string
}

interface Dependency {
  project_id?: string | null
  version_id?: string | null
  file_name?: string | null
  dependency_type: string
}

export interface VersionFile {
  filename: string
  primary?: boolean
  hashes?: { sha1?: string; sha512?: string }
}

export interface Version {
  id: string
  project_id: string
  name: string
  version_number: string
  version_type: string
  date_published: string
  game_versions: string[]
  loaders: string[]
  dependencies?: Dependency[]
  files?: VersionFile[]
  changelog?: string | null
}

export interface Selection {
  id: string
  projectId: string
  version: { id: string }
}

export interface ContentManager {
  items: { value: Item[] }
  target: { value: Target }
  managed?: { value: unknown }
  busy?: { value: unknown }
  persistKey?: string
  setEnabled(items: Item[], enabled: boolean): Promise<void>
  remove(items: Item[]): Promise<void>
  installVersion?(item: Item, version: Version): Promise<void>
  applyUpdates?(selections: Selection[], ...rest: unknown[]): Promise<void>
}

interface Card {
  row: HTMLElement
  item: Item
  title: HTMLAnchorElement | null
}

interface Row extends Card {
  title: HTMLAnchorElement
}

export interface ContentPage {
  manager(): ContentManager | null
  table(): Element | null
  items(): Item[]
  item(id: string): Item | undefined
  cards(): Card[]
  rows(): Row[]
}

export const withoutDisabled = (path: string): string => path.replace(/\.disabled$/, '')

const NONE: Item[] = []
const MANAGER = 'modrinth:contentManagerContext'
const ROWS = '[data-content-card-item]'
const TABLE = '[role=table]'
const EMPTY_LIST = '.mx-auto.max-w-\\[448px\\]'
export const LIST_PAGES = /^\/(instance|hosting\/manage)\//
const CONTENT_TAB = /^\/instance\/[^/]+(\/projects\/[^/]+)?\/?$/
const FRESH_MS = 5 * 60 * 1000

const usable = (found: ContentManager | undefined): found is ContentManager => Array.isArray(found?.items?.value) && typeof found.target?.value?.gameVersion === 'string' && typeof found.setEnabled === 'function' && typeof found.remove === 'function'

const inColumn = (css: string) => document.querySelector('.app-viewport')?.querySelector(`.flex.flex-col.gap-4>${css}`)
let last: WeakRef<Element> | undefined
const listAt = perTurn((path: string): { place: Element | null | undefined; manager?: ContentManager | undefined } => {
  const isStillShown = !!last?.deref()?.isConnected
  const place = isStillShown || LIST_PAGES.test(path) ? (inColumn(TABLE) ?? (isStillShown || CONTENT_TAB.test(path) ? inColumn(EMPTY_LIST) : null)) : null
  last = place ? new WeakRef(place) : undefined
  return { place }
})
const rowsOf = perTurn((table: Element) => [...table.querySelectorAll<HTMLElement>(ROWS)].map((row) => ({ row, id: row.dataset.contentCardItem ?? '', title: row.querySelector<HTMLAnchorElement>('a[href*="/project/"]') })))

export const toolbarOf = perTurn((table: Element) => table.parentElement?.querySelector('.min-h-\\[42px\\]') ?? null)

const indexes = new WeakMap<Item[], Map<string, Item>>()
const indexOf = (all: Item[]) => {
  let index = indexes.get(all)
  if (!index) indexes.set(all, (index = new Map(all.map((item) => [item.id, item]))))
  return index
}

export function contentPage(api: ReadyApi, hooks: { arrive?(manager: ContentManager): void; leave?(): void } = {}): ContentPage {
  let table: Element | null = null
  let manager: ContentManager | null = null

  const forget = () => {
    table = null
    if (!manager) return
    manager = null
    hooks.leave?.()
  }
  const current = (): ContentManager | null => {
    if (manager && table?.isConnected) return manager
    const list = listAt(api.route().path)
    if (list.place && !('manager' in list)) list.manager = api.componentProvide<ContentManager>(MANAGER)
    const { place, manager: found } = list
    if (!place || !usable(found)) {
      forget()
      return null
    }
    if (found !== manager) {
      forget()
      manager = found
      table = place
      hooks.arrive?.(found)
    }
    table = place
    return found
  }
  const items = () => current()?.items.value ?? NONE
  const cards = () => {
    const index = indexOf(items())
    return (table ? rowsOf(table) : []).flatMap(({ row, id, title }): Card[] => {
      const item = index.get(id)
      return item ? [{ row, item, title }] : []
    })
  }
  let path = api.route().path
  api.onRoute((route) => {
    if (route.path === path) return
    path = route.path
    forget()
  })
  api.onDispose(forget)
  return {
    manager: current,
    table: () => (current() ? table : null),
    items,
    item: (id) => indexOf(items()).get(id),
    cards,
    rows: () => cards().filter((card): card is Row => card.title !== null),
  }
}

type UpdateListener = (selections: Selection[]) => void

const listeners = new WeakMap<ContentManager, { all: Set<UpdateListener>; undo(): void }>()

export function onUpdates(manager: ContentManager, listener: UpdateListener): () => void {
  let known = listeners.get(manager)
  if (!known) {
    const all = new Set<UpdateListener>()
    const { applyUpdates, installVersion } = manager
    const undo = () => {
      if (applyUpdates) manager.applyUpdates = applyUpdates
      if (installVersion) manager.installVersion = installVersion
      listeners.delete(manager)
    }
    known = { all, undo }
    listeners.set(manager, known)
    const tell = (selections: Selection[]) => {
      for (const fn of all) {
        try {
          fn(selections)
        } catch (e) {
          reportError(e)
        }
      }
    }
    if (applyUpdates) {
      manager.applyUpdates = (selections, ...rest) => {
        tell(selections)
        return applyUpdates(selections, ...rest)
      }
    }
    if (installVersion) {
      manager.installVersion = (item, version) => {
        if (item.project) tell([{ id: item.id, projectId: item.project.id, version }])
        return installVersion(item, version)
      }
    }
  }
  const { all, undo } = known
  all.add(listener)
  return () => {
    if (all.delete(listener) && !all.size) undo()
  }
}

const byId = (versions: Version[]) => new Map(versions.filter((version) => Array.isArray(version.game_versions) && Array.isArray(version.loaders)).map((version) => [version.id, version]))

const kept = new WeakMap<PublicApi, Map<string, { at: number; version: Promise<Version | undefined> }>>()

export async function loadVersions({ publicApi }: ReadyApi, ids: Iterable<string>, changelog = false): Promise<Map<string, Version>> {
  const wanted = [...new Set(ids)].sort()
  if (changelog) return byId(await publicApi.getMany<Version>('/v2/versions', wanted))
  const known = kept.get(publicApi) ?? new Map<string, { at: number; version: Promise<Version | undefined> }>()
  kept.set(publicApi, known)
  for (const [id, { at }] of known) if (Date.now() - at > FRESH_MS) known.delete(id)
  const unknown = wanted.filter((id) => !known.has(id))
  if (unknown.length) {
    const at = Date.now()
    const answer = publicApi.getMany<Version>('/v2/versions?include_changelog=false', unknown).then(byId)
    for (const id of unknown) known.set(id, { at, version: answer.then((versions) => versions.get(id)) })
    answer.catch(() => {
      for (const id of unknown) if (known.get(id)?.at === at) known.delete(id)
    })
  }
  const versions = await Promise.all(wanted.map((id) => known.get(id)?.version))
  return new Map(versions.flatMap((version) => (version ? [[version.id, version]] : [])))
}

const LOADER_NAMES: Record<string, string> = { neoforge: 'NeoForge', liteloader: 'LiteLoader', modloader: 'ModLoader' }

export const loaderName = (loader: string): string => LOADER_NAMES[loader] ?? loader.charAt(0).toUpperCase() + loader.slice(1)

const ALSO_RUNS: Record<string, string[]> = { quilt: ['fabric'] }

export const loadersFor = (loader: string, type = 'mod'): string[] => (type === 'datapack' ? ['datapack'] : [loader, ...(ALSO_RUNS[loader] ?? [])])

export interface LoaderVersion {
  id: string
  stable?: boolean
}

export interface LoaderList {
  gameVersions: Array<{ id: string; loaders?: LoaderVersion[]; versionGroup?: string | null }>
  versionGroups?: Array<{ id: string; loaders: LoaderVersion[] }>
}

const LOADER_LISTS: Record<string, string> = { neoforge: 'neo' }
const EVERY_VERSION = '${modrinth.gameVersion}'

export const loaderListName = (loader: string): string => LOADER_LISTS[loader] ?? loader

export function loaderVersions({ gameVersions, versionGroups }: LoaderList, minecraft: string): LoaderVersion[] {
  const own = gameVersions.find(({ id }) => id === minecraft)
  const entry = own?.loaders?.length || own?.versionGroup ? own : own && gameVersions.find(({ id }) => id === EVERY_VERSION)
  return versionGroups?.find(({ id }) => id === entry?.versionGroup)?.loaders ?? entry?.loaders ?? []
}
