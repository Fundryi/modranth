export function createQueue<K>(): <T>(key: K, work: () => Promise<T>) => Promise<T> {
  const last = new Map<K, Promise<unknown>>()
  return (key, work) => {
    const mine = (last.get(key) ?? Promise.resolve()).then(work)
    const done = mine.catch(() => {}).then(() => {
      if (last.get(key) === done) last.delete(key)
    })
    last.set(key, done)
    return mine
  }
}
