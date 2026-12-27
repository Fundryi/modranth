import type { App } from './app.ts'
import { fileOf, readItems, type AppInstance, type Listed } from './instances.ts'
import { changeValue, stateOfValue, valuesOf } from './kept.ts'

export const FROZEN = 'frozen:'

export const readFrozen = (items: Listed[], file: string): boolean | null => items.find((item) => fileOf(item.file_path) === fileOf(file))?.locked ?? null

export function isFrozenByUs(app: App, id: string, item: Listed): boolean {
  const value = valuesOf(app, id)[FROZEN + fileOf(item.file_path)]
  return !!item.locked && !!value && value.was === false && stateOfValue(FROZEN + fileOf(item.file_path), value, true) === 'ours'
}

export async function changeFrozen(app: App, instance: AppInstance, file: string, locked: boolean): Promise<void> {
  const items = await readItems(app, instance)
  const projectPath = items.find((item) => fileOf(item.file_path) === fileOf(file))?.file_path ?? file
  const look = async () => readFrozen(await readItems(app, instance), file)
  await changeValue<boolean | null>(app, instance, FROZEN + fileOf(file), readFrozen(items, file), locked, () => app.call('freeze', { instanceId: instance.id, projectPath, locked }), look)
}
