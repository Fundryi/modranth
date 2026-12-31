export interface KeptFile {
  path: string
  mine: Uint8Array
  isYours: boolean
  waits: boolean
  alsoInPack: boolean
  place?: 'writing' | 'back'
  was?: Array<Uint8Array | null>
  isOlder?: boolean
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
  writing: 'back' | 'undo' | null
}

export interface Running {
  job: string
  from: string | null
  to: string | null
  isPartial: boolean
  isRaced: boolean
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

async function use<T>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const storage = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = storage.transaction(FILES, mode, { durability: 'strict' })
      const request = work(transaction.objectStore(FILES))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('storage refused'))
    })
  } finally {
    storage.close()
  }
}

export const readKept = async (key: string): Promise<KeptFile[]> => ((await use('readonly', (files) => files.get(key))) as KeptFile[] | undefined) ?? []

export const writeKept = (key: string, kept: KeptFile[]): Promise<unknown> => use('readwrite', (files) => files.put(kept, key))

export const readPrints = async (key: string): Promise<Array<[string, number]> | null> => ((await use('readonly', (files) => files.get(key))) as Array<[string, number]> | undefined) ?? null

export const writePrints = (key: string, prints: Array<[string, number]>): Promise<unknown> => use('readwrite', (files) => files.put(prints, key))

export const dropKept = (key: string): Promise<unknown> => use('readwrite', (files) => files.delete(key))

export const keptKeys = async (): Promise<string[]> => (await use('readonly', (files) => files.getAllKeys())).map(String)
