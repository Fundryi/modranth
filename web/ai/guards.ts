import { addingNow } from '../modules/shared/add.ts'
import { Refusal } from './api.ts'
import type { App } from './app.ts'
import { nameOf, runningIds, type AppInstance, type Listed } from './instances.ts'

export type Do = 'on' | 'off' | 'add' | 'update' | 'remove'

const SHARED_SOURCES = ['shared_instance', 'modrinth_modpack', 'imported_modpack']
const LOCKED_PACKS = ['modrinth_modpack', 'server_project_modpack']

export async function ensureClosed(app: App, { id, name }: AppInstance): Promise<void> {
  if ((await runningIds(app)).has(id)) throw new Refusal('RUNNING', `The game in "${name}" is running. Close it first.`)
}

export async function ensureFree(app: App, instance: AppInstance): Promise<void> {
  const { id, name } = instance
  if (instance.content_locked || instance.quarantined) throw new Refusal('REFUSED', `The Modrinth App has locked the mods of "${name}".`)
  if (instance.install_stage !== 'installed' || addingNow(id)) throw new Refusal('NOT_READY', `"${name}" is being installed or changed right now. Try again when that is done.`)
  await ensureClosed(app, instance)
}

export function lockedWhy(instance: AppInstance, item: Listed, act: Do): string | null {
  if (instance.shared_instance?.role === 'member' && SHARED_SOURCES.includes(item.source_kind ?? '')) return 'It belongs to an instance that somebody shares with the user, so it cannot be changed here.'
  if (item.synced_pack) return 'It is shared with other instances. Only the user can change it, in the app.'
  if (act === 'on' || act === 'off') return null
  if (item.fromPack && LOCKED_PACKS.includes(instance.link?.type ?? '')) return 'It belongs to the modpack, which decides its version. It can be turned off instead.'
  if (act === 'update' && item.locked) return 'The user has frozen its version in the app.'
  if (!item.project || !item.version) return act === 'remove' ? 'It is not from Modrinth, so nobody could bring it back. Turn it off instead.' : 'It is not from Modrinth, so there is no other version to get.'
  return null
}

export const toggle = (app: App, instance: AppInstance, item: Listed, on: boolean) => app.call('toggle', { instanceId: instance.id, projectPath: item.file_path, desiredEnabled: on })

export function showInApp(app: App, { id }: AppInstance): void {
  for (const key of [['instances', 'content', id], ['linkedModpackContent', id]]) app.api().refreshQuery(key)
}

export const listNames = (items: Listed[]): string => items.map(nameOf).join(', ')
