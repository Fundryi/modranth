import { optionKey, readStored, type Store } from '../loader/src/settings.ts'

export { readStored } from '../loader/src/settings.ts'

interface Unfinished<T> {
  read(store: Store): T[]
  save(store: Store, all: T[]): boolean
}

export const MODULE = 'ai'

const waiting: Array<(store: Store) => boolean> = []

export function keep(store: Store, module: string, key: string, value: unknown): boolean {
  const name = optionKey(module, key)
  if (value === null) store.remove(name)
  else store.set(name, JSON.stringify(value))
  return store.get(name) === (value === null ? null : JSON.stringify(value))
}

export function unfinished<T>(key: string, isOpen: (one: T) => boolean = () => true): Unfinished<T> {
  const read = (store: Store): T[] => {
    const all = readStored<T | T[]>(store, MODULE, key)
    return Array.isArray(all) ? all : all ? [all] : []
  }
  waiting.push((store) => read(store).some(isOpen))
  return { read, save: (store, all) => keep(store, MODULE, key, all.length ? all : null) }
}

export const isAnyUnfinished = (store: Store): boolean => waiting.some((isWaiting) => isWaiting(store))
