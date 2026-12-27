import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import type { App } from './app.ts'
import type { Command } from './commands.ts'
import { readInstance } from './instances.ts'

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

const ADDRESS = '{SERVER_ADDRESS}'

export async function readWorlds(app: App, id: string) {
  const all = await app.call<AppWorld[]>('worlds', { instanceId: id })
  return {
    worlds: all.flatMap(({ type, name, path, last_played }) => (type === 'singleplayer' && path ? [{ name, folder: path, lastPlayed: last_played ?? null }] : [])),
    servers: all.flatMap(({ type, name, address }) => (type === 'server' && address ? [{ name: redact(name.replaceAll(address, ADDRESS), name), address }] : [])),
  }
}

export async function readPlay(app: App, id: string, { world, server }: Args): Promise<Play> {
  if (world && server) throw new Refusal('BAD_REQUEST', 'Name a world or a server, not both.')
  if (!world && !server) return { command: 'run', args: { instanceId: id } }
  const { worlds, servers } = await readWorlds(app, id)
  if (world) {
    if (!worlds.some(({ folder }) => folder === world)) throw new Refusal('NOT_FOUND', `There is no world in the folder "${String(world)}".`)
    return { command: 'runWorld', args: { instanceId: id, world } }
  }
  const found = servers.filter(({ name }) => name === server)
  if (found.length > 1) throw new Refusal('BAD_REQUEST', `There are ${found.length} servers with the name "${String(server)}".`)
  if (!found[0]) throw new Refusal('NOT_FOUND', `There is no server with the name "${String(server)}".`)
  return { command: 'runServer', args: { instanceId: id, address: found[0].address } }
}

export const worldHands = (app: App): Record<string, Hand> => ({
  async worlds(args) {
    const { worlds, servers } = await readWorlds(app, (await readInstance(app, args)).id)
    return { worlds, servers: servers.map(({ name }) => ({ name })) }
  },
})
