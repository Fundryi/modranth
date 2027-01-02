import { message } from './message.ts'
import type { DomWatch } from './observer.ts'

const I18N_KEY = '__VUE_I18N_SYMBOL__'

interface VueApp {
  _context: { provides: Record<string | symbol, unknown> }
  mount: (...args: unknown[]) => unknown
  config?: { globalProperties?: Record<string, unknown> }
  directive?(name: string): unknown
}

interface VueComponent {
  subTree?: VueNode
  provides?: Record<symbol, unknown>
  props?: Record<string, unknown>
}

interface VueNode {
  component?: VueComponent | null
  suspense?: { activeBranch?: VueNode | null } | null
  children?: unknown
}

function findInComponents(node: unknown, pick: (component: VueComponent) => unknown): unknown {
  if (typeof node !== 'object' || node === null) return undefined
  const { component, suspense, children } = node as VueNode
  if (component) return pick(component) ?? findInComponents(component.subTree, pick)
  if (suspense) return findInComponents(suspense.activeBranch, pick)
  if (!Array.isArray(children)) return undefined
  for (const child of children) {
    const found = findInComponents(child, pick)
    if (found) return found
  }
  return undefined
}

interface RootInstance {
  provides?: Record<string | symbol, unknown>
}

interface Registration {
  symbol: symbol
  fn: (value: Record<string, unknown>) => void
  fired: boolean
}

export interface VueCapture {
  onProvide(key: string, fn: (value: Record<string, unknown>) => void): void
  onMounted(fn: () => void): void
  app(): VueApp | null
  rootProvide<T>(key: string): T | undefined
  componentProvide<T>(key: string): T | undefined
  componentProps<T>(fits: (props: Record<string, unknown>) => boolean): T | undefined
  provided(key: string): Record<string, unknown> | undefined
  letGo(): void
}

