import type { ReadyApi } from '../../../loader/src/api.ts'
import type { AppRoute, AppUser, FeatureApi, FeatureHost, FeatureManifest, Island, IslandSpec, RouteTarget } from './contract.ts'

interface RawRoute {
  path?: string
  fullPath?: string
  name?: unknown
  params?: Record<string, unknown>
  query?: Record<string, unknown>
}

interface RawRouter {
  currentRoute?: { value?: RawRoute }
  push(target: RouteTarget): Promise<unknown>
  afterEach(fn: () => void): () => void
}

interface RawAuth {
  isReady?: { value?: unknown }
  user?: { value?: { id?: unknown; username?: unknown; avatar_url?: unknown } | null }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

function appRouter(): RawRouter | null {
  const container = document.querySelector('#app') as (Element & { __vue_app__?: { config?: { globalProperties?: { $router?: RawRouter } } } }) | null
  return container?.__vue_app__?.config?.globalProperties?.$router ?? null
}

function readRoute(): AppRoute {
  const raw = appRouter()?.currentRoute?.value ?? {}
  const params: Record<string, string> = {}
  for (const [name, value] of Object.entries(raw.params ?? {})) if (value !== undefined && value !== null && value !== '') params[name] = Array.isArray(value) ? value.join('/') : String(value)
  const query: Record<string, string | string[]> = {}
  for (const [name, value] of Object.entries(raw.query ?? {})) if (value !== undefined && value !== null) query[name] = Array.isArray(value) ? value.map(String) : String(value)
  return { path: raw.path ?? '', fullPath: raw.fullPath ?? raw.path ?? '', name: typeof raw.name === 'string' ? raw.name : null, params, query }
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input,textarea,select'))
}

function createIsland(api: ReadyApi, spec: IslandSpec): Island {
  let element: HTMLElement | null = null
  let key = ''
  let failedKey: string | null = null
  let removed = false
  let cleanups: Array<() => void> = []

  const unmount = () => {
    for (const fn of cleanups.splice(0).reverse()) {
      try {
        fn()
      } catch (e) {
        api.report(`island ${spec.id} cleanup failed (${message(e)})`)
      }
    }
    element?.remove()
    element = null
  }
  const mount = (nextKey: string) => {
    unmount()
    key = nextKey
    const node = document.createElement(spec.tag ?? 'div')
    node.setAttribute('data-modranth-island', spec.id)
    element = node
    cleanups = []
    try {
      spec.render(node, (fn) => cleanups.push(fn))
      failedKey = null
    } catch (e) {
      failedKey = nextKey
      unmount()
      api.report(`island ${spec.id} not drawn (${message(e)})`)
    }
  }
  const update = (force: boolean) => {
    if (removed) return
    const place = spec.place()
    if (!place || 'missing' in place) {
      if (element) unmount()
      failedKey = null
      return
    }
    const nextKey = spec.key?.() ?? ''
    if (failedKey === nextKey && !force) return
    if (!element || force || nextKey !== key) mount(nextKey)
    if (!element) return
    const before = place.before ?? null
    const inPlace = element.parentNode === place.parent && (!before || before === element || (element.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
    if (!inPlace) place.parent.insertBefore(element, before)
  }
  const stop = api.onDomChange(() => update(false))
  update(false)
  return {
    refresh: () => update(true),
    remove() {
      removed = true
      stop()
      unmount()
    },
  }
}

export function createHost(api: ReadyApi, manifest: FeatureManifest): FeatureApi & { dispose(): void } {
  const disposers: Array<() => void> = []
  const prefix = `modranth:module:${manifest.id}:`
  const keep = (fn: () => void) => {
    disposers.push(fn)
    return fn
  }
  const user = (): AppUser | null | undefined => {
    const auth = api.rootProvide<RawAuth>('modrinth:auth')
    if (!auth || auth.isReady?.value === false) return undefined
    const raw = auth.user?.value
    if (!raw || typeof raw.id !== 'string') return null
    return { id: raw.id, username: String(raw.username ?? ''), avatarUrl: typeof raw.avatar_url === 'string' ? raw.avatar_url : null }
  }
  const host: FeatureHost = {
    island(spec) {
      const island = createIsland(api, spec)
      keep(island.remove)
      return island
    },
    route: readRoute,
    onRoute(fn) {
      const router = appRouter()
      if (!router) throw new Error('router not reachable')
      return keep(router.afterEach(() => fn(readRoute())))
    },
    push(target) {
      const router = appRouter()
      if (!router) throw new Error('router not reachable')
      router.push(target).catch((e: unknown) => api.report(`navigation to ${target.path} failed (${message(e)})`))
    },
    openExternal(url) {
      if (new URL(url).protocol !== 'https:') throw new Error('only https links are opened')
      const context = api.rootProvide<{ openExternalUrl?: (url: string) => void }>('modrinth:pageContext')
      if (typeof context?.openExternalUrl !== 'function') throw new Error('openExternalUrl not reachable')
      context.openExternalUrl(url)
    },
    shortcut(shortcut) {
      const onKey = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.isComposing || event.altKey) return
        if (event.key.toLowerCase() !== shortcut.key.toLowerCase()) return
        if ((event.ctrlKey || event.metaKey) !== !!shortcut.ctrlOrMeta || (shortcut.shift !== undefined && event.shiftKey !== shortcut.shift)) return
        if (!shortcut.whileTyping && isTyping(event.target)) return
        event.preventDefault()
        shortcut.run(event)
      }
      window.addEventListener('keydown', onKey, true)
      return keep(() => window.removeEventListener('keydown', onKey, true))
    },
    user,
    onUser(fn) {
      let last = JSON.stringify(user())
      return keep(
        api.onDomChange(() => {
          const next = user()
          const text = JSON.stringify(next)
          if (text === last) return
          last = text
          fn(next)
        }),
      )
    },
    async callClient<T>(module: string, method: string, ...args: unknown[]): Promise<T> {
      const client = api.rootProvide<{ labrinth?: Record<string, Record<string, unknown> | undefined> }>('modrinth:modrinthClient')
      const target = client?.labrinth?.[module]
      const fn = target?.[method]
      if (typeof fn !== 'function') throw new Error(`client has no ${module}.${method}`)
      return (await fn.apply(target, args)) as T
    },
    value(option) {
      const declared = manifest.options?.find((o) => o.id === option)
      if (!declared) throw new Error(`unknown option ${option}`)
      const fallback = typeof declared.default === 'boolean' ? (declared.default ? 'on' : 'off') : declared.default
      try {
        return localStorage.getItem(prefix + option) ?? fallback
      } catch {
        return fallback
      }
    },
    onOption(option, fn) {
      const onChange = (event: Event) => {
        const detail = (event as CustomEvent<{ module?: string; option?: string }>).detail
        if (detail?.module === manifest.id && detail.option === option) fn()
      }
      window.addEventListener('modranth:option', onChange)
      return keep(() => window.removeEventListener('modranth:option', onChange))
    },
    stored<T>(key: string): T | null {
      try {
        const text = localStorage.getItem(prefix + key)
        return text === null ? null : (JSON.parse(text) as T)
      } catch {
        return null
      }
    },
    store(key, value) {
      try {
        if (value === null || value === undefined) localStorage.removeItem(prefix + key)
        else localStorage.setItem(prefix + key, JSON.stringify(value))
      } catch (e) {
        api.report(`setting ${key} not saved (${message(e)})`)
      }
    },
    onDispose(fn) {
      disposers.push(fn)
    },
  }
  return {
    ...api,
    ...host,
    dispose() {
      for (const fn of disposers.splice(0).reverse()) fn()
    },
  }
}
