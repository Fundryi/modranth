import type { Version } from '../../shared/content.ts'

export interface Move {
  path: string
  version: Version
}

interface LoaderVersion {
  id: string
  stable?: boolean
}

interface LoaderEntry {
  id: string
  loaders?: LoaderVersion[]
  versionGroup?: string | null
}

export interface LoaderList {
  gameVersions: LoaderEntry[]
  versionGroups?: Array<{ id: string; loaders: LoaderVersion[] }>
}

const EVERY_VERSION = '${modrinth.gameVersion}'
const LOADER_LISTS: Record<string, string> = { neoforge: 'neo' }
const MOST_NEEDS = 25
const MOST_MOVES = 100
const OWN_REQUESTS = 8

export const listOf = (loader: string): string => LOADER_LISTS[loader] ?? loader

export function newestLoader({ gameVersions, versionGroups }: LoaderList, minecraft: string): string | null {
  const own = gameVersions.find(({ id }) => id === minecraft)
  const entry = own?.loaders?.length || own?.versionGroup ? own : own && gameVersions.find(({ id }) => id === EVERY_VERSION)
  const all = versionGroups?.find(({ id }) => id === entry?.versionGroup)?.loaders ?? entry?.loaders ?? []
  return (all.find(({ stable }) => stable) ?? all[0])?.id ?? null
}

export function copyName(name: string, from: string, target: string): string {
  const words = name.split(' ')
  const old = words.lastIndexOf(from)
  return old < 0 ? `${name} ${target}` : words.map((word, i) => (i === old ? target : word)).join(' ')
}

export function freeName(wanted: string, taken: string[]): string {
  const known = new Set(taken.map((name) => name.trim().toLowerCase()))
  let name = wanted
  for (let i = 2; known.has(name.toLowerCase()); i++) name = `${wanted} (${i})`
  return name
}

export const needsOf = (version: Version) => (version.dependencies ?? []).filter((need) => need.dependency_type === 'required')

export function toPackets(moves: Move[]): Array<{ moves: Move[]; requests: number }> {
  const keyed = moves.map((move) => ({ move, needs: needsOf(move.version).flatMap((need) => need.version_id ?? need.project_id ?? []) })).sort((a, b) => a.needs.length - b.needs.length)
  const packets: Array<{ moves: Move[]; needs: Set<string> }> = []
  for (const { move, needs } of keyed) {
    const last = packets.at(-1)
    const together = new Set([...(last?.needs ?? []), ...needs])
    if (last && last.moves.length < MOST_MOVES && together.size <= MOST_NEEDS) {
      last.moves.push(move)
      last.needs = together
    } else packets.push({ moves: [move], needs: new Set(needs) })
  }
  return packets.map(({ moves: part, needs }) => ({ moves: part, requests: needs.size + OWN_REQUESTS }))
}
