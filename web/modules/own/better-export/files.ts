import type { Entry } from './picks.ts'
import { logical, topOf } from './picks.ts'

export type Need = 'player' | 'server' | 'unknown'

export interface ListedItem {
  file_path?: string
  file_name: string
  enabled?: boolean
  environment?: string | null
  project?: { id: string; title: string; icon_url?: string | null } | null
  embedded_metadata?: { name?: string | null } | null
}

export interface Mod {
  path: string
  key: string
  name: string
  icon: string | null
  enabled: boolean
  need: Need
}

export type List = (folder: string) => Promise<Entry[]>
export type Found = Record<'logins' | 'copies' | 'unread', string[]>

export const PACKS = 'resourcepacks'
export const SHADERS = 'shaderpacks'
const NEVER_ON_SERVER = new Set([PACKS, SHADERS, 'server-resource-packs', 'downloads', 'screenshots', 'saves', 'options.txt', 'optionsof.txt', 'optionsshaders.txt', 'servers.dat', 'servers.dat_old', 'hotbar.nbt', 'command_history.txt', 'realms_persistence.json'])
const ONLY_PLAYER = new Set(['client_only', 'singleplayer_only'])

const LOGINS = new Set(['_ias_accounts_do_not_send_to_anyone', 'config/_ias_accounts_do_not_send_to_anyone', 'config/ias.json', 'wurst/alts.encrypted_json', 'config/discord-integration.toml', 'config/simple-discord-link/simple-discord-link.toml'])
const LOGIN_NAME = /^(?:\.?reauth\b.*|(?:.*[._-])?(?:accounts?|credentials?|passwords?|secrets?|tokens?)\.(?:json5?|toml|txt|cfg|conf|ini|dat|nbt|properties|ya?ml))$/
const LOOKED_INTO = new Set(['config', 'config/simple-discord-link', 'meteor-client', 'wurst'])

export const isForPlayers = (path: string): boolean => NEVER_ON_SERVER.has(path.toLowerCase())

export const pathOf = ({ file_path, file_name }: ListedItem): string => logical(file_path ?? file_name)

const needOf = (environment?: string | null): Need => (!environment || environment === 'unknown' ? 'unknown' : ONLY_PLAYER.has(environment) ? 'player' : 'server')

export function modsOf(items: ListedItem[], files: Entry[]): Mod[] {
  const mods = new Map<string, Mod>()
  for (const item of items) {
    const path = pathOf(item)
    if (topOf(path).toLowerCase() !== 'mods') continue
    mods.set(path, { path, key: item.project?.id ?? path, name: item.project?.title ?? item.embedded_metadata?.name ?? logical(item.file_name), icon: item.project?.icon_url ?? null, enabled: item.enabled !== false, need: needOf(item.environment) })
  }
  for (const { path, type } of files) {
    if (type !== 'directory' && /\.jar$/i.test(path) && !mods.has(path)) mods.set(path, { path, key: path, name: path.slice(path.lastIndexOf('/') + 1), icon: null, enabled: true, need: 'unknown' })
  }
  return [...mods.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export const entryNamed = (name: string, entries: Entry[]): Entry | undefined => entries.find(({ path }) => path === name) ?? entries.find(({ path }) => path.toLowerCase() === name.toLowerCase())

export async function isGone(path: string, top: Entry[], list: List): Promise<boolean> {
  const parts = path.split('/')
  let entries = top
  for (let depth = 1; depth <= parts.length; depth++) {
    const at = parts.slice(0, depth).join('/')
    if (!entries.some((entry) => entry.path === at)) return true
    if (depth === parts.length) break
    const inside = await list(at).catch(() => null)
    if (!inside) return false
    entries = inside
  }
  return false
}

export async function lookThrough(top: Entry[], list: List): Promise<Found> {
  const found: Found = { logins: [], copies: [], unread: [] }
  const look = async (entries: Entry[]): Promise<void> => {
    const folders = entries.filter(({ path, type }) => {
      const name = path.toLowerCase()
      const isFolder = type === 'directory'
      if (LOGINS.has(name) || (!isFolder && LOGIN_NAME.test(name.slice(name.lastIndexOf('/') + 1)))) found.logins.push(path)
      if (!isFolder && path.endsWith('.modranth-old')) found.copies.push(path)
      return isFolder && LOOKED_INTO.has(name)
    })
    await Promise.all(folders.map(async ({ path }) => {
      const inside = await list(path).catch(() => null)
      if (inside) await look(inside)
      else found.unread.push(path)
    }))
  }
  await look(top)
  return found
}
