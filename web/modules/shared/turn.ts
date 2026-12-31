export function perTurn<K, T>(read: (key: K) => T): (key: K) => T {
  const known = new Map<K, T>()
  return (key) => {
    if (!known.has(key)) {
      if (!known.size) queueMicrotask(() => known.clear())
      known.set(key, read(key))
    }
    return known.get(key) as T
  }
}
