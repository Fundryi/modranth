export interface Picks {
  included: string[]
  excluded: string[]
}

export interface Entry {
  path: string
  type?: string
  disabled?: boolean
  defaultSelected?: boolean
}

export interface Side extends Picks {
  version: string
  seen: string[]
  projects: Record<string, string>
  mods: string[]
}

export interface Move {
  from: string
  to: string | null
}

export const topOf = (path: string): string => path.split('/', 1)[0] ?? path

export const logical = (path: string): string => path.replaceAll('\\', '/').replace(/(?:\.disabled)+$/, '')

export function isPicked({ included, excluded }: Picks, path: string): boolean {
  const on = new Set(included)
  const off = new Set(excluded)
  for (let at = path; at; at = at.slice(0, Math.max(0, at.lastIndexOf('/')))) {
    if (off.has(at)) return false
    if (on.has(at)) return true
  }
  return false
}

export function withPick(picks: Picks, path: string, on: boolean): Picks {
  const outside = (other: string) => other !== path && !other.startsWith(`${path}/`)
  const next = { included: picks.included.filter(outside), excluded: picks.excluded.filter(outside) }
  if (isPicked(next, path) !== on) next[on ? 'included' : 'excluded'].push(path)
  return next
}

export function samePicks(a: Picks, b: Picks): boolean {
  const alike = (one: string[], two: string[]) => one.length === two.length && new Set([...one, ...two]).size === new Set(one).size
  return alike(a.included, b.included) && alike(a.excluded, b.excluded)
}

export function picksAgain(side: Side, top: Entry[]): Picks {
  const here = new Set(top.map(({ path }) => path))
  const seen = new Set(side.seen)
  const stays = (path: string) => here.has(topOf(path))
  const fresh = top.filter(({ path, disabled, defaultSelected }) => !seen.has(path) && !disabled && defaultSelected)
  return { included: [...side.included.filter(stays), ...fresh.map(({ path }) => path)], excluded: side.excluded.filter(stays) }
}

export function withMoves(picks: Picks, moves: Move[]): Picks {
  let next = picks
  for (const { from, to } of moves) {
    const on = next.included.includes(from)
    if (!on && !next.excluded.includes(from)) continue
    next = { included: next.included.filter((path) => path !== from), excluded: next.excluded.filter((path) => path !== from) }
    if (to) next = withPick(next, to, on)
  }
  return next
}
