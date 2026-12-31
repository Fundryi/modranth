import { optionKey } from '../../loader/src/settings.ts'
import type { Item } from './content.ts'

export interface Mod {
  file: string
  hash?: string | null
  project: string | null
  title: string
  on: boolean
  needs: number[]
}

export interface Search {
  mods: Mod[]
  crashed: number[]
  suspects: number[]
  on: number[]
  out?: number[]
  round: number
  worked: boolean
  crashes?: number
  check?: 'without' | 'with'
  pack?: string
  changed?: boolean
  end: 'found' | 'none' | 'never' | 'gone' | 'unclear' | 'changed' | null
  back: number[] | null
  by?: 'ai'
  key?: number
  log?: string
  place?: unknown
  isDone?: boolean
}

export const FINDER = 'crash-finder'
export const SEARCHES = 'kept.search'
export const searchKey = (instance: string) => `${SEARCHES}.${instance}`

const switching = new Set<string>()

export const isSwitching = (instance: string): boolean => switching.has(instance)

export function holdSwitches(instance: string): (() => void) | null {
  if (switching.has(instance)) return null
  switching.add(instance)
  return () => switching.delete(instance)
}

type Listed = Pick<Item, 'file_name' | 'enabled' | 'project' | 'project_type'> & { hash?: string | null }

export function asSearch(stored: Search | null): Search | null {
  if (![stored?.mods, stored?.suspects, stored?.on, stored?.crashed].every(Array.isArray) || !stored) return null
  const isOver = stored.end ? stored.by === 'ai' : stored.pack === undefined
  return isOver ? { ...stored, back: stored.back ?? [] } : stored
}

export function isSearching(instance: string): boolean {
  if (isSwitching(instance)) return true
  try {
    const search = asSearch(JSON.parse(localStorage.getItem(optionKey(FINDER, searchKey(instance))) ?? 'null') as Search | null)
    return search !== null && !search.isDone
  } catch {
    return false
  }
}

const fileOf = (item: Listed) => item.file_name.replace(/\.disabled$/i, '')
const isMod = (item: Listed) => item.project_type === 'mod'
const packOf = (items: Listed[]) => items.map(fileOf).sort().join('\n')
const without = (all: number[], some: Iterable<number>) => {
  const out = new Set(some)
  return all.filter((i) => !out.has(i))
}

const ROUNDS_BEFORE_ALL_OFF = 2

const started = (search: Search) => search.mods.flatMap((mod, i) => (mod.on ? [i] : []))

const turnedOff = (search: Search): Set<number> => new Set([...(search.out ?? started(search)), ...without(started(search), search.on)])

export const switched = (search: Search): Search => ({ ...search, out: [] })

export function hasModsOff(instance: string): boolean {
  if (isSwitching(instance)) return true
  try {
    const search = asSearch(JSON.parse(localStorage.getItem(optionKey(FINDER, searchKey(instance))) ?? 'null') as Search | null)
    return !!search && !search.isDone && turnedOff(search).size > 0
  } catch {
    return false
  }
}

function withoutUsersOff(search: Search, there: Map<number, Listed>): Search {
  const off = turnedOff(search)
  const users = new Set(search.on.filter((i) => there.get(i)?.enabled === false && !off.has(i)))
  const others = (all: number[]) => without(all, users)
  return users.size ? { ...search, mods: search.mods.map((mod, i) => (users.has(i) ? { ...mod, on: false } : mod)), crashed: others(search.crashed), suspects: others(search.suspects), on: others(search.on) } : search
}

function withNeeds(mods: Mod[], from: Iterable<number>): Set<number> {
  const all = new Set(from)
  for (const i of all) for (const need of mods[i]?.needs ?? []) all.add(need)
  return all
}

