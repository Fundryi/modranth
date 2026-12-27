import type { Item } from './content.ts'

export interface Mod {
  file: string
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
  round: number
  worked: boolean
  seen?: boolean
  end: 'found' | 'none' | 'never' | 'gone' | null
  back: number[] | null
  by?: 'ai'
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

type Listed = Pick<Item, 'file_name' | 'enabled' | 'project'>

export function asSearch(stored: Search | null): Search | null {
  if (![stored?.mods, stored?.suspects, stored?.on, stored?.crashed].every(Array.isArray) || !stored) return null
  return { ...stored, seen: stored.seen ?? (stored.crashed.length < started(stored).length || (stored.round > 1 && !stored.worked)) }
}

const fileOf = (item: Listed) => item.file_name.replace(/\.disabled$/i, '')
const without = (all: number[], some: Iterable<number>) => {
  const out = new Set(some)
  return all.filter((i) => !out.has(i))
}

const ROUNDS_BEFORE_ALL_OFF = 2

const started = (search: Search) => search.mods.flatMap((mod, i) => (mod.on ? [i] : []))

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

function next(search: Search): Search {
  const { mods, crashed, suspects, worked } = search
  if (!suspects.length) return { ...search, end: 'gone' }
  const rest = without(crashed, suspects)
  const part = !worked && search.round === ROUNDS_BEFORE_ALL_OFF ? null : half(mods, suspects)
  if (!part && worked && search.seen) return { ...search, end: 'found' }
  if (!part && worked) return { ...search, round: search.round + 1, on: started(search) }
  const known = new Set(crashed)
  return { ...search, round: search.round + 1, on: [...withNeeds(mods, [...rest, ...(part ?? [])])].filter((i) => known.has(i)) }
}

export function begin<T extends Listed>(items: T[], needs: (item: T, other: T) => boolean, staysOn: T[] = []): Search {
  const mods = items.map((item) => ({
    file: fileOf(item),
    project: item.project?.id ?? null,
    title: item.project?.title ?? fileOf(item),
    on: item.enabled,
    needs: item.enabled ? items.flatMap((other, i) => (other !== item && other.enabled && needs(item, other) ? [i] : [])) : [],
  }))
  const all = mods.flatMap((mod, i) => (mod.on ? [i] : []))
  const kept = withNeeds(mods, all.filter((i) => staysOn.some((item) => needs(item, items[i] as T))))
  return next({ mods, crashed: all, suspects: without(all, kept), on: all, round: 0, worked: false, end: null, back: null })
}

export function answer(search: Search, crashes: boolean, items: Listed[]): Search {
  const suspects = crashes ? search.suspects.filter((i) => search.on.includes(i)) : without(search.suspects, search.on)
  if (!suspects.length) return { ...search, suspects, end: crashes ? 'none' : 'never' }
  const there = find(search, items)
  return next({ ...search, crashed: (crashes ? search.on : search.crashed).filter((i) => there.has(i)), suspects: suspects.filter((i) => there.has(i)), worked: search.worked || !crashes, seen: search.seen || crashes })
}

export function find<T extends Listed>(search: Search, items: T[]): Map<number, T> {
  const files = new Map(items.map((item) => [fileOf(item), item]))
  let renamed: T[] | null = null
  const renamedOf = (project: string): T | undefined => {
    if (!renamed) {
      const known = new Set(search.mods.map((mod) => mod.file))
      renamed = items.filter((item) => item.project && !known.has(fileOf(item)))
    }
    const at = renamed.findIndex((item) => item.project?.id === project)
    return at < 0 ? undefined : renamed.splice(at, 1)[0]
  }
  const found = new Map<number, T>()
  search.mods.forEach((mod, i) => {
    const item = files.get(mod.file) ?? (mod.project ? renamedOf(mod.project) : undefined)
    if (item) found.set(i, item)
  })
  return found
}

export function withoutSearch<T extends Listed>(search: Search | null, items: T[]): T[] {
  if (!search || search.isDone) return items
  const known = new Map([...find(search, items)].map(([i, item]) => [item, search.mods[i]?.on]))
  return items.map((item) => ({ ...item, enabled: known.get(item) ?? item.enabled }))
}

export function changes<T extends Listed>(search: Search, items: T[], there = find(search, items)): { on: T[]; off: T[] } {
  if (search.isDone) return { on: [], off: [] }
  const all = started(search)
  const on = new Set(search.back ? without(all, search.back) : search.on)
  const wrong = (wanted: boolean) =>
    all.flatMap((i) => {
      const item = there.get(i)
      return item && on.has(i) === wanted && item.enabled !== wanted ? [item] : []
    })
  return { on: wrong(true), off: wrong(false) }
}

export const missing = (search: Search, items: Listed[], there = find(search, items)): Mod[] => started(search).flatMap((i) => (there.has(i) ? [] : (search.mods[i] ?? [])))

export const roundsFor = (suspects: number) => Math.max(1, Math.ceil(Math.log2(suspects)))

export const allOn = ({ suspects, on }: Search): boolean => suspects.every((i) => on.includes(i))
export const allOff = ({ suspects, on, worked }: Search): boolean => !worked && !suspects.some((i) => on.includes(i))

export const roundsOf = (search: Search): number => search.round + (allOn(search) ? 0 : roundsFor(search.suspects.length) - (allOff(search) && search.suspects.length > 1 ? 0 : 1))

export function dependents(search: Search): number[] {
  const { mods, suspects } = search
  return without(started(search), suspects).filter((i) => {
    const needed = withNeeds(mods, [i])
    return suspects.some((suspect) => needed.has(suspect))
  })
}

export const othersWereOn = (search: Search) => without(search.crashed, withNeeds(search.mods, search.suspects)).length > 0
