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

export function begin(entries: Entry[], items: Item[], selections: Selection[], at: number, back: boolean): Entry[] {
  const mods = new Map<string, Mod>()
  for (const { id, projectId, version } of selections) {
    const item = items.find((entry) => entry.id === id) ?? items.find((entry) => entry.project?.id === projectId)
    if (!item?.project || !item.version || item.locked || item.version.id === version.id || mods.has(item.project.id)) continue
    mods.set(item.project.id, { project: item.project.id, title: item.project.title, from: { id: item.version.id, number: item.version.version_number }, to: { id: version.id, number: null } })
  }
  if (!mods.size) return entries
  const older = entries.map((entry) => ({ ...entry, mods: entry.mods.filter((mod) => mod.to.number !== null || !mods.has(mod.project)) })).filter((entry) => entry.mods.length)
  return [{ at, ...(back && { back }), mods: [...mods.values()] }, ...older]
}

export function confirm(entries: Entry[], items: Item[]): Entry[] {
  if (!entries.some((entry) => entry.mods.some((mod) => mod.to.number === null))) return entries
  const installed = new Map(items.flatMap((item) => (item.project && item.version ? [[`${item.project.id} ${item.version.id}`, item.version.version_number] as const] : [])))
  let changed = false
  const next = entries.map((entry) => ({
    ...entry,
    mods: entry.mods.map((mod) => {
      const number = mod.to.number === null ? installed.get(`${mod.project} ${mod.to.id}`) : undefined
      if (number === undefined) return mod
      changed = true
      return { ...mod, to: { ...mod.to, number } }
    }),
  }))
  return changed ? next : entries
}

export function happened(entries: Entry[]): Entry[] {
  return entries.map((entry) => ({ ...entry, mods: entry.mods.filter((mod) => mod.to.number !== null) })).filter((entry) => entry.mods.length)
}

export function trim(all: Histories): Histories {
  const newest = Object.entries(all)
    .flatMap(([id, { entries }]) => entries.slice(0, PER_INSTANCE).map((entry) => ({ id, entry })))
    .sort((a, b) => b.entry.at - a.entry.at)
  const kept: Histories = {}
  let mods = 0
  for (const { id, entry } of newest) {
    mods += entry.mods.length
    if (mods > MODS) break
    if (!kept[id] && Object.keys(kept).length === INSTANCES) continue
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