export function installVueCapture(win: Window, watch: DomWatch, step: (name: string, done: boolean, reason?: string) => void, errors: string[], record: { mountedAt: number | null; mountedVia: string | null }, captureBeforeMount: boolean): VueCapture {
  const registrations: Registration[] = []
  const mountedListeners: Array<() => void> = []
  const firedValues = new Map<symbol, Record<string, unknown>>()
  let captured: VueApp | null = null
  let mounted = false
  let isI18nArmed = false
  let stopLooking = () => {}
  let unwrapMount = () => {}

  const fail = (where: string, e: unknown) => errors.push(where + ': ' + message(e))

  const container = () => win.document.querySelector('#app') as (Element & { __vue_app__?: VueApp; _vnode?: { component?: RootInstance } }) | null
  const appObject = (): VueApp | null => captured ?? container()?.__vue_app__ ?? null
  const rootInstance = (): RootInstance | null => {
    const vnode = container()?._vnode
    return vnode && vnode.component ? vnode.component : null
  }

  const fire = (registration: Registration, value: unknown, via: string) => {
    if (registration.fired) return
    registration.fired = true
    if (value && typeof value === 'object') firedValues.set(registration.symbol, value as Record<string, unknown>)
    step('provide:' + registration.symbol.description, true, via)
    try {
      registration.fn(value as Record<string, unknown>)
    } catch (e) {
      fail('onProvide ' + String(registration.symbol.description), e)
    }
  }

  const armSetter = (provides: Record<string | symbol, unknown>, symbol: symbol) => {
    if (Object.prototype.hasOwnProperty.call(provides, symbol)) return
    try {
      Object.defineProperty(provides, symbol, {
        configurable: true,
        enumerable: false,
        get() {
          return undefined
        },
        set(this: Record<string | symbol, unknown>, value: unknown) {
          delete provides[symbol]
          Object.defineProperty(this, symbol, { value, writable: true, enumerable: true, configurable: true })
          for (const registration of registrations) {
            if (registration.symbol === symbol) fire(registration, value, 'provide setter')
          }
        },
      })
      step('provideSetter:' + symbol.description, true)
    } catch (e) {
      step('provideSetter:' + symbol.description, false, String(e))
    }
  }

  const afterMount = (via: string) => {
    if (mounted) return
    mounted = true
    letGo()
    record.mountedAt = win.performance.now()
    record.mountedVia = via
    const root = rootInstance()
    for (const registration of registrations) {
      if (registration.fired) continue
      const value = root && root.provides ? root.provides[registration.symbol] : undefined
      if (value) fire(registration, value, 'post-mount')
      else step('postMount:' + registration.symbol.description, false, root ? 'not in root provides' : 'root component not reachable')
    }
    for (const fn of mountedListeners) {
      try {
        fn()
      } catch (e) {
        fail('mounted', e)
      }
    }
  }

  const onApp = (app: unknown) => {
    const missing: string[] = []
    const candidate = app as Partial<VueApp> | null
    if (!candidate || typeof candidate !== 'object') missing.push('app')
    else {
      if (!candidate._context || !candidate._context.provides) missing.push('_context.provides')
      if (typeof candidate.mount !== 'function') missing.push('mount')
    }
    if (missing.length) {
      step('appCapture', false, 'missing ' + missing.join(','))
      return
    }
    const vueApp = candidate as VueApp
    captured = vueApp
    step('appCapture', true)
    const provides = vueApp._context.provides
    for (const registration of registrations) armSetter(provides, registration.symbol)
    const realMount = vueApp.mount
    const wrapped = vueApp.mount = function (this: unknown) {
      const result = realMount.apply(this, arguments as unknown as unknown[])
      try {
        afterMount('app.mount')
      } catch (e) {
        fail('afterMount', e)
      }
      return result
    }
    unwrapMount = () => {
      if (vueApp.mount === wrapped) vueApp.mount = realMount
    }
    step('mountWrap', true)
  }

  const isArmed = (holder: object, key: PropertyKey) => !!Object.getOwnPropertyDescriptor(holder, key)?.set
  const letGo = () => {
    stopLooking()
    unwrapMount()
    if (isI18nArmed && isArmed(Object.prototype, I18N_KEY)) delete (Object.prototype as Record<string, unknown>)[I18N_KEY]
    const provides = captured?._context.provides
    if (provides) for (const { symbol } of registrations) if (isArmed(provides, symbol)) delete provides[symbol]
  }

  const armI18nSetter = () => {
    Object.defineProperty(Object.prototype, I18N_KEY, {
      configurable: true,
      enumerable: false,
      get() {
        return undefined
      },
      set(this: object, value: unknown) {
        delete (Object.prototype as Record<string, unknown>)[I18N_KEY]
        Object.defineProperty(this, I18N_KEY, { value, writable: true, enumerable: true, configurable: true })
        try {
          onApp(this)
        } catch (e) {
          fail('onApp', e)
        }
      },
    })
  }
  if (captureBeforeMount) {
    try {
      armI18nSetter()
      isI18nArmed = true
      step('i18nSetter', true, 'armed')
    } catch (e) {
      step('i18nSetter', false, String(e))
    }
  } else {
    step('i18nSetter', false, 'not needed')
  }

  stopLooking = watch.onAppChange(() => {
    if (!mounted && container()?.__vue_app__) afterMount('observer')
  })

  return {
    onProvide(key, fn) {
      const registration: Registration = { symbol: Symbol.for(key), fn, fired: false }
      registrations.push(registration)
      if (captured && !mounted) armSetter(captured._context.provides, registration.symbol)
      if (mounted) {
        const root = rootInstance()
        const value = root && root.provides ? root.provides[registration.symbol] : undefined
        if (value) fire(registration, value, 'post-mount')
      }
    },
    onMounted(fn) {
      if (mounted) fn()
      else mountedListeners.push(fn)
    },
    app: appObject,
    rootProvide<T>(key: string): T | undefined {
      const root = rootInstance()
      const value = root && root.provides ? root.provides[Symbol.for(key)] : undefined
      return value as T | undefined
    },
    componentProvide<T>(key: string): T | undefined {
      const symbol = Symbol.for(key)
      return findInComponents(container()?._vnode, ({ provides }) => (provides && Object.prototype.hasOwnProperty.call(provides, symbol) ? provides[symbol] : undefined)) as T | undefined
    },
    componentProps<T>(fits: (props: Record<string, unknown>) => boolean): T | undefined {
      return findInComponents(container()?._vnode, ({ props }) => (props && fits(props) ? props : undefined)) as T | undefined
    },
    provided(key) {
      const symbol = Symbol.for(key)
      const root = rootInstance()
      const value = root && root.provides ? root.provides[symbol] : undefined
      if (value && typeof value === 'object') return value as Record<string, unknown>
      return firedValues.get(symbol)
    },
    letGo,
  }
}
