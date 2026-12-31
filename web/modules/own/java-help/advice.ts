export interface Range {
  from: number
  to: number
}

const BY_MODS: Array<[mods: number, range: Range]> = [
  [250, { from: 8, to: 10 }],
  [100, { from: 6, to: 8 }],
  [25, { from: 4, to: 6 }],
  [0, { from: 2, to: 4 }],
]
const MOST_SHARE = 0.6
const LEAST_GB = 2

export type Verdict = 'low' | 'good' | 'more' | 'high'

export function memoryFor(mods: number, total: number): Range | null {
  const wanted = BY_MODS.find(([least]) => mods >= least)?.[1]
  const to = Math.min(wanted?.to ?? 0, Math.floor(total * MOST_SHARE))
  return to >= LEAST_GB ? { from: Math.min(wanted?.from ?? 0, to), to } : null
}

export function judge(gb: number, range: Range, total: number): Verdict {
  if (gb < range.from) return 'low'
  if (gb <= range.to) return 'good'
  return gb > total * MOST_SHARE ? 'high' : 'more'
}

export const is32Bit = (architecture: string): boolean => /^(?:x86|i[3-6]86|arm)$/i.test(architecture)

const OLDEST_GAMES = /^(?:[abc]\d|rd-|in-|inf-)/

function isBefore(version: string, minor: number): boolean {
  const old = /^1\.(\d+)/.exec(version)
  return old ? Number(old[1]) < minor : OLDEST_GAMES.test(version)
}

export function cannotStart(java: number, needed: number, game: string, loader: string): boolean {
  const least = needed === 17 && /^1\.17(?:[.-]|$)/.test(game) ? 16 : needed
  if (java < least) return true
  return java > 8 && needed === 8 && ((loader === 'forge' && isBefore(game, 13)) || (loader === 'vanilla' && isBefore(game, 6)))
}
