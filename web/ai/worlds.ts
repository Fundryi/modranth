import { compareVersions } from '../loader/src/facts.ts'
import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import type { Command } from './commands.ts'
import { ensureClosed, ensureNotInUse, holdWhile } from './guards.ts'
import { readInstance, type AppInstance } from './instances.ts'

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

const BACKUP_WAIT_MS = 100 * 1000
const BACKUP_KNOWN_MS = 2 * 60 * 1000
const WORLD_SINCE = '1.20'
const ADDRESS = '{SERVER_ADDRESS}'

function hideAddress(name: string, address: string): string {
  const host = address.replace(/^(\[.*\]|[^:]+):\d+$/, '$1')
  const either = [address, host].map((one) => one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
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
  const backups = new Map<string, Promise<number>>()

  const forget = (key: string, work: Promise<number>) => {
    if (backups.get(key) === work) backups.delete(key)
  }

  const begin = (id: string, world: string, key: string): Promise<number> => {
    const work = app.call<number>('backupWorld', { instance: id, world })
    const later = () => void app.win.setTimeout(() => forget(key, work), BACKUP_KNOWN_MS)
    backups.set(key, work)
    holdWhile(id, work)
    work.then(later, later)
    return work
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
      const now = () => {
        const work = backups.get(key)
        return work && { work }
      }
      const { work } = now() ?? (await app.alone(id, async () => {
        const instance = await readInstance(app, args)
        const known = now()
        if (known) return known
        if (!(await readWorlds(app, id)).worlds.some(({ folder }) => folder === world)) throw new Refusal('NOT_FOUND', `There is no world in the folder "${world}".`)
        await ensureClosed(app, instance)
        await app.consent.allow(instance)
        await ensureClosed(app, instance)
        return { work: begin(id, world, key) }
      }))
      const size = await Promise.race([work, sleep(app.win, BACKUP_WAIT_MS).then(() => null)]).catch((e) => {
        forget(key, work)
        throw e
      })
      if (size === null) throw new Refusal('NOT_READY', `The app is still making the backup of "${world}". Call again, it goes on.`)
      forget(key, work)
      return { made: true, size }
    },
  }
}
