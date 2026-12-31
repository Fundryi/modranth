import type { IpcCall, ReadyApi, StartApi } from '../../../loader/src/api.ts'

interface Version {
  id: string
  project_id: string
  changelog: string | null
  game_versions: string[]
  loaders: string[]
}

interface Instance {
  game_version: string
  loader: string
}

interface Opening {
  id: string
  at: number
  list: Promise<Version[] | null>
  versions: Version[] | null
  ids: Set<string>
  texts: Map<string, Promise<string | null>>
  allTexts: Promise<void> | null
  isFull: boolean
  isOld: boolean
}

interface Modal {
  show(...args: unknown[]): void
  hide(): void
}

const CACHE = 'plugin:cache|'
const FRESH = 'must_revalidate'
const KEPT_MS = 5000
const OWN_REQUEST_MS = 400
const SERVER_KEEPS_MS = 60_000
const APP_KEEPS_MS = 30 * 60_000
const SWITCH = 'app.project.install-button.switch-version'

const incompatible = { isGuarded: false, prepare: async (_shown: string | undefined) => {} }

export function guardIncompatible(api: StartApi): void {
  api.onProvide('modrinth:contentInstall', (install) => {
    const connect = install.setIncompatibilityWarningModal
    const versions = install.incompatibilityWarningVersions as { value: Version[] } | undefined
    if (typeof connect !== 'function' || !versions) return
    install.setIncompatibilityWarningModal = (modal: Modal | null) => {
      incompatible.isGuarded = !!modal
      connect(modal && { show: (...args: unknown[]) => void incompatible.prepare(versions.value[0]?.id).then(() => modal.show(...args)), hide: () => modal.hide() })
    }
  })
}

const placeIn = (address: string) => {
  const [path = '', query] = address.split('?')
  const [, page, id = '', tab, version = ''] = path.split('/')
  if (page !== 'project') return null
  const params = new URLSearchParams(query)
  const installsAny = params.has('i') && (tab === 'versions' || tab === 'version')
  return { id: decodeURIComponent(id), version: tab === 'version' ? decodeURIComponent(version) : '', query: params, installsAny }
}

