import { strings } from './strings.ts'

export interface GameVersion {
  version: string
  version_type: string
}

export interface Support {
  game_versions: string[]
  loaders: string[]
}

interface Release extends Support {
  version_number: string
  version_type: string
}

export type State = { kind: 'ready'; version: string | null } | { kind: 'notYet' | 'unknown'; label: string } | { kind: 'looking' }

export interface Entry {
  type: string
  project: string | null
  loaders: string[]
}

export interface Known {
  order: string[]
  asked: boolean
  installed?: Support
  project?: Support
  found: Release[]
}

const RANK: Record<State['kind'], number> = { notYet: 0, unknown: 1, looking: 2, ready: 2 }

export function newerVersions(all: GameVersion[], current: string): string[] {
  const at = all.findIndex((entry) => entry.version === current)
  const onSnapshot = all[at]?.version_type === 'snapshot'
  return all.slice(0, Math.max(at, 0)).flatMap((entry) => (entry.version_type === 'release' || (onSnapshot && entry.version_type === 'snapshot') ? [entry.version] : []))
}

export function newestBefore(target: string, order: string[], project: Support): string | undefined {
  const known = new Set(project.game_versions)
  return order.slice(order.indexOf(target) + 1).find((version) => known.has(version))
}

export const runs = (file: Support | undefined, version: string, loaders: string[]): boolean => !!file && file.game_versions.includes(version) && loaders.some((loader) => file.loaders.includes(loader))

export function bestFile<F extends Release>(found: F[], target: string, loaders: string[]): F | undefined {
  const matches = found.filter((file) => runs(file, target, loaders))
  return matches.find((file) => file.version_type === 'release') ?? matches[0]
}

export function stateOf({ type, project, loaders }: Entry, target: string, known: Known): State {
  if (!project) return { kind: 'unknown', label: strings.foreign }
  if (runs(known.installed, target, loaders)) return { kind: 'ready', version: null }
  if (!known.project) return { kind: 'unknown', label: strings.gone }
  if (known.project.game_versions.includes(target)) {
    const best = bestFile(known.found, target, loaders)
    if (best) return { kind: 'ready', version: best.version_number }
    return known.asked ? { kind: 'notYet', label: type === 'mod' ? strings.otherLoader : strings.notYet } : { kind: 'looking' }
  }
  const newest = newestBefore(target, known.order, known.project)
  if (!newest) return { kind: 'notYet', label: strings.notFor({ version: target }) }
  if (known.project.loaders.every((loader) => loaders.includes(loader)) || [known.installed, ...known.found].some((file) => runs(file, newest, loaders))) return { kind: 'notYet', label: strings.newest({ version: newest }) }
  return known.asked ? { kind: 'notYet', label: strings.notYet } : { kind: 'looking' }
}

export function compareEntries(a: { state: State; name: string }, b: { state: State; name: string }): number {
  return RANK[a.state.kind] - RANK[b.state.kind] || a.name.localeCompare(b.name)
}
