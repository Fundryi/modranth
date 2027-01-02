import type { AppQuery, AppRoute, AppSettings, AppUser, DataMark, Facts, IpcAnswer, IpcCall, Island, IslandSpec, IslandsSpec, KeyedPlace, ModuleManifest, ModuleOption, PublicApi, ReadyApi, RouteTarget, Shortcut, StartApi, Step } from './api.ts'
import type { FetchFilter } from './fetch-filter.ts'
import { markAttribute, markData, markHidden } from './hidden.ts'
import { createIsland, createIslands } from './island.ts'
import type { MediaShim } from './media.ts'
import type { Jobs } from './job.ts'
import { message } from './message.ts'
import type { DomWatch } from './observer.ts'
import type { PageLoad } from './page-load.ts'
import { pinComputed } from './pin.ts'
import { isOutage, RequestError, type RateLimit } from './public-api.ts'
import { optionKey, optionText, readOption, readStored, type OptionValue, type Store } from './settings.ts'
import type { AddShortcut } from './shortcuts.ts'
import type { StyleService } from './styles.ts'
import type { VueCapture } from './vue-capture.ts'

export const OPTION_EVENT = 'modranth:option'
const CLIENT_KEY = 'modrinth:modrinthClient'
const AUTH_KEY = 'modrinth:auth'

export interface Owner {
  module: string
  manifest: ModuleManifest
  strategy: string
  disposers: Array<() => void>
}

export interface Services {
  win: Window
  facts: Facts
  options: Record<string, OptionValue>
  shortcuts: AddShortcut
  publicApi: PublicApi
  rateLimit: RateLimit
  store: Store
  filter: FetchFilter | null
  media: MediaShim | null
  watch: DomWatch
  pageLoad: PageLoad
  styles: StyleService
  vue: VueCapture
  steps: Record<string, Step>
  errors: string[]
  jobs: Jobs | null
  report(line: string): void
  unavailable(module: string, reason: string | null, isNeeded?: boolean): void
}

interface AppClient {
  request?(path: string, options: { api: string; version: number; method: string }): Promise<unknown>
  labrinth?: Record<string, Record<string, unknown> | undefined>
}

const CONTENT_QUERIES = [['instances', 'list'], ['instances', 'summary'], ['instances', 'content'], ['instances', 'processes'], ['linkedModpackContent'], ['worlds'], ['system', 'java-versions'], ['system', 'jre'], ['system', 'memory']]
const ID_PATTERN = '[A-Za-z0-9]{8}'

function allowsRequest(allowed: readonly string[], request: string): boolean {
  return allowed.some((entry) => new RegExp(`^${entry.split('{id}').map((part) => part.replace(/[^\w /-]/g, '\\$&')).join(ID_PATTERN)}$`).test(request))
}

export function invokeOf<T>(win: Window): ((command: string, args: unknown) => Promise<T>) | undefined {
  return (win as Window & { __TAURI_INTERNALS__?: { invoke?(command: string, args: unknown): Promise<T> } }).__TAURI_INTERNALS__?.invoke
}

export function dispose(owner: Owner): void {
  for (const fn of owner.disposers.splice(0).reverse()) {
    try {
      fn()
    } catch {
      continue
    }
  }
}

const SESSION_COMMAND = /^plugin:(http\|fetch|mr-auth\|)/
const PURGE = 'plugin:cache|purge_cache_types'
const CLIENT_ERRORS = ['ModrinthApiError', 'ModrinthServerError']
const CODE_ERRORS = ['TypeError', 'SyntaxError', 'ReferenceError', 'RangeError']

function clientError(e: unknown): Error {
  const { name, statusCode, originalError } = (e ?? {}) as { name?: unknown; statusCode?: unknown; originalError?: { name?: unknown } }
  if (typeof statusCode === 'number') return new RequestError(statusCode, message(e))
  const fromNetwork = CLIENT_ERRORS.includes(String(name)) && !CODE_ERRORS.includes(String(originalError?.name))
  return fromNetwork ? new RequestError(0, message(e)) : new Error(message(e))
}

function removable(owner: Owner, stop: () => void): () => void {
  const once = () => {
    const index = owner.disposers.indexOf(once)
    if (index >= 0) owner.disposers.splice(index, 1)
    stop()
  }
  owner.disposers.push(once)
  return once
}