export function versionList(api: ReadyApi) {
  const expected = new Map<string, Opening>()
  let open: Opening | null = null
  let installing: Opening | null = null
  let purged: Promise<unknown> = Promise.resolve()
  let trustedFrom = 0

  const names = (versions: readonly Version[], ids: readonly string[]) => {
    const missing = new Set(ids)
    return versions.length === missing.size && versions.every(({ id }) => missing.delete(id))
  }

  const textOf = ({ texts }: Opening, id: string): Promise<string | null> => {
    const known = texts.get(id)
    if (known) return known
    const read = (args: Record<string, unknown>) => api.appCommand<Version | null>(`${CACHE}get_version`, { id, ...args })
    const text = read({ cacheBehaviour: FRESH })
      .catch(() => read({}))
      .then((version) => version?.changelog ?? null)
      .catch(() => {
        texts.delete(id)
        return null
      })
    texts.set(id, text)
    return text
  }
  const addText = async (opening: Opening, id: string) => {
    const version = opening.isFull ? null : opening.versions?.find((v) => v.id === id)
    if (version) version.changelog = await textOf(opening, id)
  }
  const readAllTexts = async (opening: Opening) => {
    const full = await api.appCommand<Version[]>(`${CACHE}get_version_many`, { ids: [...opening.ids], cacheBehaviour: FRESH, isForTexts: true }).catch(() => null)
    if (!full || !opening.versions) {
      opening.allTexts = null
      return
    }
    const texts = new Map(full.map(({ id, changelog }) => [id, changelog]))
    for (const version of opening.versions) version.changelog = texts.get(version.id) ?? version.changelog
    opening.isFull = true
  }
  const addAllTexts = (opening: Opening): Promise<void> => {
    if (!opening.versions || opening.isFull) return Promise.resolve()
    return (opening.allTexts ??= readAllTexts(opening))
  }

  const load = async (id: string, query: URLSearchParams): Promise<Version[] | null> => {
    if (!incompatible.isGuarded || query.has('sid') || performance.now() < trustedFrom) return null
    const instanceId = query.get('i')
    const [versions, installed, instance] = await Promise.all([
      purged.then(() => api.appCommand<Version[] | null>(`${CACHE}get_project_versions`, { projectId: id, cacheBehaviour: FRESH })),
      instanceId ? api.appCommand<string[]>('plugin:instance|instance_get_installed_project_ids', { instanceId }) : ([] as string[]),
      instanceId ? api.appCommand<Instance | null>('plugin:instance|instance_get', { instanceId }) : null,
    ])
    if (!versions?.[0] || installed.includes(versions[0].project_id)) return null
    const fits = ({ game_versions, loaders }: Version) => !instance || (game_versions.includes(instance.game_version) && loaders.includes(instance.loader))
    return versions.some(fits) ? versions : null
  }

  const forget = () => {
    trustedFrom = performance.now() + SERVER_KEEPS_MS
    expected.clear()
    if (open) open.isOld = true
    purged = api.appCommand(`${CACHE}purge_cache_types`, { cacheTypes: ['project_versions'] }).catch(() => {})
  }

  const forPage = async (opening: Opening, ids: string[], version: string, installsAny: boolean): Promise<Version[] | null> => {
    const light = opening.list.then((versions) => (versions && names(versions, ids) ? { versions, isFull: false } : null))
    const first = await Promise.race([light, new Promise<'late'>((resolve) => api.after(OWN_REQUEST_MS, () => resolve('late')))])
    const askApp = async () => {
      const app = api.appCommand<Version[]>(`${CACHE}get_version_many`, { ids, cacheBehaviour: FRESH }).then((versions) => ({ versions, isFull: true }))
      return Promise.any([light.then((found) => found ?? app), app])
    }
    const found = first === 'late' ? await askApp() : first
    if (!found) return null
    Object.assign(opening, found)
    if (installsAny) void addAllTexts(opening)
    await addText(opening, version)
    return found.versions
  }

  const answer = ({ args }: IpcCall): Promise<Version[] | null> | undefined => {
    const { ids, cacheBehaviour, isForTexts } = args as { ids: string[]; cacheBehaviour?: string; isForTexts?: boolean }
    const { path, query } = api.route()
    const place = placeIn(query.i ? `${path}?i` : path)
    if (!place || !ids.length || isForTexts) return undefined
    const opening = expected.get(place.id)
    if (opening && cacheBehaviour === FRESH) {
      expected.delete(place.id)
      opening.ids = new Set(ids)
      open = opening
      return forPage(opening, ids, place.version, place.installsAny)
    }
    if (open?.id !== place.id) return undefined
    if (cacheBehaviour === 'bypass') {
      if (ids.some((id) => open?.ids.has(id))) forget()
      return undefined
    }
    if (!open.versions || open.isOld || performance.now() - open.at > APP_KEEPS_MS || !names(open.versions, ids)) return undefined
    installing = open
    if (!cacheBehaviour) void addAllTexts(open)
    return Promise.resolve([...open.versions])
  }

  api.answerLater(`${CACHE}get_version_many`, answer)
  api.answerIpc(`${CACHE}purge_cache_types`, ({ args }) => {
    const { cacheTypes } = args as { cacheTypes: string[] }
    if (cacheTypes.includes('version') && !cacheTypes.includes('project_versions')) forget()
    return undefined
  })
  api.onRoute(({ path }) => {
    if (!placeIn(path)) open = null
  })

  let isReady = false
  const holdSwitch = (event: MouseEvent) => {
    if (isReady) return
    const button = event.target instanceof Element ? event.target.closest('button') : null
    if (!open?.versions || open.isFull || button?.textContent?.trim() !== api.t(SWITCH)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    addAllTexts(open).then(() => {
      isReady = true
      button.click()
      isReady = false
    })
  }
  document.addEventListener('click', holdSwitch, { capture: true })
  incompatible.prepare = async (shown) => {
    if (shown && installing?.ids.has(shown)) await addAllTexts(installing)
  }
  api.onDispose(() => {
    document.removeEventListener('click', holdSwitch, { capture: true })
    incompatible.prepare = async () => {}
  })

  return {
    expect(address: string): void {
      const place = placeIn(address)
      if (!place) return
      const at = performance.now()
      for (const [id, opening] of expected) if (at - opening.at > KEPT_MS) expected.delete(id)
      if (expected.has(place.id)) return
      const opening: Opening = { id: place.id, at, list: load(place.id, place.query).catch(() => null), versions: null, ids: new Set(), texts: new Map(), allTexts: null, isFull: false, isOld: false }
      expected.set(place.id, opening)
      if (place.version) void textOf(opening, place.version)
    },
    isUsable: (id: string, ids: readonly string[]): Promise<boolean> => (expected.get(id) ?? open)?.list.then((versions) => !!versions && names(versions, ids)) ?? Promise.resolve(false),
    prepare(address: string): Promise<void> | undefined {
      const place = placeIn(address)
      if (!place || !open) return undefined
      if (place.installsAny) void addAllTexts(open)
      return addText(open, place.version)
    },
  }
}
