import type { FeatureApi } from '../shared/features/contract.ts'
import type { Chip, TypeId } from './tags.ts'
import { KINDS, PARAMS, TYPES } from './tags.ts'

export interface RecentSearch {
  text: string
  type: TypeId | null
  chips: Chip[]
}

const KEY = 'recent'
const MAX = 6

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isChip = (value: unknown): value is Chip => isRecord(value) && KINDS.some((k) => k === value.kind) && PARAMS.some((p) => p === value.param) && typeof value.value === 'string'
const isRecent = (value: unknown): value is RecentSearch =>
  isRecord(value) && typeof value.text === 'string' && (value.type === null || TYPES.some((t) => t === value.type)) && Array.isArray(value.chips) && value.chips.every(isChip)
const identity = (search: RecentSearch) => JSON.stringify([search.text.toLowerCase(), search.type, search.chips.map((c) => [c.kind, c.value])])

export function readRecent(app: FeatureApi): RecentSearch[] {
  const stored = app.stored<unknown>(KEY)
  return Array.isArray(stored) ? stored.filter(isRecent).slice(0, MAX) : []
}

export function removeRecent(app: FeatureApi, search?: RecentSearch): void {
  const left = search ? readRecent(app).filter((s) => identity(s) !== identity(search)) : []
  app.store(KEY, left.length ? left : null)
}

export function addRecent(app: FeatureApi, search: RecentSearch): void {
  if (!search.text && !search.chips.length) return
  app.store(KEY, [search, ...readRecent(app).filter((s) => identity(s) !== identity(search))].slice(0, MAX))
}
