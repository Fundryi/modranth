export interface KeptFile {
  path: string
  mine: Uint8Array
  isYours: boolean
  waits: boolean
  alsoInPack: boolean
  turn: number
  isShared?: boolean
  place?: 'writing' | 'back' | 'done'
  was?: Array<Uint8Array | null>
}

export interface Entry {
  state: 'ready' | 'back' | 'leaving'
  at: number
  how: 'update' | 'repair' | 'several'
  version: string | null
  yours: number
  maybe: number
  waits: boolean
  isPartial: boolean
  back: number
  failed: string[]
  unsure: string[]
}

export interface Attempt {
  job: string | null
  at: number
  from: string | null
  to: string | null
  isPartial: boolean
  isMixed: boolean
}

export interface Shelf {
  keys(): Promise<string[]>
  get<T>(key: string): Promise<T | undefined>
  put(changes: Record<string, unknown>): Promise<void>
}

const NAME = 'modranth-settings'
const FILES = 'files'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => void request.result.createObjectStore(FILES)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('storage not opened'))
    request.onblocked = () => reject(new Error('storage is blocked'))
  })
}

async function use<T>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => () => T): Promise<T> {
  const storage = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = storage.transaction(FILES, mode, { durability: 'strict' })
      const answer = work(transaction.objectStore(FILES))
      transaction.oncomplete = () => resolve(answer())
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('storage refused'))
    })
  } finally {
    storage.close()
  }
}

export function isEqual(a: unknown, b: unknown): boolean {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b
  if (a instanceof Uint8Array && b instanceof Uint8Array) return a.length === b.length && a.every((byte, i) => byte === b[i])
  const [one, other] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = Object.keys(one)
  return keys.length === Object.keys(other).length && keys.every((key) => isEqual(one[key], other[key]))
}

export function openShelf(): Shelf {
  let last: Promise<unknown> = Promise.resolve()
  const write = (changes: Record<string, unknown>) =>
    use('readwrite', (files) => {
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) files.delete(key)
        else {
          files.put(value, key)
          const stored = files.get(key)
          stored.onsuccess = () => {
            if (!isEqual(stored.result, value)) files.transaction.abort()
          }
        }
      }
      return () => {}
    })
  return {
    keys: () =>
      use('readonly', (files) => {
        const found = files.getAllKeys()
        return () => found.result.map(String)
      }),
    get: <T>(key: string) =>
      use('readonly', (files) => {
        const found = files.get(key)
        return () => found.result as T | undefined
      }),
    put(changes) {
      const mine = last.then(() => write(changes))
      last = mine.catch(() => {})
      return mine
    },
  }
}