function half(mods: Mod[], suspects: number[]): number[] | null {
  const open = new Set(suspects)
  const groups = suspects.map((i) => [...withNeeds(mods, [i])].filter((need) => open.has(need))).sort((a, b) => b.length - a.length)
  const most = Math.ceil(suspects.length / 2)
  const picked = new Set<number>()
  for (const group of groups) {
    const added = group.filter((i) => !picked.has(i))
    if (group.length < suspects.length && picked.size + added.length <= most) for (const i of added) picked.add(i)
  }
  const larger = groups.filter((group) => group.length > most && group.length < suspects.length).at(-1)
  if (larger && suspects.length - larger.length > picked.size) return larger
  return picked.size ? [...picked] : null
}

const checkWithout = (search: Search): Search => ({ ...search, check: 'without', round: search.round + 1, on: without(started(search), [...search.suspects, ...dependents(search)]) })
const ENOUGH_CRASHES = 2
const needsSecondCheck = (search: Search) => !!search.changed || (search.crashes ?? 0) < ENOUGH_CRASHES || dependents(search).length > 0

function next(search: Search): Search {
  const { mods, crashed, suspects, worked } = search
  if (!suspects.length) return { ...search, end: 'gone' }
  const rest = without(crashed, suspects)
  const part = !worked && search.round === ROUNDS_BEFORE_ALL_OFF ? null : half(mods, suspects)
  if (!part && worked && search.crashes) return checkWithout(search)
  if (!part && worked) return { ...search, round: search.round + 1, on: started(search) }
  const known = new Set(crashed)
  return { ...search, round: search.round + 1, on: [...withNeeds(mods, [...rest, ...(part ?? [])])].filter((i) => known.has(i)) }
}

export function begin<T extends Listed>(items: T[], needs: (item: T, other: T) => boolean, staysOn: T[] = []): Search {
  const mods = items.map((item) => ({
    file: fileOf(item),
    ...(item.hash && { hash: item.hash }),
    project: item.project?.id ?? null,
    title: item.project?.title ?? fileOf(item),
    on: item.enabled,
    needs: item.enabled ? items.flatMap((other, i) => (other !== item && other.enabled && needs(item, other) ? [i] : [])) : [],
  }))
  const all = mods.flatMap((mod, i) => (mod.on ? [i] : []))
  const kept = withNeeds(mods, all.filter((i) => staysOn.some((item) => needs(item, items[i] as T))))
  const pack = packOf([...items.filter((item) => item.enabled), ...staysOn])
  return next({ mods, crashed: all, suspects: without(all, kept), on: all, out: [], round: 0, worked: false, pack, end: null, back: null })
}

export function answer(asked: Search, crashes: boolean, items: Listed[]): Search {
  const there = find(asked, items)
  const before = withoutUsersOff(asked, there)
  const own = new Set(started(before).map((i) => there.get(i)))
  const pack = packOf(items.filter((item) => isMod(item) && (item.enabled || own.has(item))))
  const isNew = before.pack !== pack
  const search = { ...before, out: [...turnedOff(before)], pack, changed: before.changed || isNew }
  const present = (all: number[]) => all.filter((i) => there.has(i))
  if (search.check) {
    const now = { ...search, crashed: present(search.crashed), suspects: present(search.suspects) }
    if (!now.suspects.length) return { ...now, end: 'gone' }
    if (isNew) return checkWithout(now)
    if (crashes !== (search.check === 'with')) return { ...now, end: search.changed ? 'changed' : 'unclear' }
    if (search.check === 'without' && needsSecondCheck(now)) return { ...now, check: 'with', round: search.round + 1, on: now.crashed }
    return { ...now, end: 'found' }
  }
  const suspects = crashes ? search.suspects.filter((i) => search.on.includes(i)) : without(search.suspects, search.on)
  if (!suspects.length) return { ...search, suspects, end: search.changed ? 'changed' : crashes ? 'none' : 'never' }
  return next({ ...search, crashed: present(crashes ? search.on : search.crashed), suspects: present(suspects), worked: search.worked || !crashes, crashes: (search.crashes ?? 0) + (crashes ? 1 : 0) })
}