function withoutCredentials(key: string): string {
  if (key === CLIENT_KEY) throw new Error('the client of the app is only reachable through callClient')
  if (key === AUTH_KEY) throw new Error('the session of the app is only reachable through user and onUser')
  return key
}

function declaredOption(owner: Owner, id: string): ModuleOption {
  const option = owner.manifest.options?.find((o) => o.id === id)
  if (!option) throw new Error(`unknown option ${id}`)
  return option
}

function wrapGlobal(win: Window, name: string, wrap: (real: unknown) => unknown, onError: (e: unknown) => void): () => void {
  const target = win as unknown as Record<string, unknown>
  const descriptor = Object.getOwnPropertyDescriptor(target, name)
  if (descriptor && !descriptor.configurable) throw new Error(`window.${name} is not configurable`)
  let real: unknown = descriptor && 'value' in descriptor ? descriptor.value : descriptor?.get ? descriptor.get.call(win) : undefined
  const first = real
  let active = true
  let lastReal: unknown = undefined
  let lastWrapped: unknown = undefined
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: descriptor ? descriptor.enumerable ?? true : true,
    get() {
      if (!active || real === undefined || real === null) return real
      if (real !== lastReal) {
        lastReal = real
        try {
          lastWrapped = wrap(real)
        } catch (e) {
          lastWrapped = real
          onError(e)
        }
      }
      return lastWrapped
    },
    set(value: unknown) {
      real = value
    },
  })
  return () => {
    active = false
    if (real !== first) Object.defineProperty(target, name, { value: real, writable: true, configurable: true, enumerable: true })
    else if (descriptor) Object.defineProperty(target, name, descriptor)
    else delete target[name]
  }
}

export function createStartApi(services: Services, owner: Owner): StartApi {
  const add = (dispose: () => void) => owner.disposers.push(dispose)
  const label = `${owner.module}/${owner.strategy}`
  return {
    facts: services.facts,
    option(id: string): boolean {
      return services.options[`${owner.module}:${id}`] === true
    },
    value(id: string): string {
      const option = declaredOption(owner, id)
      return optionText(option.live ? readOption(services.store, owner.module, option) : services.options[`${owner.module}:${id}`] ?? option.default)
    },
    remembered(name: string): boolean {
      return services.store.get(optionKey(owner.module, name)) === '1'
    },
    answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer): void {
      if (SESSION_COMMAND.test(command)) throw new Error(`${command} can carry the session of the app and is not answered by modules`)
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.answerIpc(command, answer, label))
    },
    answerLater(command, answer): void {
      if (SESSION_COMMAND.test(command)) throw new Error(`${command} can carry the session of the app and is not answered by modules`)
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.answerLater(command, answer, label))
    },
    answerHttp(url: string, body: unknown): void {
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.answerHttp(url, body))
    },
    replaceMediaQuery(query: string, replacement: string): void {
      if (!services.media) throw new Error('matchMedia shim not installed')
      add(services.media.replace(query, replacement))
    },
    onProvide(key: string, fn: (value: Record<string, unknown>) => void): void {
      let live = true
      add(() => {
        live = false
      })
      services.vue.onProvide(withoutCredentials(key), (value) => {
        if (live) fn(value)
      })
    },
    pinComputed(target: unknown, value: unknown, name?: string): boolean {
      const key = name ? `${owner.module}:${name}` : `${owner.module}:pin`
      return pinComputed(target, value, (step) => {
        services.steps[key] = step
      }, () => services.win.performance.now())
    },
    wrapGlobal(name: string, wrap: (real: unknown) => unknown): void {
      if (name === 'fetch') throw new Error('window.fetch can carry the session of the app and is not wrapped by modules')
      add(wrapGlobal(services.win, name, wrap, (e) => services.report(`${owner.module}: wrapping window.${name} failed (${message(e)})`)))
    },
    markData(name: string, compute: () => DataMark | null): void {
      add(markData(services.win, services.watch, name, compute, services.errors))
    },
    addStyle(css: string, isFirst?: boolean): () => void {
      return removable(owner, services.styles.add(css, isFirst))
    },
  }
}

interface GlobalProperties {
  $t?: (id: string) => unknown
  $router?: {
    replace(path: string): Promise<unknown>
    beforeEach(guard: (to: { path: string; fullPath: string }) => unknown): () => void
    afterEach(fn: () => void): () => void
    push(target: RouteTarget): Promise<unknown>
    getRoutes(): Array<{ path: string; name?: unknown }>
    currentRoute?: { value?: { path?: string; params?: Record<string, unknown>; query?: Record<string, unknown>; hash?: string } }
  }
  $i18n?: {
    locale?: unknown
    getLocaleMessage?: (locale: string) => unknown
    global?: { getLocaleMessage?: (locale: string) => unknown }
  }
}

