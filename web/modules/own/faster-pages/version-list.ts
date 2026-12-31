import type { IpcCall, LaterAnswer, ReadyApi, StartApi } from '../../../loader/src/api.ts'
import { PAGE_TITLE } from '../../shared/project-title.ts'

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
  query: string
  at: number
  list: Promise<Version[] | null>
  versions: Version[]
  texts: Map<string, Promise<string | null | undefined>>
  allTexts: Promise<void> | null
  isOld: boolean
}

interface Modal {
  show(...args: unknown[]): void
  hide(): void
}

const CACHE = 'plugin:cache|'
const FRESH = 'must_revalidate'
const KEPT_MS = 5000
const LONGEST_WAIT_MS = 1000
const SERVER_KEEPS_MS = 60_000
const APP_KEEPS_MS = 30 * 60_000
const SWITCH = 'app.project.install-button.switch-version'
const LOADING = 'instances.updater-modal.loading-changelog'
const FAILED = 'label.failed-to-load-changelog'

const incompatible = { isGuarded: false, prepare: async (_shown: string | undefined) => {} }

export function guardIncompatible(api: StartApi): void {
  api.onProvide('modrinth:contentInstall', (install) => {
    const connect = install.setIncompatibilityWarningModal
    const versions = install.incompatibilityWarningVersions as { value: Version[] } | undefined
    if (typeof connect !== 'function' || !versions) return
    let turn = 0
    install.setIncompatibilityWarningModal = (modal: Modal | null) => {
      incompatible.isGuarded = !!modal
      connect(modal && {
        show(...args: unknown[]) {
          const mine = ++turn
          const list = versions.value
          void incompatible.prepare(list[0]?.id).then(() => mine === turn && versions.value === list && modal.show(...args))
        },
        hide() {
          turn++
          modal.hide()
        },
      })
    }
  })
}

const placeIn = (address: string) => {
  const [path = '', query] = address.split('?')
  const [, page, id = '', tab, version = ''] = path.split('/')
  if (page !== 'project') return null
  const params = new URLSearchParams(query)
  const installsAny = params.has('i') && (tab === 'versions' || tab === 'version')
  try {
    return { id: decodeURIComponent(id), version: tab === 'version' ? decodeURIComponent(version) : '', query: params, installsAny }
  } catch {
    return null
  }
}

const names = (versions: readonly Version[], ids: readonly string[]) => {
  const missing = new Set(ids)
  return versions.length === missing.size && versions.every(({ id }) => missing.delete(id))
}