export function find<T extends Listed>(search: Search, all: T[]): Map<number, T> {
  const items = all.filter(isMod)
  const files = new Map(items.map((item) => [fileOf(item), item]))
  let renamed: T[] | null = null
  const updatedOf = ({ project, hash }: Mod): T | undefined => {
    if (!renamed) {
      const known = new Set(search.mods.map((mod) => mod.file))
      renamed = items.filter((item) => item.project && !known.has(fileOf(item)))
    }
    const at = renamed.findIndex((item) => item.project?.id === project && !(hash && item.hash === hash))
    return at < 0 ? undefined : renamed.splice(at, 1)[0]
  }
  const found = new Map<number, T>()
  search.mods.forEach((mod, i) => {
    const same = files.get(mod.file)
    const isOther = !!mod.hash && !!same?.hash && mod.hash !== same.hash && (!mod.project || mod.project !== same.project?.id)
    const item = (isOther ? undefined : same) ?? (mod.project ? updatedOf(mod) : undefined)
    if (item) found.set(i, item)
  })
  return found
}

export function withoutSearch<T extends Listed>(search: Search | null, items: T[]): T[] {
  if (!search || search.isDone) return items
  const off = turnedOff(search)
  const known = new Map([...find(search, items)].flatMap(([i, item]) => (off.has(i) ? [[item, search.mods[i]?.on] as const] : [])))
  return items.map((item) => ({ ...item, enabled: known.get(item) ?? item.enabled }))
}

export function changes<T extends Listed>(search: Search, items: T[], there = find(search, items)): { on: T[]; off: T[] } {
  if (search.isDone) return { on: [], off: [] }
  const all = started(search)
  const off = turnedOff(search)
  const on = new Set(search.back ? without(all, search.back) : search.on)
  const wrong = (wanted: boolean) =>
    all.flatMap((i) => {
      const item = there.get(i)
      return item && on.has(i) === wanted && item.enabled !== wanted && (!wanted || off.has(i)) ? [item] : []
    })
  return { on: wrong(true), off: wrong(false) }
}

export function isHalfOff(instance: string, items: Listed[]): boolean {
  try {
    const search = asSearch(JSON.parse(localStorage.getItem(optionKey(FINDER, searchKey(instance))) ?? 'null') as Search | null)
    return !!search && changes({ ...search, back: search.back ?? [] }, items).on.length > 0
  } catch {
    return false
  }
}

export const missing = (search: Search, items: Listed[], there = find(search, items)): Mod[] => started(search).flatMap((i) => (there.has(i) ? [] : (search.mods[i] ?? [])))

export const CHECKS = 1

export const roundsFor = (suspects: number) => Math.max(1, Math.ceil(Math.log2(suspects)))

export const allOn = ({ suspects, on, check }: Search): boolean => !check && suspects.every((i) => on.includes(i))
export const allOff = ({ suspects, on, worked, check }: Search): boolean => !check && !worked && !suspects.some((i) => on.includes(i))

export function roundsOf(search: Search): number {
  const { round, suspects, check, worked, crashes } = search
  if (check) return round + (check === 'without' && needsSecondCheck(search) ? 1 : 0)
  const left = allOn(search) ? 0 : roundsFor(suspects.length) - (allOff(search) && suspects.length > 1 ? 0 : 1)
  return round + Math.max(left, worked || crashes ? 0 : 1) + CHECKS
}

export function dependents(search: Search): number[] {
  const { mods, suspects } = search
  return without(started(search), suspects).filter((i) => {
    const needed = withNeeds(mods, [i])
    return suspects.some((suspect) => needed.has(suspect))
  })
}

export const othersWereOn = (search: Search) => without(search.crashed, withNeeds(search.mods, search.suspects)).length > 0