interface QueryClient {
  getQueryData<T>(key: readonly unknown[]): T | undefined
  getQueryState(key: readonly unknown[]): { status?: string } | undefined
  setQueryData?(key: readonly unknown[], value: unknown): unknown
  defaultQueryOptions?(query: AppQuery & { _defaulted?: boolean }): unknown
  invalidateQueries?(filter: { queryKey: readonly unknown[] }): Promise<void>
  isMutating?(filters: { mutationKey: readonly unknown[] }): number
  getMutationCache?(): { build(client: QueryClient, options: Record<string, unknown>): { execute(variables?: unknown): Promise<unknown> } }
  getQueryCache(): { subscribe(fn: (event: { query?: { queryKey?: unknown; queryHash?: string } }) => void): () => void }
}

export function globalProperties(vue: VueCapture): GlobalProperties {
  const app = vue.app()
  return (app && app.config && app.config.globalProperties ? app.config.globalProperties : {}) as GlobalProperties
}

export function translate(vue: VueCapture, id: string): string | null {
  const t = globalProperties(vue).$t
  if (typeof t !== 'function') return null
  const value = t(id)
  return typeof value === 'string' ? value : null
}

export function localeMessages(vue: VueCapture, locale: string): Record<string, unknown> | null {
  const i18n = globalProperties(vue).$i18n
  if (!i18n) return null
  const get = typeof i18n.getLocaleMessage === 'function' ? i18n.getLocaleMessage.bind(i18n) : i18n.global && typeof i18n.global.getLocaleMessage === 'function' ? i18n.global.getLocaleMessage.bind(i18n.global) : null
  if (!get) return null
  const value = get(locale)
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function queryClient(vue: VueCapture): QueryClient | null {
  const app = vue.app()
  const client = app ? app._context.provides['VUE_QUERY_CLIENT'] : undefined
  return client && typeof (client as QueryClient).getQueryData === 'function' ? (client as QueryClient) : null
}

interface TooltipDirective {
  mounted?(element: HTMLElement, binding: { value: string | { text: string; class: string }; modifiers: Record<string, boolean> }): void
  beforeUnmount?(element: HTMLElement): void
}

interface Auth {
  isReady?: { value?: unknown }
  user?: { value?: { id?: unknown; username?: unknown; avatar_url?: unknown } | null }
}

export const readPath = (vue: VueCapture): string => globalProperties(vue).$router?.currentRoute?.value?.path ?? ''

function readRoute(vue: VueCapture): AppRoute {
  const raw = globalProperties(vue).$router?.currentRoute?.value ?? {}
  const params: Record<string, string> = {}
  for (const [name, value] of Object.entries(raw.params ?? {})) if (value !== undefined && value !== null && value !== '') params[name] = Array.isArray(value) ? value.join('/') : String(value)
  const query: Record<string, string | string[]> = {}
  for (const [name, value] of Object.entries(raw.query ?? {})) if (value !== undefined && value !== null) query[name] = Array.isArray(value) ? value.map(String) : String(value)
  return { path: raw.path ?? '', params, query, hash: raw.hash ?? '' }
}

export function readUser(vue: VueCapture): AppUser | null | undefined {
  const auth = vue.rootProvide<Auth>(AUTH_KEY)
  if (!auth?.isReady?.value) return undefined
  const raw = auth.user?.value
  if (!raw || typeof raw.id !== 'string') return null
  return { id: raw.id, username: String(raw.username ?? ''), avatarUrl: typeof raw.avatar_url === 'string' ? raw.avatar_url : null }
}

function isSameUser(a: AppUser | null | undefined, b: AppUser | null | undefined): boolean {
  return a === b || (!!a && !!b && a.id === b.id && a.username === b.username && a.avatarUrl === b.avatarUrl)
}

export function createReadyApi(services: Services, owner: Owner): ReadyApi {
  const start = createStartApi(services, owner)
  const add = (dispose: () => void) => owner.disposers.push(dispose)
  const label = `${owner.module}/${owner.strategy}`
  const rootClasses = new Set<string>()
  const report = (text: string) => services.report(`${owner.module}: ${text}`)
  const onSettingChange = (name: string, fn: () => void) => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ module?: string; option?: string } | null>).detail
      if (detail?.module !== owner.module || detail.option !== name) return
      try {
        fn()
      } catch (e) {
        report(`option ${name} not applied (${message(e)})`)
      }
    }
    services.win.addEventListener(OPTION_EVENT, onChange)
    const stop = () => services.win.removeEventListener(OPTION_EVENT, onChange)
    add(stop)
    return stop
  }
  const failedLoads = new Set<string>()
  const client = () => services.vue.rootProvide<AppClient>(CLIENT_KEY)
  const send = async (name: string, request: () => unknown): Promise<unknown> => {
    if (services.rateLimit.paused()) throw new RequestError(429, `${name} not sent, Modrinth asked to wait`)
    try {
      return await request()
    } catch (e) {
      const error = clientError(e)
      if (error instanceof RequestError && error.status === 429) services.rateLimit.pause()
      throw error
    }
  }
  return {
    ...start,
    rootProvide<T>(key: string): T | undefined {
      return services.vue.rootProvide<T>(withoutCredentials(key))
    },
    componentProvide<T>(key: string): T | undefined {
      return services.vue.componentProvide<T>(withoutCredentials(key))
    },
    componentProps: (fits) => services.vue.componentProps(fits),
    island(spec: IslandSpec): Island {
      const island = createIsland(services.win, services.watch, services.pageLoad, () => readPath(services.vue), report, spec)
      add(island.remove)
      return island
    },
    route: () => readRoute(services.vue),
    onRoute(fn: (route: AppRoute) => void): () => void {
      const router = globalProperties(services.vue).$router
      if (!router || typeof router.afterEach !== 'function') throw new Error('router not reachable')
      const stop = router.afterEach(() => {
        try {
          fn(readRoute(services.vue))
        } catch (e) {
          report(`route listener threw (${message(e)})`)
        }
      })
      return removable(owner, stop)
    },
    push(target: RouteTarget): void {
      const router = globalProperties(services.vue).$router
      if (!router || typeof router.push !== 'function') throw new Error('router not reachable')
      router.push(target).catch((e: unknown) => report(`navigation to ${target.path} failed (${message(e)})`))
    },
    openExternal(url: string): void {
      if (new URL(url).protocol !== 'https:') throw new Error('only https links are opened')
      const context = services.vue.rootProvide<{ openExternalUrl?: (url: string) => void }>('modrinth:pageContext')
      if (typeof context?.openExternalUrl !== 'function') throw new Error('openExternalUrl not reachable')
      context.openExternalUrl(url)
    },
    shortcut(shortcut: Shortcut): () => void {
      const stop = services.shortcuts(shortcut, (e) => report(`shortcut failed (${message(e)})`))
      add(stop)
      return stop
    },
    user: () => readUser(services.vue),
    onUser(fn: (user: AppUser | null | undefined) => void): () => void {
      let last = readUser(services.vue)
      const stop = services.watch.onAppChange(() => {
        const next = readUser(services.vue)
        if (isSameUser(next, last)) return
        last = next
        fn(next)
      })
      add(stop)
      return stop
    },
    async callClient<T>(module: string, method: string, ...args: unknown[]): Promise<T> {
      const name = `${module}.${method}`
      if (!owner.manifest.clientCalls?.includes(name)) throw new Error(`${name} is not listed in the manifest`)
      const target = client()?.labrinth?.[module]
      const fn = target?.[method]
      if (typeof fn !== 'function') throw new Error(`client has no ${name}`)
      return (await send(name, () => fn.apply(target, args))) as T
    },
    async requestClient(method: string, path: string): Promise<unknown> {
      const name = `${method} ${path}`
      if (!allowsRequest(owner.manifest.clientRequests ?? [], name)) throw new Error(`${name} is not listed in the manifest`)
      const target = client()
      if (typeof target?.request !== 'function') throw new Error('client has no request')
      return send(name, () => target.request?.(path, { api: 'labrinth', version: 2, method }))
    },
    async appCommand<T>(command: string, args: Record<string, unknown>): Promise<T> {
      const name = command === PURGE ? `${command}:${args.cacheTypes}` : command
      if (!owner.manifest.appCommands?.includes(name)) throw new Error(`${name} is not listed in the manifest`)
      const invoke = invokeOf<T>(services.win)
      if (typeof invoke !== 'function') throw new Error('commands of the app not reachable')
      return invoke(command, args)
    },
    beforeCommand(command, wait): void {
      if (SESSION_COMMAND.test(command)) throw new Error(`${command} can carry the session of the app and is not held by modules`)
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.holdIpc(command, wait, label))
    },
    gateCommand(command, gate): void {
      if (SESSION_COMMAND.test(command)) throw new Error(`${command} can carry the session of the app and is not held by modules`)
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.gateIpc(command, gate, label))
    },
    afterCommand(command, sent): void {
      if (SESSION_COMMAND.test(command)) throw new Error(`${command} can carry the session of the app and is not followed by modules`)
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.followIpc(command, sent, label))
    },
    jobs: services.jobs && {
      ...services.jobs,
      start(token, job) {
        if (!owner.manifest.programJobs?.includes(job.do)) throw new Error(`${job.do} is not listed in the manifest`)
        services.jobs?.start(token, job)
      },
    },
    async askEarly<T>(command: string, args: Record<string, unknown>, isRead = false): Promise<T | null> {
      if (!owner.manifest.earlyReads?.includes(command)) throw new Error(`${command} is not listed in the manifest`)
      const invoke = invokeOf<T>(services.win)
      return (invoke && (await services.filter?.askEarly(command, args, isRead, invoke))) ?? null
    },
    loadFailed(what: string, e: unknown): void {
      if (isOutage(e) || failedLoads.has(what)) return
      failedLoads.add(what)
      report(`${what} not loaded (${e instanceof TypeError ? 'the answer has an unexpected form' : message(e)})`)
    },
    unavailable: (reason: string | null) => services.unavailable(owner.module, reason),
    notNeeded: (reason: string | null) => services.unavailable(owner.module, reason, false),
    islands<P extends KeyedPlace>(spec: IslandsSpec<P>): Island {
      const islands = createIslands(services.win, services.watch, report, spec)
      add(islands.remove)
      return islands
    },
    tooltip(element: HTMLElement, text: string, onUnmount: (fn: () => void) => void, panelClass?: string): void {
      const directive = services.vue.app()?.directive?.('tooltip') as TooltipDirective | undefined
      if (!directive?.mounted || !directive.beforeUnmount) return
      directive.mounted(element, { value: panelClass ? { text, class: panelClass } : text, modifiers: { bottom: true } })
      onUnmount(() => directive.beforeUnmount?.(element))
    },
    publicApi: services.publicApi,
    onOption(option: string, fn: () => void): () => void {
      declaredOption(owner, option)
      return onSettingChange(option, fn)
    },
    onStored: onSettingChange,
    stored: <T>(key: string) => readStored<T>(services.store, owner.module, key),
    store(key: string, value: unknown): void {
      const name = optionKey(owner.module, key)
      if (value === null || value === undefined) services.store.remove(name)
      else services.store.set(name, JSON.stringify(value))
    },
    onDispose: (fn: () => void) => removable(owner, fn),
    t(id: string): string {
      return translate(services.vue, id) ?? id
    },
    router: {
      beforeEach(guard) {
        const router = globalProperties(services.vue).$router
        if (!router || typeof router.beforeEach !== 'function') throw new Error('router not reachable')
        let live = true
        const remove = router.beforeEach((to) => {
          if (!live) return undefined
          try {
            const target = guard({ path: to.path, fullPath: to.fullPath })
            if (target instanceof Promise) return target.catch(() => {})
            return typeof target === 'string' ? target : undefined
          } catch {
            return undefined
          }
        })
        const stop = () => {
          live = false
          remove()
        }
        add(stop)
        return stop
      },
      replace(path) {
        const router = globalProperties(services.vue).$router
        if (!router || typeof router.replace !== 'function') throw new Error('router not reachable')
        router.replace(path).catch((e: unknown) => report(`redirect to ${path} failed (${message(e)})`))
      },
    },
    queryListLength(key: readonly unknown[], field: string): number | null {
      const client = queryClient(services.vue)
      if (!client) throw new Error('query client not reachable')
      const length = client.getQueryData<Record<string, { length?: unknown } | undefined>>(key)?.[field]?.length
      return typeof length === 'number' ? length : null
    },
    queryFailed(key: readonly unknown[]): boolean {
      return queryClient(services.vue)?.getQueryState(key)?.status === 'error'
    },
    onQueryChange(key: readonly unknown[], fn: () => void): () => void {
      const client = queryClient(services.vue)
      if (!client) throw new Error('query client not reachable')
      const wanted = JSON.stringify(key)
      const unsubscribe = client.getQueryCache().subscribe((event) => {
        try {
          if (event.query && (event.query.queryHash ?? JSON.stringify(event.query.queryKey)) === wanted) fn()
        } catch (e) {
          services.report(`${label}: query listener threw (${message(e)})`)
        }
      })
      return removable(owner, unsubscribe)
    },
    contentQuery<T>(key: readonly unknown[]): T | undefined {
      if (!CONTENT_QUERIES.some((start) => start.every((part, i) => key[i] === part))) throw new Error('only instances, their content, worlds, Java and the memory can be read')
      return queryClient(services.vue)?.getQueryData<T>(key)
    },
    refreshQuery(key: readonly unknown[]): void {
      queryClient(services.vue)?.invalidateQueries?.({ queryKey: key }).catch((e: unknown) => report(`content not read again (${message(e)})`))
    },
    changeQueries(change): () => void {
      const client = queryClient(services.vue)
      const real = client?.defaultQueryOptions
      if (!client || typeof real !== 'function' || typeof client.setQueryData !== 'function') throw new Error('queries of the app not reachable')
      const changed = (query: AppQuery) => {
        try {
          return change(query, (key, value) => client.setQueryData?.(key, value))
        } catch (e) {
          report(`a request of the app was left as it is (${message(e)})`)
          return query
        }
      }
      let isOn = true
      const own: typeof real = (query) => real.call(client, !isOn || query._defaulted ? query : changed(query))
      client.defaultQueryOptions = own
      return removable(owner, () => {
        isOn = false
        if (client.defaultQueryOptions === own) client.defaultQueryOptions = real
      })
    },
    appSetting<K extends keyof AppSettings>(name: K): AppSettings[K] | undefined {
      return queryClient(services.vue)?.getQueryData<Partial<AppSettings>>(['app-settings'])?.[name]
    },
    async saveAppSetting(name: 'app_zoom', value: number): Promise<void> {
      const client = queryClient(services.vue)
      const invoke = (services.win as Window & { __TAURI_INTERNALS__?: { invoke?(command: string, args?: unknown): Promise<unknown> } }).__TAURI_INTERNALS__?.invoke
      if (!client?.getMutationCache || !invoke) throw new Error('settings of the app not reachable')
      const mutationKey = ['app-settings', 'update']
      const mutationFn = async () => {
        const settings = await invoke('plugin:settings|settings_get')
        if (typeof settings !== 'object' || settings === null || !(name in settings)) throw new Error(`the app has no setting ${name}`)
        if ((settings as Record<string, unknown>)[name] !== value) await invoke('plugin:settings|settings_set', { settings: { ...settings, [name]: value } })
      }
      const onSettled = async () => {
        if (client.isMutating?.({ mutationKey }) === 1) await client.invalidateQueries?.({ queryKey: ['app-settings'] })
      }
      await client.getMutationCache().build(client, { mutationKey, scope: { id: 'app-settings' }, networkMode: 'always', mutationFn, onSettled }).execute()
    },
    onDomChange(fn: () => void): () => void {
      return removable(owner, services.watch.onChange(fn))
    },
    remember(name: string, on: boolean): void {
      const key = optionKey(owner.module, name)
      if (on) services.store.set(key, '1')
      else services.store.remove(key)
    },
    after(ms: number, fn: () => void): () => void {
      const stop = removable(owner, () => services.win.clearTimeout(timer))
      const timer = services.win.setTimeout(() => {
        stop()
        fn()
      }, ms)
      return stop
    },
    markAttribute(find: () => Element[], name: string, value: string, pages?: RegExp): void {
      if (!name.startsWith('data-')) throw new Error(`${name} is not a data attribute`)
      add(markAttribute(services.watch, find, name, value, pages))
    },
    markHidden(find: () => Element[], tag: string, pages?: RegExp): void {
      add(markHidden(services.watch, services.styles, find, tag, pages))
    },
    setRootClass(name: string, on: boolean): void {
      const root = services.win.document.documentElement
      root.classList.toggle(name, on)
      if (!on || rootClasses.has(name)) return
      rootClasses.add(name)
      add(() => root.classList.remove(name))
    },
    report,
  }
}
