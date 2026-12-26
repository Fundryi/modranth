import type { ReadyApi } from '../../loader/src/api.ts'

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

export interface Dependency {
  project_id?: string | null
  version_id?: string | null
  file_name?: string | null
  dependency_type: string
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

export interface Row {
  row: HTMLElement
  item: Item
  title: HTMLAnchorElement
}

export interface ContentPage {
  manager(): ContentManager | null
  table(): Element | null
  items(): Item[]
  item(id: string): Item | undefined
  rows(): Row[]
}

const NONE: Item[] = []
const MANAGER = 'modrinth:contentManagerContext'
const ROWS = '[data-content-card-item]'
export const TABLE = '.app-viewport .flex.flex-col.gap-4>[role=table]'

const usable = (found: ContentManager | undefined): found is ContentManager => Array.isArray(found?.items?.value) && typeof found.target?.value?.gameVersion === 'string' && typeof found.setEnabled === 'function' && typeof found.remove === 'function'

export function contentPage(api: ReadyApi, hooks: { arrive?(manager: ContentManager): void; leave?(): void } = {}): ContentPage {
  let table: Element | null = null
  let manager: ContentManager | null = null
  let indexed: Item[] | null = null
  let byId = new Map<string, Item>()

  const forget = () => {
    table = null
    if (!manager) return
    manager = null
    indexed = null
    byId = new Map()
    hooks.leave?.()
  }
  const current = (): ContentManager | null => {
    if (!table?.isConnected || !table.matches(TABLE)) table = document.querySelector(TABLE)
    if (!table) {
      forget()
      return null
    }
    if (manager) return manager
    const found = api.componentProvide<ContentManager>(MANAGER)
    if (!usable(found)) return null
    manager = found
    hooks.arrive?.(found)
    return found
  }
  const items = () => current()?.items.value ?? NONE
  const index = (all: Item[]) => {
    if (all !== indexed) {
      indexed = all
      byId = new Map(all.map((entry) => [entry.id, entry]))
    }
    return byId
  }
  api.onRoute(forget)
  api.onDispose(forget)
  return {
    manager: current,
    table: () => (current() ? table : null),
    items,
    item: (id) => index(items()).get(id),
    rows() {
      const known = index(items())
      if (!table) return []
      return [...table.querySelectorAll<HTMLElement>(ROWS)].flatMap((row) => {
        const item = known.get(row.dataset.contentCardItem ?? '')
        const title = item && row.querySelector<HTMLAnchorElement>('a[href*="/project/"]')
        return item && title ? [{ row, item, title }] : []
      })
    },
  }
}

type UpdateListener = (selections: Selection[]) => void

const listeners = new WeakMap<ContentManager, Set<UpdateListener>>()

export function onUpdates(manager: ContentManager, listener: UpdateListener): () => void {
  let known = listeners.get(manager)
  if (!known) {
    const all = new Set<UpdateListener>()
    known = all
    listeners.set(manager, all)
    const { applyUpdates, installVersion } = manager
    const tell = (selections: Selection[]) => {
      for (const fn of all) fn(selections)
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
  known.add(listener)
  return () => known.delete(listener)
}

export async function loadVersions(api: ReadyApi, ids: Iterable<string>, changelog = false): Promise<Map<string, Version>> {
  const found = await api.publicApi.getMany<Version>(`/v2/versions${changelog ? '' : '?include_changelog=false'}`, [...new Set(ids)].sort())
  return new Map(found.filter((version) => Array.isArray(version.game_versions) && Array.isArray(version.loaders)).map((version) => [version.id, version]))
}

const ALSO_RUNS: Record<string, string[]> = { quilt: ['fabric'] }

export const loadersFor = (loader: string, type = 'mod'): string[] => (type === 'datapack' ? ['datapack'] : [loader, ...(ALSO_RUNS[loader] ?? [])])
