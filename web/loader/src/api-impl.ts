import type { DataMark, Facts, IpcAnswer, IpcCall, ReadyApi, StartApi, Step } from './api.ts'
import type { FetchFilter } from './fetch-filter.ts'
import { markAttribute, markData, markHidden } from './hidden.ts'
import type { MediaShim } from './media.ts'
import type { DomWatch } from './observer.ts'
import { pinComputed } from './pin.ts'
import { optionKey, type Store } from './settings.ts'
import type { StyleService } from './styles.ts'
import type { VueCapture } from './vue-capture.ts'

export interface Owner {
  module: string
  strategy: string
  disposers: Array<() => void>
}

export interface Services {
  win: Window
  facts: Facts
  options: Record<string, boolean>
  store: Store
  filter: FetchFilter | null
  media: MediaShim | null
  watch: DomWatch
  styles: StyleService
  vue: VueCapture
  steps: Record<string, Step>
  errors: string[]
  report(line: string): void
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

function wrapGlobal(win: Window, name: string, wrap: (real: unknown) => unknown, onError: (e: unknown) => void): () => void {
  const target = win as unknown as Record<string, unknown>
  const descriptor = Object.getOwnPropertyDescriptor(target, name)
  if (descriptor && !descriptor.configurable) throw new Error(`window.${name} is not configurable`)
  let real: unknown = descriptor && 'value' in descriptor ? descriptor.value : descriptor?.get ? descriptor.get.call(win) : undefined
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
    Object.defineProperty(target, name, { value: real, writable: true, configurable: true, enumerable: true })
  }
}

export function createStartApi(services: Services, owner: Owner): StartApi {
  const add = (dispose: () => void) => owner.disposers.push(dispose)
  const label = `${owner.module}/${owner.strategy}`
  return {
    facts: services.facts,
    option(id: string): boolean {
      return services.options[`${owner.module}:${id}`] ?? false
    },
    remembered(name: string): boolean {
      return services.store.get(optionKey(owner.module, name)) === '1'
    },
    answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer): void {
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.answerIpc(command, answer, label))
    },
    answerHttp(url: string, body: unknown): void {
      if (!services.filter) throw new Error('fetch filter not installed')
      add(services.filter.answerHttp(url, body, label))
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
      services.vue.onProvide(key, (value) => {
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
      add(wrapGlobal(services.win, name, wrap, (e) => services.report(`${owner.module}: wrapping window.${name} failed (${e instanceof Error ? e.message : String(e)})`)))
    },
    markData(name: string, compute: () => DataMark | null): void {
      add(markData(services.win, services.watch, name, compute, services.errors))
    },
    addStyle(css: string): void {
      add(services.styles.add(css))
    },
  }
}

interface GlobalProperties {
  $t?: (id: string) => unknown
  $router?: {
    replace(path: string): Promise<unknown>
    beforeEach(guard: (to: { path: string; name?: string | symbol }) => unknown): () => void
    getRoutes(): Array<{ path: string; name?: unknown }>
    currentRoute?: { value?: { path?: string } }
  }
  $i18n?: {
    getLocaleMessage?: (locale: string) => unknown
    global?: { getLocaleMessage?: (locale: string) => unknown }
  }
}

interface QueryClient {
  getQueryData<T>(key: readonly unknown[]): T | undefined
  getQueryState(key: readonly unknown[]): { status?: string } | undefined
  getQueryCache(): { subscribe(fn: (event: { query?: { queryKey?: unknown } }) => void): () => void }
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

export function createReadyApi(services: Services, owner: Owner): ReadyApi {
  const start = createStartApi(services, owner)
  const add = (dispose: () => void) => owner.disposers.push(dispose)
  const label = `${owner.module}/${owner.strategy}`
  const rootClasses = new Set<string>()
  return {
    ...start,
    rootProvide<T>(key: string): T | undefined {
      return services.vue.rootProvide<T>(key)
    },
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
            const target = guard({ path: to.path, name: to.name })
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
        router.replace(path).catch((e: unknown) => services.report(`${owner.module}: redirect to ${path} failed (${e instanceof Error ? e.message : String(e)})`))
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
          if (event.query && JSON.stringify(event.query.queryKey) === wanted) fn()
        } catch (e) {
          services.report(`${label}: query listener threw (${e instanceof Error ? e.message : String(e)})`)
        }
      })
      add(unsubscribe)
      return unsubscribe
    },
    onDomChange(fn: () => void): () => void {
      const stop = services.watch.onChange(fn)
      add(stop)
      return stop
    },
    currentPath(): string {
      return globalProperties(services.vue).$router?.currentRoute?.value?.path ?? ''
    },
    remember(name: string, on: boolean): void {
      const key = optionKey(owner.module, name)
      if (on) services.store.set(key, '1')
      else services.store.remove(key)
    },
    after(ms: number, fn: () => void): () => void {
      const timer = services.win.setTimeout(fn, ms)
      const stop = () => services.win.clearTimeout(timer)
      add(stop)
      return stop
    },
    markAttribute(find: () => Element[], name: string, value: string): void {
      if (!name.startsWith('data-')) throw new Error(`${name} is not a data attribute`)
      add(markAttribute(services.watch, find, name, value))
    },
    markHidden(find: () => Element[], tag: string): void {
      add(markHidden(services.watch, services.styles, find, tag))
    },
    setRootClass(name: string, on: boolean): void {
      const root = services.win.document.documentElement
      root.classList.toggle(name, on)
      if (!on || rootClasses.has(name)) return
      rootClasses.add(name)
      add(() => root.classList.remove(name))
    },
    report(message: string): void {
      services.report(`${owner.module}: ${message}`)
    },
  }
}
