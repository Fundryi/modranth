import { compareVersions } from '../loader/src/facts.ts'
import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import type { Command } from './commands.ts'
import { ensureClosed } from './guards.ts'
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
const WORLD_SINCE = '1.20'
const ADDRESS = '{SERVER_ADDRESS}'

export async function readWorlds(app: App, id: string) {
  const all = await app.call<AppWorld[]>('worlds', { instanceId: id })
  return {
    worlds: all.flatMap(({ type, name, path, last_played }) => (type === 'singleplayer' && path ? [{ name, folder: path, lastPlayed: last_played ?? null }] : [])),
    servers: all.flatMap(({ type, name, address }) => (type === 'server' && address ? [{ name: redact(name.replaceAll(address, ADDRESS), name), address }] : [])),
  }
}

export async function readPlay(app: App, { id, game_version: minecraft }: AppInstance, { world, server }: Args): Promise<Play> {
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
  return {
  async worlds(args) {
    const { worlds, servers } = await readWorlds(app, (await readInstance(app, args)).id)
    return { worlds, servers: servers.map(({ name }) => ({ name })) }
  },
  async backupWorld(args) {
    const instance = await readInstance(app, args)
    const world = textOf(args, 'world')
    if (!(await readWorlds(app, instance.id)).worlds.some(({ folder }) => folder === world)) throw new Refusal('NOT_FOUND', `There is no world in the folder "${world}".`)
    const key = `${instance.id} ${world}`
    if (!backups.has(key)) {
      await ensureClosed(app, instance)
      await app.consent.allow(instance)
      await ensureClosed(app, instance)
      if (!backups.has(key)) backups.set(key, app.call<number>('backupWorld', { instance: instance.id, world }))
    }
    const work = backups.get(key) as Promise<number>
    try {
      const size = await Promise.race([work, sleep(app.win, BACKUP_WAIT_MS)])
      if (typeof size !== 'number') throw new Refusal('NOT_READY', `The app is still making the backup of "${world}". Call again, it goes on.`)
      backups.delete(key)
      return { made: true, size }
    } catch (e) {
      if (!(e instanceof Refusal && e.code === 'NOT_READY')) backups.delete(key)
      throw e
    }
  },
  }
}
