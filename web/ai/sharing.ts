import { quoted, type Args } from './api.ts'
import { sleep, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { ensureClosed, ensureInTime, sharesWithOthers } from './guards.ts'
import { fileOf, readInstance, type AppInstance, type Listed } from './instances.ts'
import type { Mod, Sharing } from './kept.ts'

interface Synced {
  id: string
  instance_ids?: string[]
}

interface Target {
  instance_id: string
  compatible: boolean
  participating: boolean
}

type Seen = Pick<Listed, 'project' | 'hash'>

const APP_SHARES_MS = 20 * 1000
const LOOK_AGAIN_MS = 500
const STAYS_MS = 4 * 1000
export const RESOURCE_PACK = 'resourcepack'

export const syncedOf = (item: Listed): Synced | null => (item.synced_pack as Synced | null | undefined) ?? null

const othersOf = (item: Listed, id: string): string[] => (syncedOf(item)?.instance_ids ?? []).filter((one) => one !== id)

const namesOf = (all: AppInstance[]): string => all.map(({ name }) => quoted(name)).join(', ')

const readAll = (app: App) => app.call<AppInstance[]>('instances')

const isTakingPart = ({ synced_options: options, install_stage: stage }: AppInstance) => !!options?.resource_packs && stage === 'installed'

const readOf = async (app: App, id: string) => (await app.call<Listed[] | null>('content', { instanceId: id })) ?? []

const isTwin = (item: Seen, { project, hash }: Pick<Mod, 'project' | 'hash'>): boolean => (project ? item.project?.id === project : !!hash && item.hash === hash)

export async function sharedWith(app: App, instance: AppInstance, item: Listed): Promise<string[]> {
  const others = othersOf(item, instance.id)
  return others.length ? (await readAll(app)).filter(({ id }) => others.includes(id)).map(({ name }) => name) : []
}

export const sharesPacks = (app: App, instance: AppInstance): Promise<boolean> => sharesWithOthers(app, instance, 'resource_packs')

export async function warnOfSharing(app: App, instance: AppInstance): Promise<string | null> {
  if (!(await sharesPacks(app, instance))) return null
  const others = (await readAll(app)).filter((one) => one.id !== instance.id && isTakingPart(one))
  return others.length ? `The app shares resource packs between instances, so it also puts this one into ${namesOf(others)}, as far as it fits their Minecraft. "only_here" keeps it out of them.` : null
}

export async function isNewToApp(app: App, instance: AppInstance, mod: Pick<Mod, 'project' | 'hash'>): Promise<boolean> {
  return (await sharesPacks(app, instance)) && !(await app.call<Listed[]>('sharedPacks', { projectType: RESOURCE_PACK })).some((item) => isTwin(item, mod))
}

export const readPackIds = async (app: App): Promise<Set<string | undefined>> => new Set((await app.call<Listed[]>('sharedPacks', { projectType: RESOURCE_PACK })).map((item) => syncedOf(item)?.id))

export const leaveSharing = (app: App, { id }: AppInstance, item: Listed, everywhere: boolean, args: Args, note?: () => void) =>
  app.change('unsharePack', { instanceId: id, packId: syncedOf(item)?.id, mode: everywhere ? 'remove_from_other_instances' : 'keep_in_other_instances' }, args, note)

export async function readSharing(app: App, instance: AppInstance, item: Listed): Promise<Sharing> {
  const ids = othersOf(item, instance.id)
  const mod = { project: item.project?.id ?? null, hash: item.hash ?? null }
  const shared: Required<Pick<Sharing, 'with' | 'apart'>> = { with: [], apart: [] }
  for (const other of (await readAll(app)).filter((one) => one.id !== instance.id && isTakingPart(one))) {
    const there = (await readOf(app, other.id)).find((one) => isTwin(one, mod))
    if (ids.includes(other.id)) shared.with.push({ id: other.id, version: there?.version?.id ?? null, ...(there?.locked && { locked: true }) })
    else shared.apart.push({ id: other.id, had: !!there })
  }
  return shared
}

export async function removeEverywhere(app: App, instance: AppInstance, item: Listed, args: Args, note: () => void): Promise<void> {
  const packId = syncedOf(item)?.id
  const ids = othersOf(item, instance.id)
  for (const other of (await readAll(app)).filter(({ id }) => ids.includes(id))) await ensureClosed(app, other)
  await app.change('remove', { instanceId: instance.id, projectPath: item.file_path }, args, note)
  for (const id of ids) {
    const there = (await readOf(app, id)).find((one) => syncedOf(one)?.id === packId)
    if (!there) continue
    await app.change('remove', { instanceId: id, projectPath: there.file_path }, args).catch((e) => {
      if (refusalOf(e).code === 'LOST') throw e
    })
    app.api().refreshQuery(['instances', 'content', id])
  }
  await app.change('removeShared', { packId }, args)
  app.api().refreshQuery(['synced-packs'])
}

export async function canShareAgain(app: App, instance: AppInstance, item: Listed, { here, with: others }: Sharing): Promise<boolean> {
  return !here || !!others || !!syncedOf(item) || !(await isNewToApp(app, instance, { project: item.project?.id ?? null, hash: item.hash ?? null }))
}

async function readTargets(app: App, { id }: AppInstance, path: string): Promise<Set<string>> {
  const { instances } = await app.call<{ instances: Target[] }>('sharePreview', { instanceId: id, projectPath: path })
  return new Set(instances.filter(({ compatible, participating }) => compatible && participating).map((one) => one.instance_id))
}

export async function shareAgain(app: App, instance: AppInstance, item: Listed, was: Mod, { with: others = [], apart = [] }: Sharing, args: Args): Promise<string[]> {
  if (!(await sharesPacks(app, instance))) return []
  if (!syncedOf(item)) await app.change('sharePack', { instanceId: instance.id, projectPath: item.file_path }, args)
  const pack = syncedOf((await readOf(app, instance.id)).find((one) => fileOf(one.file_path) === fileOf(item.file_path)) ?? item)
  if (!pack) return [`The app does not share it again yet with ${others.length ? 'the other instances' : 'this instance'}.`]
  const until = Date.now() + APP_SHARES_MS
  const missing: string[] = []
  const lookUp = async (id: string) => {
    const other = await readInstance(app, { id }).catch((e) => {
      if (refusalOf(e).code === 'NOT_FOUND') return null
      throw e
    })
    return other && isTakingPart(other) ? other : null
  }
  const find = async (id: string) => (await readOf(app, id)).find((one) => isTwin(one, was))
  const tryIn = async (id: string, work: (other: AppInstance) => Promise<void>) => {
    const other = await lookUp(id)
    if (!other) return
    try {
      await work(other)
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (code === 'LOST') throw e
      missing.push(`${quoted(other.name)}: ${message}`)
    }
  }
  for (const { id, version, locked } of others) {
    await tryIn(id, async () => {
      let there = await find(id)
      while (!there && Date.now() < until) {
        ensureInTime(args)
        await sleep(app.win, LOOK_AGAIN_MS)
        there = await find(id)
      }
      if (!there) {
        if (version) await app.change('addVersion', { instanceId: id, versionId: version, reason: 'standalone' }, args)
        else if (was.copy) await app.change('addFile', { instanceId: id, projectPath: was.copy, projectType: RESOURCE_PACK }, args)
        there = await find(id)
      }
      if (there && version && there.version?.id !== version) {
        await app.change('switchVersion', { instanceId: id, projectPath: there.file_path, versionId: version }, args)
        there = await find(id)
      }
      if (there && syncedOf(there)?.id !== pack.id) await app.change('sharePack', { instanceId: id, projectPath: there.file_path }, args)
      if (!there) missing.push(`${quoted((await readInstance(app, { id })).name)}: the app has not put it there yet.`)
      else if (locked && !there.locked) await app.change('freeze', { instanceId: id, projectPath: there.file_path, locked: true }, args)
    })
  }
  const targets = apart.length ? await readTargets(app, instance, item.file_path) : new Set<string>()
  for (const { id, had } of apart) {
    await tryIn(id, async (other) => {
      const isIn = (one: Listed | undefined) => !!one && syncedOf(one)?.id === pack.id
      let there = await find(id)
      const mayCome = () => targets.has(id) && !isIn(there) && (!there || there.hash === was.hash)
      while (mayCome() && Date.now() < until) {
        ensureInTime(args)
        await sleep(app.win, LOOK_AGAIN_MS)
        there = await find(id)
      }
      if (mayCome()) return void missing.push(`${quoted(other.name)}: it did not have this pack, and the app may still put it there. Call this again, then it is taken out.`)
      if (!there || !isIn(there)) return
      if (had) await leaveSharing(app, other, there, false, args)
      else await app.change('remove', { instanceId: id, projectPath: there.file_path }, args)
    })
  }
  for (const [id] of [[instance.id], ...others.map((one) => [one.id])]) app.api().refreshQuery(['instances', 'content', id])
  app.api().refreshQuery(['synced-packs'])
  if (missing.length) return missing
  const lost = async () => {
    for (const id of [instance.id, ...others.map((one) => one.id)]) {
      const there = await lookUp(id)
      const isIt = (one: Listed) => syncedOf(one)?.id === pack.id || isTwin(one, was) || (!!was.hash && one.hash === was.hash)
      if (there && !(await readOf(app, id)).some(isIt)) return [`The app took it out of ${quoted(there.name)} again right after it was put back.`]
    }
    return []
  }
  for (const end = Date.now() + STAYS_MS; Date.now() < end; ) {
    ensureInTime(args)
    await sleep(app.win, LOOK_AGAIN_MS)
    const gone = await lost()
    if (gone.length) return gone
  }
  return []
}
