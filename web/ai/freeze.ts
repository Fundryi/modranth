import type { Args } from './api.ts'
import type { App } from './app.ts'
import { fileOf, readItems, type AppInstance, type Listed } from './instances.ts'
import { changeValue, stateOfValue, valuesOf } from './kept.ts'

export const FROZEN = 'frozen:'

interface Lock {
  locked: boolean
  hash: string | null
}

type Seen = Lock | boolean | null

export const isLockedIn = (seen: unknown): boolean => (typeof seen === 'boolean' ? seen : !!(seen as Lock | null)?.locked)

export function readFrozen(app: App, id: string, items: Listed[], file: string): Seen {
  const item = items.find((one) => fileOf(one.file_path) === fileOf(file))
  if (!item) return null
  const isFromBefore = typeof valuesOf(app, id)[FROZEN + fileOf(file)]?.was === 'boolean'
  return isFromBefore ? !!item.locked : { locked: !!item.locked, hash: item.hash ?? null }
}

export function isFrozenByUs(app: App, id: string, item: Listed): boolean {
  const key = FROZEN + fileOf(item.file_path)
  const value = valuesOf(app, id)[key]
  return !!item.locked && !!value && !isLockedIn(value.was) && stateOfValue(key, value, readFrozen(app, id, [item], key.slice(FROZEN.length))) === 'ours'
}

export async function changeFrozen(app: App, instance: AppInstance, file: string, locked: boolean, args: Args): Promise<void> {
  const { id } = instance
  const look = async () => {
    const items = await readItems(app, instance)
    return { seen: readFrozen(app, id, items, file), path: items.find((item) => fileOf(item.file_path) === fileOf(file))?.file_path ?? file }
  }
  const { seen, path } = await look()
  const next = seen && typeof seen === 'object' ? { ...seen, locked } : locked
  await changeValue<Seen>(app, instance, FROZEN + fileOf(file), seen, next, (note) => app.change('freeze', { instanceId: id, projectPath: path, locked }, args, note), async () => (await look()).seen)
}
