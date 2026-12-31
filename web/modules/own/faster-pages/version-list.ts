import type { IpcCall, LaterAnswer, ReadyApi } from '../../../loader/src/api.ts'

export interface Project {
  id: string
  slug?: string | null
  title: string
  versions?: string[]
  game_versions?: string[]
  loaders?: string[]
  team?: string | null
  organization?: string | null
}

export interface Place {
  id: string
  version: string
  isList: boolean
  instance: string
  isServer: boolean
}

interface Version {
  id: string
  project_id: string
  changelog: string | null
}

interface Instance {
  game_version: string
  loader: string
}

interface Opening {
  place: Place
  list: Promise<Version[] | null>
}

type Query = string | string[] | null | undefined

const CACHE = 'plugin:cache|'
const FRESH = 'must_revalidate'
const KEPT_MS = 5000
const AGAIN_MS = 1000
const AFTER_DRAWING_MS = 200
const SERVER_KEEPS_MS = 60_000
const APP_KEEPS_MS = 30 * 60_000

const placeOf = (path: string, instance: Query, server: Query): Place | null => {
  const [, page, id, tab, version = ''] = path.split('/')
  if (page !== 'project' || !id) return null
  try {
    return { id: decodeURIComponent(id), version: tab === 'version' ? decodeURIComponent(version) : '', isList: tab === 'versions', instance: String(instance ?? ''), isServer: !!server }
  } catch {
    return null
  }
}

