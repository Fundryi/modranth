import { compareVersions } from '../loader/src/facts.ts'
import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import type { Command } from './commands.ts'
import { listInside } from './files.ts'
import { ensureClosed, ensureInTime, ensureNotInUse, holdWhile } from './guards.ts'
import { readInstance, runningIds, type AppInstance } from './instances.ts'

interface AppWorld {
  type: 'singleplayer' | 'server'
  name: string
  last_played?: string | null
  path?: string
  address?: string
}

export interface Play {
  command: Command
  args: Record<string, unknown>
}

interface Backup {
  work: Promise<number>
  state: string
  lacks: string[]
  isOver: boolean
}

const BACKUP_WAIT_MS = 100 * 1000
const BACKUP_KNOWN_MS = 2 * 60 * 1000
const WORLD_SINCE = '1.20'
const ADDRESS = '{SERVER_ADDRESS}'

function hideAddress(name: string, address: string): string {
  const clean = address.trim()
  const host = clean.replace(/^(\[.*\]|[^:]+):\d+$/, '$1').replace(/\.$/, '')
  if (!host) return redact(name, name)
  const either = [clean, host].map((one) => one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return redact(name.replace(new RegExp(either, 'gi'), ADDRESS), name)
}

export async function readWorlds(app: App, id: string) {
  const all = await app.call<AppWorld[]>('worlds', { instanceId: id })
  return {
    worlds: all.flatMap(({ type, name, path, last_played }) => (type === 'singleplayer' && path ? [{ name, folder: path, lastPlayed: last_played ?? null }] : [])),
    servers: all.flatMap(({ type, name, address }) => (type === 'server' && address ? [{ name: hideAddress(name, address), address }] : [])),
  }
}

export async function readPlay(app: App, instance: AppInstance, { world, server }: Args): Promise<Play> {
  const { id, game_version: minecraft } = instance
  ensureNotInUse(instance)
  if (world && server) throw new Refusal('BAD_REQUEST', 'Name a world or a server, not both.')
  if (!world && !server) return { command: 'run', args: { instanceId: id } }
  const { worlds, servers } = await readWorlds(app, id)
  if (world) {
    if (!worlds.some(({ folder }) => folder === world)) throw new Refusal('NOT_FOUND', `There is no world in the folder "${String(world)}".`)
    if (compareVersions(minecraft, WORLD_SINCE) < 0) throw new Refusal('REFUSED', `Minecraft ${minecraft} cannot be started into a world, only ${WORLD_SINCE} and newer. Start it without "world".`)
    return { command: 'runWorld', args: { instanceId: id, world } }
  }
  const found = servers.filter(({ name }) => name === server)
  if (found.length > 1) throw new Refusal('BAD_REQUEST', `There are ${found.length} servers with the name "${String(server)}".`)
  if (!found[0]) throw new Refusal('NOT_FOUND', `There is no server with the name "${String(server)}".`)
  return { command: 'runServer', args: { instanceId: id, address: found[0].address } }
}

export function worldHands(app: App): Record<string, Hand> {
  const backups = new Map<string, Backup>()

  const forget = (key: string, backup: Backup) => {
    if (backups.get(key) === backup) backups.delete(key)
  }

  const begin = (id: string, world: string, key: string, seen: Pick<Backup, 'state' | 'lacks'>): Backup => {
    const backup = { work: app.call<number>('backupWorld', { instance: id, world }), ...seen, isOver: false }
    const later = () => {
      backup.isOver = true
      app.win.setTimeout(() => forget(key, backup), BACKUP_KNOWN_MS)
    }
    backups.set(key, backup)
    holdWhile(id, backup.work)
    backup.work.then(later, later)
    return backup
  }

  const lookAt = async ({ id, last_played: started }: AppInstance, world: string): Promise<Pick<Backup, 'state' | 'lacks'>> => {
    const found = (await readWorlds(app, id)).worlds.find(({ folder }) => folder === world)
    if (!found) throw new Refusal('NOT_FOUND', `There is no world in the folder "${world}".`)
    const files = await listInside(app, id, [`saves/${world}`])
    return { state: JSON.stringify([started, found.lastPlayed, files.map(({ path, size, modified }) => [path, size, modified])]), lacks: files.flatMap(({ path, type }) => (type === 'file' ? [] : [path])) }
  }

  return {
    async worlds(args) {
      const { worlds, servers } = await readWorlds(app, (await readInstance(app, args)).id)
      return { worlds, servers: servers.map(({ name }) => ({ name })) }
    },
    async backupWorld(args) {
      const id = textOf(args, 'id')
      const world = textOf(args, 'world')
      const key = `${id} ${world}`
      const until = Date.now() + BACKUP_WAIT_MS
      const isAwaited = () => typeof args.until !== 'number' || Date.now() <= args.until
      const finish = async (backup: Backup) => {
        const size = await Promise.race([backup.work, sleep(app.win, Math.max(until - Date.now(), 0)).then(() => null)]).catch((e) => {
          if (isAwaited()) forget(key, backup)
          throw e
        })
        if (size === null) throw new Refusal('NOT_READY', `The app is still making the backup of "${world}". Call again, it goes on.`)
        if (isAwaited()) forget(key, backup)
        return { made: true, size, ...(backup.lacks.length && { lacks: backup.lacks }) }
      }
      const isStill = async (backup: Backup) => !app.starting.has(id) && !(await runningIds(app)).has(id) && (await lookAt(await readInstance(app, args), world)).state === backup.state
      const known = backups.get(key)
      if (known) {
        const answer = await finish(known)
        if (await isStill(known)) return answer
        forget(key, known)
      }
      const look = async () => {
        const instance = await readInstance(app, args)
        const seen = await lookAt(instance, world)
        await ensureClosed(app, instance)
        return { instance, seen }
      }
      if (!backups.has(key)) await app.consent.allow((await app.alone(id, look)).instance)
      const backup = await app.alone(id, async () => {
        const other = backups.get(key)
        if (other && (!other.isOver || (await isStill(other)))) return other
        ensureInTime(args)
        const { seen } = await look()
        ensureInTime(args)
        return begin(id, world, key, seen)
      })
      return finish(backup)
    },
  }
}
