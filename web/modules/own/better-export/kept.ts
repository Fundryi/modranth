import type { ReadyApi } from '../../../loader/src/api.ts'
import type { Side } from './picks.ts'

export type Audience = 'players' | 'server'

export interface Kept {
  at: number
  version: string
  description: string
  sides: Partial<Record<Audience, Side>>
}

const KEY = 'exports'
const MOST = 50

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isList = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === 'string')
const isSide = (value: unknown): value is Side => isRecord(value) && typeof value.version === 'string' && [value.included, value.excluded, value.seen, value.mods].every(isList) && isRecord(value.projects)

function asKept(kept: unknown): Kept | null {
  if (!isRecord(kept) || typeof kept.version !== 'string' || typeof kept.description !== 'string' || !isRecord(kept.sides)) return null
  const { players, server } = kept.sides
  return { at: Number(kept.at) || 0, version: kept.version, description: kept.description, sides: { ...(isSide(players) && { players }), ...(isSide(server) && { server }) } }
}

export const keptFor = (api: ReadyApi, instance: string): Kept | null => asKept(api.stored<Record<string, unknown>>(KEY)?.[instance])

export function keep(api: ReadyApi, instance: string, audience: Audience, description: string, side: Side): void {
  const all = api.stored<Record<string, Kept>>(KEY) ?? {}
  const next: Record<string, Kept> = { ...all, [instance]: { at: Date.now(), version: side.version, description, sides: { ...asKept(all[instance])?.sides, [audience]: side } } }
  const newest = Object.entries(next).sort(([, a], [, b]) => (b?.at || 0) - (a?.at || 0))
  api.store(KEY, Object.fromEntries(newest.slice(0, MOST)))
}