export const placeIn = (address: string): Place | null => {
  const plain = address.replace(/#.*/, '')
  const path = plain.replace(/\?.*/, '')
  const query = new URLSearchParams(plain.slice(path.length))
  return placeOf(path, query.get('i'), query.get('sid'))
}

const needsTexts = ({ version, isList, instance, isServer }: Place) => !!version || isServer || (isList && !!instance)
const isSamePage = (a: Place, b: Place | null) => a.id === b?.id && a.instance === b.instance && needsTexts(a) === needsTexts(b)

const names = (versions: readonly Version[], ids: readonly string[]) => {
  const missing = new Set(ids)
  return versions.length === missing.size && versions.every(({ id }) => missing.delete(id))
}

export function versionList(api: ReadyApi) {
  const asked = new WeakSet<Version>()
  const seenByVue = new WeakMap<Version, Version>()
  const waiting = new Set<Version>()
  let pending: Opening | null = null
  let open: { at: number; versions: Version[] } | null = null
  let purged: Promise<unknown> = Promise.resolve()
  let trustedFrom = 0

  const here = () => {
    const { path, query } = api.route()
    return placeOf(path, query.i, query.sid)
  }

  const readTexts = async () => {
    const versions = [...waiting]
    waiting.clear()
    const ids = [...new Set(versions.map(({ id }) => id))]
    const read = async (args: Record<string, unknown>): Promise<Array<Version | null>> => ids.length === 1
      ? [await api.appCommand<Version | null>(`${CACHE}get_version`, { id: ids[0], ...args })]
      : api.appCommand<Version[]>(`${CACHE}get_version_many`, { ids, isForTexts: true, ...args })
    const found = await read({ cacheBehaviour: FRESH }).catch(() => read({})).catch(() => [])
    const texts = new Map(found.flatMap((version) => (version ? [[version.id, version.changelog]] : [])))
    const failed = api.t('label.failed-to-load-changelog')
    for (const version of versions) (seenByVue.get(version) ?? version).changelog = texts.has(version.id) ? texts.get(version.id) ?? null : failed
    api.after(AGAIN_MS, () => {
      for (const version of versions) if (!texts.has(version.id)) asked.delete(version)
    })
  }
  const ask = (versions: readonly Version[]) => {
    for (const version of versions) {
      if (asked.has(version)) continue
      asked.add(version)
      if (!waiting.size) queueMicrotask(() => void readTexts())
      waiting.add(version)
    }
  }
  const withOwnTexts = (versions: Version[]) => {
    const loading = api.t('instances.updater-modal.loading-changelog')
    for (const version of versions) {
      let text: string | null = loading
      Object.defineProperty(version, 'changelog', {
        enumerable: true,
        get(this: Version) {
          if (this !== version) {
            seenByVue.set(version, this)
            ask([version])
          }
          return text
        },
        set(value: string | null) {
          text = value
        },
      })
    }
    return versions
  }

  const load = async (place: Place, project: Promise<Project | null>, hasVersions: boolean): Promise<Version[] | null> => {
    if (needsTexts(place) || performance.now() < trustedFrom) return null
    const key = ['instances', 'summary', place.instance]
    const instance = place.instance ? api.contentQuery<Instance>(key) : null
    const installed = place.instance ? api.contentQuery<string[]>([...key, 'installed-project-ids', 'content']) : []
    if (instance === undefined || !installed) return null
    if (!hasVersions || instance) {
      const found = await project
      if (!found?.versions?.length || installed.includes(found.id)) return null
      if (instance && !(found.game_versions?.includes(instance.game_version) && found.loaders?.includes(instance.loader))) return null
    }
    await purged
    const versions = await api.appCommand<Version[] | null>(`${CACHE}get_project_versions`, { projectId: place.id, cacheBehaviour: FRESH })
    return versions && withOwnTexts(versions)
  }

  const answer = ({ args }: IpcCall): Promise<LaterAnswer> | undefined => {
    const { ids, cacheBehaviour, isForTexts } = args as { ids: string[]; cacheBehaviour?: string; isForTexts?: boolean }
    if (!ids.length || isForTexts || cacheBehaviour === 'bypass') return undefined
    const opening = pending
    if (opening && cacheBehaviour === FRESH && isSamePage(opening.place, here())) return opening.list.then((versions) => {
      const forget = () => {
        if (pending === opening) pending = null
      }
      if (!versions) forget()
      if (!versions || !names(versions, ids)) return null
      return () => {
        forget()
        if (isSamePage(opening.place, here())) open = { at: performance.now(), versions }
        return versions
      }
    })
    const shown = open
    if (!shown || performance.now() - shown.at > APP_KEEPS_MS || !names(shown.versions, ids)) return undefined
    return Promise.resolve(() => [...shown.versions])
  }
  api.answerLater(`${CACHE}get_version_many`, answer)

  const startAnew = () => {
    open = null
    trustedFrom = performance.now() + SERVER_KEEPS_MS
    return () => {
      purged = api.appCommand(`${CACHE}purge_cache_types`, { cacheTypes: ['project_versions'] }).catch(() => {})
    }
  }
  const isOpen = (projectId: string) => open?.versions[0]?.project_id === projectId
  api.afterCommand(`${CACHE}get_project`, (args) => {
    const { id, cacheBehaviour } = args as { id: string; cacheBehaviour?: string }
    if (cacheBehaviour === 'bypass' && isOpen(id)) return startAnew()
  })
  api.afterCommand(`${CACHE}purge_cache_types`, (args) => {
    const { cacheTypes } = args as { cacheTypes: string[] }
    if (cacheTypes.includes('version') && !cacheTypes.includes('project_versions')) return startAnew()
  })
  api.afterCommand('plugin:instance|instance_install_project_with_dependencies', (args) => {
    if (open && isOpen((args as { request: { project_id: string } }).request.project_id)) ask(open.versions)
  })
  api.onRoute(() => {
    const place = here()
    if (!place || (pending && isSamePage(pending.place, place))) open = null
    if (place?.isList && place.instance) api.after(AFTER_DRAWING_MS, () => ask(open?.versions ?? []))
  })

  return {
    here,
    expect(place: Place, project: Promise<Project | null>, hasVersions: boolean): void {
      if (pending && isSamePage(pending.place, place)) return
      const opening: Opening = { place, list: load(place, project, hasVersions).catch(() => null) }
      pending = opening
      api.after(KEPT_MS, () => {
        if (pending === opening) pending = null
      })
      const askForFull = async () => {
        const [versions, found] = await Promise.all([opening.list, project])
        if (!versions && pending === opening && found?.versions?.length) await api.askEarly(`${CACHE}get_version_many`, { ids: found.versions, cacheBehaviour: FRESH })
      }
      askForFull().catch(() => {})
    },
    readAhead: ({ version }: Place): void => ask(open?.versions.filter(({ id }) => id === version) ?? []),
  }
}
