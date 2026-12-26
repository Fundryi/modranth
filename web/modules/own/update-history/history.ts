import type { Item, Selection } from '../../shared/content.ts'

export interface Mod {
  project: string
  title: string
  from: { id: string; number: string }
  to: { id: string; number: string | null }
}

export interface Entry {
  at: number
  back?: boolean
  mods: Mod[]
}

export interface History {
  closed?: number
  entries: Entry[]
}

export type Histories = Record<string, History>

export type State = 'can' | 'back' | 'gone' | 'twice' | 'frozen' | 'fixed'

const PER_INSTANCE = 10
const INSTANCES = 20
const MODS = 4000
const WAITS_MS = 60 * 60 * 1000

const waits = (mod: Mod) => mod.to.number === null
const isLate = (entry: Entry, now: number) => now - entry.at > WAITS_MS

export function begin(entries: Entry[], items: Item[], selections: Selection[], at: number, back: boolean): Entry[] {
  const mods = new Map<string, Mod>()
  for (const { id, projectId, version } of selections) {
    const item = items.find((entry) => entry.id === id) ?? items.find((entry) => entry.project?.id === projectId)
    if (!item?.project || !item.version || item.locked || item.version.id === version.id || mods.has(item.project.id)) continue
    mods.set(item.project.id, { project: item.project.id, title: item.project.title, from: { id: item.version.id, number: item.version.version_number }, to: { id: version.id, number: null } })
  }
  if (!mods.size) return entries
  const older = entries.map((entry) => ({ ...entry, mods: entry.mods.filter((mod) => !waits(mod) || !mods.has(mod.project)) })).filter((entry) => entry.mods.length)
  return [{ at, ...(back && { back }), mods: [...mods.values()] }, ...older]
}

export function confirm(entries: Entry[], items: Item[], now: number): Entry[] {
  if (!entries.some((entry) => entry.mods.some(waits))) return entries
  const installed = new Map(items.flatMap((item) => (item.project && item.version ? [[`${item.project.id} ${item.version.id}`, item.version.version_number] as const] : [])))
  let changed = false
  const next = entries.map((entry) => ({
    ...entry,
    mods: entry.mods.flatMap((mod) => {
      const late = isLate(entry, now)
      const number = installed.get(`${mod.project} ${mod.to.id}`)
      if (!waits(mod) || (!late && number === undefined)) return [mod]
      changed = true
      return late || number === undefined ? [] : [{ ...mod, to: { ...mod.to, number } }]
    }),
  }))
  return changed ? next.filter((entry) => entry.mods.length) : entries
}

export function happened(entries: Entry[]): Entry[] {
  return entries.map((entry) => ({ ...entry, mods: entry.mods.filter((mod) => !waits(mod)) })).filter((entry) => entry.mods.length)
}

export function trim(all: Histories, now: number): Histories {
  const newest = Object.entries(all)
    .flatMap(([id, { entries }]) => entries.map((entry) => ({ id, entry })))
    .sort((a, b) => b.entry.at - a.entry.at)
  const kept: Histories = {}
  const counts = new Map<string, number>()
  let mods = 0
  for (const { id, entry } of newest) {
    const real = entry.mods.filter((mod) => !waits(mod)).length
    if (!real && isLate(entry, now)) continue
    if (real) {
      const count = counts.get(id) ?? 0
      if (count === PER_INSTANCE || (!count && counts.size === INSTANCES)) continue
      mods += real
      if (mods > MODS) continue
      counts.set(id, count + 1)
    }
    kept[id] ??= { ...all[id], entries: [] }
    kept[id].entries.push(entry)
  }
  return kept
}

export function stateOf(mod: Mod, installed: Item[], changeable: (item: Item) => boolean): State {
  const [item, second] = installed
  if (!item) return 'gone'
  if (second) return 'twice'
  if (item.version?.id === mod.from.id) return 'back'
  if (item.locked) return 'frozen'
  return item.version && changeable(item) ? 'can' : 'fixed'
}
