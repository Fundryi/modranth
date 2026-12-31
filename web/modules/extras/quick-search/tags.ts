import type { PublicApi } from '../../../loader/src/api.ts'
import { hiddenFilter, hiddenIn, hiddenQuery } from '../../shared/hidden.ts'

export const TYPES = ['modpack', 'mod', 'resourcepack', 'datapack', 'shader', 'server'] as const
export const KINDS = ['loader', 'category', 'version'] as const
export const PARAMS = ['g', 'f', 'v', 'sc', 'sgv'] as const

export type TypeId = (typeof TYPES)[number]
export type ChipKind = (typeof KINDS)[number]
type Param = (typeof PARAMS)[number]

export interface Chip {
  kind: ChipKind
  param: Param
  value: string
}

export interface Tags {
  loaders: Array<{ name: string; supported_project_types: string[] }>
  categories: Array<{ name: string; header: string; project_type: string }>
  versions: Array<{ version: string; version_type: string }>
}

const SERVER = 'minecraft_java_server'

export async function loadTags(api: PublicApi): Promise<Tags> {
  const [loaders, categories, versions] = await Promise.all([api.get<Tags['loaders']>('/v2/tag/loader'), api.get<Tags['categories']>('/v2/tag/category'), api.get<Tags['versions']>('/v2/tag/game_version')])
  if (![loaders, categories, versions].every(Array.isArray)) throw new Error('tags are not lists')
  const sorted = [...versions].sort((a, b) => Number(b.version_type === 'release') - Number(a.version_type === 'release') || a.version.length - b.version.length)
  return { loaders, categories, versions: sorted }
}

export function chipsFor(tags: Tags, type: TypeId): Chip[] {
  const chip = (kind: ChipKind, param: Param, value: string): Chip => ({ kind, param, value })
  const loaders = tags.loaders.filter(({ supported_project_types: types }) => {
    if (type === 'mod') return types.includes('mod') && !types.includes('plugin') && !types.includes('datapack')
    return (type === 'modpack' || type === 'shader') && types.includes(type)
  })
  const categoryType = type === 'server' ? SERVER : type === 'datapack' ? 'mod' : type
  const categories = tags.categories.filter((c) => c.project_type === categoryType)
  return [
    ...loaders.map((l) => chip('loader', 'g', l.name)),
    ...categories.map((c) => chip('category', type === 'server' ? 'sc' : c.header === 'resolutions' ? 'g' : 'f', c.name)),
    ...tags.versions.map((v) => chip('version', type === 'server' ? 'sgv' : 'v', v.version)),
  ]
}

export const sameChip = (a: Chip, b: Chip) => a.kind === b.kind && a.value === b.value

const queryValue = (chip: Chip) => (chip.param === 'g' || chip.param === 'f' ? `categories:${chip.value}` : chip.value)

export function browseQuery(text: string, type: TypeId, chips: readonly Chip[]): Record<string, string[]> {
  const query: Record<string, string[]> = {}
  if (text) query.q = [text]
  for (const chip of chips) (query[chip.param] ??= []).push(queryValue(chip))
  const hidden = hiddenIn(type)
  if (hidden.length && Object.keys(query).length) query.a = hiddenQuery(hidden, type === 'server')
  return query
}

export function searchPath(text: string, type: TypeId | null, chips: readonly Chip[], limit: number): string {
  const facet = (chip: Chip) => `${chip.kind === 'version' ? 'versions' : 'categories'}:${chip.value}`
  const facets = type ? [[`project_type:${type === 'server' ? SERVER : type}`]] : []
  for (const param of PARAMS) {
    const group = chips.filter((c) => c.param === param).map(facet)
    if (param === 'f') facets.push(...group.map((f) => [f]))
    else if (group.length) facets.push(group)
  }
  const query = new URLSearchParams({ query: text, limit: String(limit) })
  if (facets.length) query.set('facets', JSON.stringify(facets))
  const hidden = hiddenIn(type)
  if (hidden.length) query.set('new_filters', hiddenFilter(hidden))
  return `/v2/search?${query}`
}

export function hitType(hit: { project_type: string; all_project_types?: string[] }, chosen: TypeId | null): string {
  if (chosen) return chosen
  const all = hit.all_project_types ?? []
  const own = hit.project_type === 'server' ? SERVER : hit.project_type
  const type = all.length && !all.includes(own) ? all[0]! : own
  return type === SERVER ? 'server' : type
}
