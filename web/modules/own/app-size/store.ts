export interface Store {
  appZoom: number
  getFeatureFlag(name: string): boolean
}

const isStore = (value: unknown): value is Store => typeof (value as Store | null)?.getFeatureFlag === 'function' && typeof (value as Store).appZoom === 'number'

export function storeBehind(flag: unknown): Store | null {
  const read = (flag as { fn?: unknown } | null | undefined)?.fn
  if (typeof read !== 'function') return null
  const reflect = Reflect as { get: typeof Reflect.get }
  const real = reflect.get
  let store: Store | null = null
  reflect.get = (target: object, key: PropertyKey, receiver?: unknown) => {
    if (key === 'getFeatureFlag' && isStore(target)) store = receiver as Store
    return real(target, key, receiver)
  }
  try {
    read()
  } finally {
    reflect.get = real
  }
  return store
}