export function versionList(api: ReadyApi) {
  const expected = new Map<string, Opening>()
  const isRead = new WeakSet<Version>()
  const seenByVue = new WeakMap<Version, Version>()
  let open: Opening | null = null
  let installing: Opening | null = null
  let purged: Promise<unknown> = Promise.resolve()
  let trustedFrom = 0
  let isLive = true

  const isOf = (opening: Opening, projectId: string | undefined) => opening.id === projectId || opening.versions[0]?.project_id === projectId
  const current = () => (open && isOf(open, placeIn(api.route().path)?.id) ? open : null)
  const unread = ({ versions }: Opening) => versions.filter((version) => !isRead.has(version))

  const write = (version: Version, text: string | null) => {
    ;(seenByVue.get(version) ?? version).changelog = text
  }
  const showForNow = (version: Version, text: string) => {
    write(version, text)
    Object.defineProperty(version, 'changelog', {
      configurable: true,
      enumerable: true,
      get(this: Version) {
        if (this !== version) seenByVue.set(version, this)
        return text
      },
      set(value: string | null) {
        Object.defineProperty(version, 'changelog', { value, writable: true, configurable: true, enumerable: true })
      },
    })
  }
  const put = (version: Version, text: string | null | undefined) => {
    if (text === undefined) return showForNow(version, api.t(FAILED))
    isRead.add(version)
    write(version, text)
  }
  const atMostASecond = async (work: Promise<void>, waiting: Version[]) => {
    const isDone = await Promise.race([work.then(() => true, () => true), new Promise<false>((resolve) => api.after(LONGEST_WAIT_MS, () => resolve(false)))])
    if (!isDone) for (const version of waiting) if (!isRead.has(version)) showForNow(version, api.t(LOADING))
  }

  const textOf = ({ texts }: Opening, id: string): Promise<string | null | undefined> => {
    const known = texts.get(id)
    if (known) return known
    const read = (args: Record<string, unknown>) => api.appCommand<Version | null>(`${CACHE}get_version`, { id, ...args })
    const text = read({ cacheBehaviour: FRESH })
      .catch(() => read({}))
      .then((version) => version?.changelog ?? null)
      .catch(() => void texts.delete(id))
    texts.set(id, text)
    return text
  }
  const addText = async (opening: Opening, version: Version) => {
    const text = await textOf(opening, version.id)
    if (!isRead.has(version)) put(version, text)
  }
  const readAllTexts = async (opening: Opening) => {
    const read = (args: Record<string, unknown>) => api.appCommand<Version[]>(`${CACHE}get_version_many`, { ids: opening.versions.map(({ id }) => id), isForTexts: true, ...args })
    const full = await read({ cacheBehaviour: FRESH })
      .catch(() => read({}))
      .catch(() => [])
    const texts = new Map(full.map(({ id, changelog }) => [id, changelog]))
    for (const version of unread(opening)) put(version, texts.get(version.id))
    if (unread(opening).length) opening.allTexts = null
  }
  const addAllTexts = (opening: Opening): Promise<void> => (opening.allTexts ??= readAllTexts(opening))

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

  const forPage = async (opening: Opening, ids: string[], { id, version, installsAny }: { id: string; version: string; installsAny: boolean }): Promise<LaterAnswer> => {
    const versions = await opening.list
    if (!versions && expected.get(id) === opening) expected.delete(id)
    if (!versions || !names(versions, ids)) return null
    opening.versions = versions
    const opened = versions.find((v) => v.id === version)
    if (opened) await addText(opening, opened)
    return () => {
      expected.delete(id)
      open = opening
      if (installsAny) void addAllTexts(opening)
      return versions
    }
  }

  const answer = ({ args }: IpcCall): Promise<LaterAnswer> | undefined => {
    const { ids, cacheBehaviour, isForTexts } = args as { ids: string[]; cacheBehaviour?: string; isForTexts?: boolean }
    const { path, query } = api.route()
    const place = placeIn(query.i ? `${path}?i` : path)
    if (!place || !ids.length || isForTexts || cacheBehaviour === 'bypass') return undefined
    const opening = expected.get(place.id)
    if (opening && cacheBehaviour === FRESH) return forPage(opening, ids, place)
    const shown = current()
    if (!shown || shown.isOld || performance.now() - shown.at > APP_KEEPS_MS || !names(shown.versions, ids)) return undefined
    return Promise.resolve(() => {
      installing = shown
      if (!cacheBehaviour) void addAllTexts(shown)
      return [...shown.versions]
    })
  }

  api.answerLater(`${CACHE}get_version_many`, answer)
  api.answerIpc(`${CACHE}get_project`, ({ args }) => {
    if ((args as { cacheBehaviour?: string }).cacheBehaviour === 'bypass' && placeIn(api.route().path)) forget()
    return undefined
  })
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
    const shown = current()
    if (isReady || !shown || !unread(shown).length) return
    const button = event.target instanceof Element ? event.target.closest('button') : null
    if (!button || button.disabled || button.textContent?.trim() !== api.t(SWITCH) || !button.closest('.items-start')?.querySelector(PAGE_TITLE)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    atMostASecond(addAllTexts(shown), shown.versions).then(() => {
      if (!isLive || current() !== shown || !button.isConnected) return
      isReady = true
      button.click()
      isReady = false
    })
  }
  document.addEventListener('click', holdSwitch, { capture: true })
  incompatible.prepare = async (shown) => {
    const opening = [installing, open].find((o) => o?.versions.some(({ id }) => id === shown))
    if (opening) await atMostASecond(addAllTexts(opening), opening.versions)
  }
  api.onDispose(() => {
    isLive = false
    document.removeEventListener('click', holdSwitch, { capture: true })
    incompatible.prepare = async () => {}
  })

  return {
    expect(address: string): void {
      const place = placeIn(address)
      if (!place) return
      const at = performance.now()
      for (const [id, opening] of expected) if (at - opening.at > KEPT_MS) expected.delete(id)
      const query = place.query.toString()
      if (expected.get(place.id)?.query === query) return
      const opening: Opening = { id: place.id, query, at, list: load(place.id, place.query).catch(() => null), versions: [], texts: new Map(), allTexts: null, isOld: false }
      expected.set(place.id, opening)
      if (place.version) void textOf(opening, place.version)
    },
    isUsable: (id: string, ids: readonly string[]): Promise<boolean> => (expected.get(id) ?? open)?.list.then((versions) => !!versions && names(versions, ids)) ?? Promise.resolve(false),
    prepare(address: string): Promise<void> | undefined {
      const place = placeIn(address)
      if (!place || !open) return undefined
      if (place.installsAny && !open.isOld && isOf(open, place.id)) void addAllTexts(open)
      const version = open.versions.find(({ id }) => id === place.version)
      return version && !isRead.has(version) ? atMostASecond(addText(open, version), [version]) : undefined
    },
  }
}
