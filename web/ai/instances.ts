import type { Item } from '../modules/shared/content.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { withPacks } from './datapacks.ts'
import { installingIds } from './jobs.ts'
import { describeLaunch, LAUNCH_SETTINGS } from './launch.ts'
import { noteOf } from './notes.ts'
import { hiddenAlready, showArgs } from './private.ts'

interface Link {
  type: string
  version_id?: string | null
  content_version_id?: string | null
  version_number?: string | null
  project_id?: string | null
  content_project_id?: string | null
  modpack_project_id?: string | null
  name?: string | null
}

export type Shared = 'game_options' | 'command_history' | 'multiplayer_servers' | 'creative_hotbars' | 'screenshots' | 'resource_packs'

export interface Sandbox {
  mode?: string | null
  allow_network?: boolean | null
  allow_downloads?: boolean | null
  allow_documents?: boolean | null
  extra_paths?: string[] | null
}

export interface AppInstance {
  id: string
  name: string
  install_stage: string
  game_version: string
  loader: string
  loader_version?: string | null
  last_played?: string | null
  link?: Link | null
  shared_instance?: { role?: string } | null
  quarantined?: boolean
  launch_blocked?: boolean
  content_locked?: boolean
  memory?: { maximum: number } | null
  java_path?: string | null
  extra_launch_args?: string[] | null
  custom_env_vars?: Array<[string, string]> | null
  hooks?: Partial<Record<'pre_launch' | 'wrapper' | 'post_exit', string | null>> | null
  sandbox?: Sandbox | null
  synced_options?: Partial<Record<Shared | 'data_packs', boolean>> | null
  force_fullscreen?: boolean | null
  game_resolution?: [number, number] | null
  update_channel?: string
  group_ids?: string[]
  visible_tabs?: Record<string, boolean>
  icon_path?: string | null
  icon_config?: object | null
}

export interface Listed extends Item {
  file_path: string
  fromPack: boolean
  source_kind?: string | null
  embedded_metadata?: { name?: string | null; version?: string | null } | null
  environment?: string | null
  hash?: string | null
}

export interface PackInfo {
  project: { id: string; title: string }
  version: { id: string; version_number: string } | null
  update_version: { id: string; version_number: string } | null
}

export interface Process {
  uuid: string
  instance_id: string
  start_time: string
}

export const processes = (app: App) => app.call<Process[]>('processes')

export const fileOf = (path: string): string => path.replace(/\.disabled$/i, '')
export const nameOf = (item: Listed): string => item.project?.title ?? item.embedded_metadata?.name ?? fileOf(item.file_name).replace(/\.(jar|zip)$/i, '')
export const versionOf = (item: Listed): string | null => item.version?.version_number ?? item.embedded_metadata?.version ?? null

export const canStart = (instance: AppInstance) => instance.install_stage === 'installed' && !instance.launch_blocked && !instance.quarantined

export async function readInstance(app: App, args: Args): Promise<AppInstance> {
  const id = textOf(args, 'id')
  const instance = await app.call<AppInstance | null>('instance', { instanceId: id })
  if (!instance) throw new Refusal('NOT_FOUND', `There is no instance with the id "${id}".`)
  return instance
}

export async function readItems(app: App, instance: AppInstance): Promise<Listed[]> {
  const read = async (command: 'content' | 'packContent') =>
    (await app.call<Listed[] | null>(command, { instanceId: instance.id }) ?? []).map((item) => ({ ...item, fromPack: command === 'packContent' }))
  const [pack, own] = await Promise.all([instance.link ? read('packContent') : [], read('content')])
  return [...new Map([...own, ...pack].map((item) => [fileOf(item.file_path), item])).values()]
}

export const LOCKED_PACKS = ['modrinth_modpack', 'server_project_modpack']
export const isLocked = ({ link }: AppInstance) => LOCKED_PACKS.includes(link?.type ?? '')
export const canUpdatePack = (instance: AppInstance) => isLocked(instance) && instance.shared_instance?.role !== 'member'
export const packVersion = ({ link }: AppInstance): string | null => link?.content_version_id ?? link?.version_id ?? null
export const readPack = (app: App, { id }: AppInstance) => app.call<PackInfo | null>('packInfo', { instanceId: id, cacheBehaviour: 'must_revalidate' })

