const kept = new Set<Map<unknown, unknown>>()
let changes: MutationObserver | undefined
let isWatching = false

const drop = () => {
  for (const known of kept) known.clear()
  kept.clear()
}
const stop = () => {
  isWatching = false
  changes?.disconnect()
  drop()
}

export function perTurn<K, T>(read: (key: K) => T): (key: K) => T {
  const known = new Map<K, T>()
  return (key) => {
    changes ??= new MutationObserver(drop)
    if (changes.takeRecords().length) drop()
    if (!known.has(key)) {
      if (!isWatching) {
        isWatching = true
        changes.observe(document, { childList: true, subtree: true, characterData: true })
        queueMicrotask(stop)
      }
      known.set(key, read(key))
      kept.add(known)
    }
    return known.get(key) as T
  }
}
