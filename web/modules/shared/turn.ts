export function perTurn<K, T, More extends unknown[] = []>(read: (key: K, ...more: More) => T): (key: K, ...more: More) => T {
  const known = new Map<K, T>()
  return (key, ...more) => {
    if (!known.has(key)) {
      if (!known.size) queueMicrotask(() => known.clear())
      known.set(key, read(key, ...more))
    }
    return known.get(key) as T
  }
}
