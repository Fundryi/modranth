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
const FAIR_SHARE = 0.5
const MOST_SHARE = 0.6
const LEAST_GB = 2

export function memoryFor(mods: number, total: number): Range | null {
  const wanted = BY_MODS.find(([least]) => mods >= least)?.[1]
  const from = Math.min(wanted?.from ?? 0, Math.floor(total * FAIR_SHARE))
  const to = Math.min(wanted?.to ?? 0, Math.floor(total * MOST_SHARE))
  return from >= LEAST_GB ? { from, to: Math.max(from, to) } : null
}

export function judge(gb: number, range: Range, total: number): 'low' | 'high' | 'good' {
  if (gb < range.from) return 'low'
  return gb > Math.max(range.to, total * MOST_SHARE) ? 'high' : 'good'
}

function isBefore(version: string, minor: number): boolean {
  const old = /^1\.(\d+)(?:\.\d+)?$/.exec(version)
  return !!old && Number(old[1]) < minor
}

export function cannotStart(java: number, needed: number, game: string, loader: string): boolean {
  const least = needed === 17 && /^1\.17(\.\d+)?$/.test(game) ? 16 : needed
  if (java < least) return true
  return java > 8 && needed === 8 && isBefore(game, loader === 'forge' ? 13 : 6)
}
