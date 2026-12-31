import type { IpcCall, LaterAnswer, ReadyApi, StartApi } from '../../../loader/src/api.ts'
import { PAGE_TITLE } from '../../shared/project-title.ts'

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
  at: number
  isAsked: boolean
  list: Promise<Version[] | null>
  versions: Version[]
  texts: Map<string, Promise<string | null | undefined>>
  allTexts: Promise<void> | null
}

interface Modal {
  show(...args: unknown[]): void
  hide(): void
}

type Query = string | string[] | null | undefined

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

const placeOf = (path: string, instance: Query, server: Query): Place | null => {
  const [, page, id, tab, version = ''] = path.split('/')
  if (page !== 'project' || !id) return null
  try {
    return { id: decodeURIComponent(id), version: tab === 'version' ? decodeURIComponent(version) : '', instance: String(instance ?? ''), isServer: !!server }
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

const names = (versions: readonly Version[], ids: readonly string[]) => {
  const missing = new Set(ids)
  return versions.length === missing.size && versions.every(({ id }) => missing.delete(id))
}

export function versionList(api: ReadyApi) {
  const expected = new Map<string, Opening>()
  const isRead = new WeakSet<Version>()
  const seenByVue = new WeakMap<Version, Version>()
  let open: Opening | null = null
  let purged: Promise<unknown> = Promise.resolve()
  let trustedFrom = 0

  const here = () => {
    const { path, query } = api.route()
    return placeOf(path, query.i, query.sid)
  }
  const current = () => {
    const place = here()
    const isIt = open && place && (open.place.id === place.id || open.versions[0]?.project_id === place.id) && open.place.instance === place.instance && !place.isServer
    return isIt ? open : null
  }

  const write = (version: Version, text: string | null) => {
    ;(seenByVue.get(version) ?? version).changelog = text
  }
  const showForNow = (versions: Version[], id: string) => {
    const text = api.t(id)
    for (const version of versions) {
      if (isRead.has(version)) continue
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
  }
  const put = (version: Version, text: string | null) => {
    isRead.add(version)
    write(version, text)
  }
  const atMostASecond = (work: Promise<void>, waiting: Version[]) => new Promise<void>((resolve) => {
    const stop = api.after(LONGEST_WAIT_MS, () => {
      showForNow(waiting, LOADING)
      resolve()
    })
    void work.finally(() => {
      stop()
      resolve()
    })
  })

  const addText = async ({ texts }: Opening, version: Version) => {
    const { id } = version
    const read = async (args: Record<string, unknown>) => {
      const found = await api.appCommand<Version | null>(`${CACHE}get_version`, { id, ...args })
      if (!found) throw new Error('no version')
      return found.changelog
    }
    const text = texts.get(id) ?? read({ cacheBehaviour: FRESH }).catch(() => read({})).catch(() => void texts.delete(id))
    texts.set(id, text)
    const found = await text
    if (found === undefined) showForNow([version], FAILED)
    else if (!isRead.has(version)) put(version, found)
  }
  const readAllTexts = async (opening: Opening) => {
    const missing = opening.versions.filter((version) => !isRead.has(version))
    const read = (args: Record<string, unknown>) => api.appCommand<Version[]>(`${CACHE}get_version_many`, { ids: missing.map(({ id }) => id), isForTexts: true, ...args })
    const full = await read({ cacheBehaviour: FRESH }).catch(() => read({})).catch(() => [])
    const texts = new Map(full.map(({ id, changelog }) => [id, changelog]))
    for (const version of missing) {
      const text = texts.get(version.id)
      if (text !== undefined) put(version, text)
    }
    if (texts.size === missing.length) return
    opening.allTexts = null
    showForNow(missing, FAILED)
  }
  const addAllTexts = (opening: Opening): Promise<void> => (opening.allTexts ??= readAllTexts(opening))

  const load = async (place: Place, project: Promise<Project | null>, hasVersions: boolean): Promise<Version[] | null> => {
    if (!incompatible.isGuarded || place.isServer || place.version || performance.now() < trustedFrom) return null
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
    return api.appCommand<Version[] | null>(`${CACHE}get_project_versions`, { projectId: place.id, cacheBehaviour: FRESH })
  }

  const forget = () => {
    trustedFrom = performance.now() + SERVER_KEEPS_MS
    expected.clear()
    if (open) open.at = -Infinity
    purged = api.appCommand(`${CACHE}purge_cache_types`, { cacheTypes: ['project_versions'] }).catch(() => {})
  }

  const forPage = async (opening: Opening, ids: string[]): Promise<LaterAnswer> => {
    opening.isAsked = true
    const versions = await opening.list
    if (!versions) expected.delete(opening.place.id)
    if (!versions || !names(versions, ids)) return null
    return () => {
      expected.delete(opening.place.id)
      opening.versions = versions
      open = opening
      return versions
    }
  }

  const answer = ({ args }: IpcCall): Promise<LaterAnswer> | undefined => {
    const { ids, cacheBehaviour, isForTexts } = args as { ids: string[]; cacheBehaviour?: string; isForTexts?: boolean }
    const place = here()
    if (!place || isForTexts || cacheBehaviour === 'bypass') return undefined
    const opening = expected.get(place.id)
    if (opening?.place.instance === place.instance && cacheBehaviour === FRESH) return forPage(opening, ids)
    const shown = current()
    if (!shown || performance.now() - shown.at > APP_KEEPS_MS || !names(shown.versions, ids)) return undefined
    return Promise.resolve(() => [...shown.versions])
  }

  api.answerLater(`${CACHE}get_version_many`, answer)
  api.afterCommand(`${CACHE}get_version_many`, (args) => {
    const { ids, cacheBehaviour } = args as { ids: string[]; cacheBehaviour?: string }
    const old = open
    if (cacheBehaviour !== 'bypass' || !old || !names(old.versions, ids)) return
    return () => {
      if (open === old) open = null
    }
  })
  api.afterCommand(`${CACHE}get_project`, (args) => {
    if ((args as { cacheBehaviour?: string }).cacheBehaviour === 'bypass' && here()) return forget
  })
  api.afterCommand(`${CACHE}purge_cache_types`, (args) => {
    const { cacheTypes } = args as { cacheTypes: string[] }
    if (cacheTypes.includes('version') && !cacheTypes.includes('project_versions')) return forget
  })
  api.onRoute(() => {
    if (!here()) open = null
  })

  let isReady = false
  const holdSwitch = (event: MouseEvent) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null
    if (isReady || !open || !button || button.disabled || button.textContent?.trim() !== api.t(SWITCH) || !button.closest('.items-start')?.querySelector(PAGE_TITLE)) return
    const shown = current()
    if (!shown || shown.versions.every((version) => isRead.has(version))) return
    event.preventDefault()
    event.stopImmediatePropagation()
    atMostASecond(addAllTexts(shown), shown.versions).then(() => {
      if (current() !== shown || !button.isConnected) return
      isReady = true
      button.click()
      isReady = false
    })
  }
  document.addEventListener('click', holdSwitch, { capture: true })
  api.onDispose(() => document.removeEventListener('click', holdSwitch, { capture: true }))
  incompatible.prepare = async (shown) => {
    const opening = open
    if (opening?.versions.some(({ id }) => id === shown)) await atMostASecond(addAllTexts(opening), opening.versions)
  }

  return {
    here,
    expect(place: Place, project: Promise<Project | null>, hasVersions: boolean): void {
      const at = performance.now()
      for (const [id, opening] of expected) if (at - opening.at > KEPT_MS) expected.delete(id)
      if (expected.get(place.id)?.place.instance === place.instance) return
      const opening: Opening = { place, at, isAsked: false, list: load(place, project, hasVersions).catch(() => null), versions: [], texts: new Map(), allTexts: null }
      expected.set(place.id, opening)
      const askForFull = async () => {
        const [versions, found] = await Promise.all([opening.list, project])
        if (!versions && !opening.isAsked && found?.versions?.length) await api.askEarly(`${CACHE}get_version_many`, { ids: found.versions, cacheBehaviour: FRESH })
      }
      askForFull().catch(() => {})
    },
    prepare({ version: id }: Place): Promise<void> | undefined {
      const version = id && open?.versions.find((v) => v.id === id)
      return version && open && !isRead.has(version) ? atMostASecond(addText(open, version), [version]) : undefined
    },
  }
}
