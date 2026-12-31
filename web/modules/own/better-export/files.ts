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

export const PACKS = 'resourcepacks'
export const SHADERS = 'shaderpacks'
const NEVER_ON_SERVER = new Set([PACKS, SHADERS, 'server-resource-packs', 'downloads', 'screenshots', 'saves', 'options.txt', 'optionsof.txt', 'optionsshaders.txt', 'servers.dat', 'servers.dat_old', 'hotbar.nbt', 'command_history.txt', 'realms_persistence.json'])
const ONLY_PLAYER = new Set(['client_only', 'singleplayer_only'])

const LOGINS = ['_ias_accounts_do_not_send_to_anyone', 'config/_ias_accounts_do_not_send_to_anyone', 'config/ias.json', 'meteor-client/accounts.nbt', 'wurst/alts.encrypted_json', 'config/discord-integration.toml', 'config/simple-discord-link/simple-discord-link.toml']
const LOGIN_NAME = /^(?:\.?reauth\b.*|(?:.*[._-])?(?:accounts?|credentials?|passwords?|secrets?|tokens?)\.(?:json5?|toml|txt|cfg|conf|ini|dat|nbt|properties|ya?ml))$/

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

const named = (name: string, entries: Entry[]): Entry | undefined => entries.find(({ path }) => path === name) ?? entries.find(({ path }) => path.toLowerCase() === name.toLowerCase())

async function find(path: string, top: Entry[], list: List): Promise<Entry | null | undefined> {
  let entries = top
  let found: Entry | undefined
  const parts = path.split('/')
  for (let depth = 1; depth <= parts.length; depth++) {
    found = named(parts.slice(0, depth).join('/'), entries)
    if (!found) return null
    if (depth < parts.length) {
      const next = await list(found.path).catch(() => null)
      if (!next) return undefined
      entries = next
    }
  }
  return found
}

export async function isGone(path: string, top: Entry[], list: List): Promise<boolean> {
  const found = await find(path, top, list)
  return found !== undefined && found?.path !== path
}

export const folderNamed = (name: string, top: Entry[]): string | undefined => named(name, top)?.path

export async function looseFiles(top: Entry[], list: List): Promise<Entry[]> {
  const configs = top.filter(({ path }) => path.toLowerCase() === 'config')
  const inside = await Promise.all(configs.map(({ path }) => list(path).catch(() => [])))
  return [...top, ...inside.flat()].filter(({ type }) => type !== 'directory')
}

export const ownCopies = (files: Entry[]): string[] => files.flatMap(({ path }) => (path.endsWith('.modranth-old') ? [path] : []))

export async function findLogins(files: Entry[], top: Entry[], list: List): Promise<string[]> {
  const known = await Promise.all(LOGINS.map((path) => find(path, top, list)))
  const named = files.filter(({ path }) => LOGIN_NAME.test(path.slice(path.lastIndexOf('/') + 1).toLowerCase()))
  return [...new Set([...known, ...named].flatMap((entry) => (entry ? [entry.path] : [])))].sort()
}
