import { OPTION_EVENT } from '../loader/src/api-impl.ts'
import { addingNow } from '../modules/shared/add.ts'
import { FINDER, holdSwitches, SEARCHES } from '../modules/shared/crash-search.ts'
import { quoted, Refusal, type Args } from './api.ts'
import { sleep, type App } from './app.ts'
import { installingIds } from './jobs.ts'
import { isLocked, nameOf, readItems, runningIds, type AppInstance, type Listed } from './instances.ts'

export type Do = 'on' | 'off' | 'add' | 'update' | 'remove' | 'freeze' | 'unfreeze'

const SHARED_SOURCES = ['shared_instance', 'modrinth_modpack', 'imported_modpack']
const SHOWN_MS = 3000
export const CLOSES_IT = 'launch_and_watch go_on=true close=true closes it, the app asks the user.'
export const STOPS = ['RUNNING', 'CHANGED', 'NOT_READY', 'LOST', 'SWITCHED_OFF']

const inUse = new Set<string>()
const showing = new Map<string, Promise<void>>()

export function ensureInTime({ until, signal }: Args): void {
  if (signal instanceof AbortSignal && signal.aborted) throw signal.reason
  if (typeof until === 'number' && Date.now() > until) throw new Refusal('LOST', 'This waited too long for its turn, so it was not done.')
}

export function isAwaited(args: Args): boolean {
  try {
    ensureInTime(args)
    return true
  } catch {
    return false
  }
}

export const timeLeft = ({ until }: Args, most: number): number => (until === Infinity ? until : typeof until === 'number' ? Math.min(Math.max(until - Date.now(), 0), most) : most)

const isBusy = (name: string) => new Refusal('NOT_READY', `${quoted(name)} is being installed or changed right now. Try again when that is done.`)

export function holdWhile(id: string, work: Promise<unknown>): void {
  const free = () => inUse.delete(id)
  inUse.add(id)
  work.then(free, free)
}

export function ensureNotInUse({ id, name }: AppInstance): void {
  if (inUse.has(id)) throw new Refusal('NOT_READY', `The app is still copying or deleting ${quoted(name)} or one of its worlds. Try again when that is done.`)
}

export async function ensureClosed(app: App, instance: AppInstance): Promise<void> {
  const { id, name } = instance
  ensureNotInUse(instance)
  if (app.starting.has(id)) throw new Refusal('RUNNING', `The game in ${quoted(name)} is starting. ${CLOSES_IT}`)
  if ((await runningIds(app)).has(id)) throw new Refusal('RUNNING', `The game in ${quoted(name)} is running. ${CLOSES_IT}`)
}

export async function ensureUnused(app: App, instance: AppInstance): Promise<void> {
  const { id, name } = instance
  if (addingNow(id) || (await installingIds(app)).has(id)) throw isBusy(name)
  await ensureClosed(app, instance)
}

export async function ensureIdle(app: App, instance: AppInstance): Promise<void> {
  if (instance.content_locked || instance.quarantined) throw new Refusal('REFUSED', `The Modrinth App has locked ${quoted(instance.name)}.`)
  await ensureUnused(app, instance)
}

export async function ensureFree(app: App, instance: AppInstance): Promise<void> {
  if (instance.install_stage !== 'installed') throw isBusy(instance.name)
  await ensureIdle(app, instance)
}

export async function sharesWithOthers(app: App, instance: AppInstance, what: keyof NonNullable<AppInstance['synced_options']>): Promise<boolean> {
  return !!instance.synced_options?.[what] && !!(await app.call<Partial<Record<typeof what, boolean>>>('shared'))[what]
}

export async function sharingOptions(app: App, instance: AppInstance): Promise<AppInstance[]> {
  if (!(await sharesWithOthers(app, instance, 'game_options'))) return []
  return (await app.call<AppInstance[]>('instances')).filter((one) => one.synced_options?.game_options)
}

export function lockedWhy(instance: AppInstance, item: Listed, act: Do): string | null {
  if (instance.shared_instance?.role === 'member' && SHARED_SOURCES.includes(item.source_kind ?? '')) return 'It belongs to an instance that somebody shares with the user, so it cannot be changed here.'
  if (item.synced_pack) return 'It is shared with other instances. Only the user can change it, in the app.'
  if (act === 'on' || act === 'off') return null
  if (item.fromPack && isLocked(instance)) return 'It belongs to the modpack, which decides its version. Turn it off instead. Or take the instance out of its modpack with manage_instance do=unlink, then try again: all mods stay, but there are no more updates of the modpack.'
  if (item.locked && act !== 'freeze' && act !== 'unfreeze') return 'Its version is frozen. If you froze it, unfreeze it first. If the user did, only the user can update or remove it. It can be turned off instead.'
  if (!item.project || !item.version) return act === 'remove' ? 'It is not from Modrinth, so nobody could bring it back. Turn it off instead.' : 'It is not from Modrinth, so there is no other version to get.'
  return null
}

export const toggle = (app: App, instance: AppInstance, item: Listed, on: boolean, args: Args, note?: () => void) => app.change('toggle', { instanceId: instance.id, projectPath: item.file_path, desiredEnabled: on }, args, note)

export async function holdMods<T>(app: App, instance: AppInstance, work: () => Promise<T>): Promise<T> {
  await showing.get(instance.id)
  const release = holdSwitches(instance.id)
  if (!release) throw new Refusal('NOT_READY', `The user is switching mods of ${quoted(instance.name)} right now. Try again in a moment.`)
  tellFinder(app)
  try {
    return await work()
  } finally {
    const shown = showInApp(app, instance).catch(() => {}).then(() => {
      showing.delete(instance.id)
      release()
      tellFinder(app)
    })
    showing.set(instance.id, shown)
  }
}

export function tellFinder(app: App): void {
  app.win.dispatchEvent(new CustomEvent(OPTION_EVENT, { detail: { module: FINDER, option: SEARCHES } }))
}

async function showInApp(app: App, instance: AppInstance): Promise<void> {
  const { id } = instance
  const api = app.api()
  for (const key of [['instances', 'content', id], ['linkedModpackContent', id]]) api.refreshQuery(key)
  if (!decodeURIComponent(api.route().path).startsWith(`/instance/${id}`)) return
  const real = new Map((await readItems(app, instance)).map((item) => [item.file_path, item.enabled]))
  const shown = () => (api.contentQuery<{ contentItems?: Listed[] | null }>(['instances', 'content', id])?.contentItems ?? []).every((item) => real.get(item.file_path) === item.enabled)
  for (const until = Date.now() + SHOWN_MS; !shown() && Date.now() < until;) await sleep(app.win, 100)
}

export const listNames = (items: Listed[]): string => items.map((item) => quoted(nameOf(item))).join(', ')