const CLIENT = ['client_only', 'client_only_server_optional', 'singleplayer_only']
const SERVER = ['server_only', 'server_only_client_optional', 'dedicated_server_only']
const BOTH = ['client_and_server', 'client_or_server', 'client_or_server_prefers_both']
const sideOf = ({ environment: where }: Listed) => (!where ? null : CLIENT.includes(where) ? 'client' : SERVER.includes(where) ? 'server' : BOTH.includes(where) ? 'both' : null)

const packOf = (link: Link | null | undefined) => (link?.type === 'server_project' ? null : (link?.content_project_id ?? link?.modpack_project_id ?? link?.project_id ?? null))

async function packNames(app: App, all: AppInstance[]): Promise<Map<string, string>> {
  const ids = all.flatMap(({ link }) => packOf(link) ?? [])
  if (!ids.length) return new Map()
  const projects = await app.api().publicApi.getMany<{ id: string; title: string }>('/v2/projects', ids).catch(() => [])
  return new Map(projects.map(({ id, title }) => [id, title]))
}

function describe(instance: AppInstance, running: Set<string>, packs: Map<string, string>, installing: Set<string>) {
  const { link } = instance
  return {
    id: instance.id,
    name: instance.name,
    minecraft: instance.game_version,
    loader: instance.loader,
    loaderVersion: instance.loader_version ?? null,
    ready: canStart(instance),
    running: running.has(instance.id),
    ...(installing.has(instance.id) && { installing: true }),
    lastPlayed: instance.last_played ?? null,
    ...(canUpdatePack(instance) && { packUpdates: true }),
    modpack: packs.get(packOf(link) ?? '') ?? link?.name ?? (packOf(link) || link?.type === 'imported_modpack' ? instance.name : null),
  }
}

export const runningIds = async (app: App) => new Set((await processes(app)).map((process) => process.instance_id))

export const describeMod = (item: Listed) => ({
  file: item.file_path,
  name: nameOf(item),
  project: item.project?.id ?? null,
  slug: item.project?.slug ?? null,
  version: versionOf(item),
  versionId: item.version?.id ?? null,
  type: item.project_type,
  enabled: item.enabled,
  author: item.owner?.name ?? null,
  update: (item.has_update && item.update_version_id) || null,
  frozen: !!item.locked,
  side: sideOf(item),
  ...(item.fromPack && { fromPack: true }),
})

export async function inspect(app: App, args: Args) {
  const instance = await readInstance(app, args)
  const { link } = instance
  const { java_path: javaPath, extra_launch_args: javaArgs } = instance
  const [items, running, packs, java, memory, installing, kilobytes, pack, shownArgs, launch] = await Promise.all([
    readItems(app, instance),
    runningIds(app),
    packNames(app, [instance]),
    app.call<{ version?: string } | null>('java', { instanceId: instance.id }).catch(() => null),
    instance.memory ?? app.call<{ memory?: { maximum: number } }>('settings').then((settings) => settings.memory),
    installingIds(app).catch(() => new Set<string>()),
    app.call<number>('computerMemory').catch(() => null),
    isLocked(instance) ? readPack(app, instance).catch(() => null) : null,
    javaArgs ? showArgs(app, instance.id, javaArgs) : null,
    describeLaunch(app, instance),
  ])
  const imported = link?.type === 'imported_modpack' ? { name: link.name ?? instance.name, version: link.version_number ?? null, update: null, updateId: null } : null
  return {
    instance: { ...describe(instance, running, packs, installing), memory: memory?.maximum ?? null, memoryOfComputer: kilobytes && Math.floor(kilobytes / 1024), java: java?.version ?? null, javaPath: javaPath || null, javaArgs: shownArgs && shownArgs.join(' '), ...launch, pack: pack ? { name: pack.project.title, version: pack.version?.version_number ?? null, update: pack.update_version?.version_number ?? null, updateId: pack.update_version?.id ?? null } : imported },
    mods: await withPacks(app, instance, items, items.map((item) => {
      const note = noteOf(app, instance.id, item)
      return { ...describeMod(item), ...(note && { note }) }
    })),
  }
}

export const instanceHands = (app: App): Record<string, Hand> => ({
  async instances() {
    const [all, running, installing] = await Promise.all([app.call<AppInstance[]>('instances'), runningIds(app), installingIds(app).catch(() => new Set<string>())])
    const packs = await packNames(app, all)
    return { instances: all.map((instance) => describe(instance, running, packs, installing)) }
  },
  async instance(args) {
    const { instance, mods } = await inspect(app, args)
    return hiddenAlready({ ...instance, mods }, 'javaArgs', ...LAUNCH_SETTINGS)
  },
})
