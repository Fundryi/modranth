import { optionKey } from '../loader/src/settings.ts'
import { Refusal, type Change } from './api.ts'
import { keep, MODULE, readStored, type App } from './app.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'

export interface Mod {
  file: string | null
  name: string
  project: string | null
  version: string | null
  versionId: string | null
  enabled: boolean
}

export interface Entry {
  was: Mod | null
  now: Mod | null
  or?: Mod | null
  beside?: string[]
}

export type State = 'back' | 'ours' | 'users'

interface Kept {
  name: string
  entries: Entry[]
}

const KEY = 'kept.ai.'

export const asMod = (item: Listed): Mod => ({ file: fileOf(item.file_path), name: nameOf(item), project: item.project?.id ?? null, version: versionOf(item), versionId: item.version?.id ?? null, enabled: item.enabled })

const sameProject = (a: Mod, b: Mod) => a.project !== null && a.project === b.project

export function isSame(a: Mod | null, b: Mod | null): boolean {
  if (!a || !b) return a === b
  const sameVersion = a.versionId && b.versionId ? a.versionId === b.versionId : a.file === b.file
  return a.enabled === b.enabled && sameVersion && (a.file && b.file ? a.file === b.file : sameProject(a, b))
}

export function stateOf({ was, now, or }: Entry, mod: Mod | null): State {
  if (isSame(mod, was)) return 'back'
  return isSame(mod, now) || (or !== undefined && isSame(mod, or)) ? 'ours' : 'users'
}

export function locate(entries: Entry[], mods: Mod[]): Array<Mod | null> {
  const free = new Set(mods)
  const take = (test: (mod: Mod) => boolean): Mod | null => {
    const mod = [...free].find(test) ?? null
    if (mod) free.delete(mod)
    return mod
  }
  const known = ({ was, now, or }: Entry) => [now, or, was].filter((mod) => !!mod)
  const byFile = entries.map((entry) => known(entry).reduce<Mod | null>((found, { file }) => found ?? (file ? take((mod) => mod.file === file) : null), null))
  return entries.map((entry, i) => {
    const own = (mod: Mod) => !entry.beside?.includes(mod.file ?? '') && known(entry).some((one) => sameProject(one, mod))
    return byFile[i] ?? take((mod) => own(mod) && mod.versionId === entry.now?.versionId) ?? take(own)
  })
}

export function expect(entries: Entry[], mods: Mod[], target: Mod | null, next: Mod | null): Entry[] {
  const found = locate(entries, mods)
  const gone = entries.filter(({ was }, i) => !target && !found[i] && was && next && sameProject(was, next))
  const at = target ? found.indexOf(target) : entries.indexOf(gone.find(({ was }) => was?.versionId === next?.versionId) ?? gone[0] as Entry)
  const before = entries[at]
  const ours = before && stateOf(before, target) === 'ours'
  const subject = target ?? next
  const beside = mods.flatMap((mod) => (mod !== target && mod.file && subject && sameProject(mod, subject) ? [mod.file] : []))
  return [...entries.filter((_, i) => i !== at), { was: ours ? before.was : target, now: next, or: target, ...(beside.length && { beside }) }]
}

export function settle(entries: Entry[], mods: Mod[]): Entry[] {
  const found = locate(entries, mods)
  const back = entries.map((entry, i) => stateOf(entry, found[i] ?? null) === 'back')
  return entries.flatMap((entry, i) => {
    if (back[i]) return []
    const mod = found[i] ?? null
    const { was, now } = entry
    const subject = was ?? now
    const twins = found.flatMap((one, at) => (back[at] && one?.file && subject && sameProject(one, subject) ? [one.file] : []))
    const beside = [...new Set([...(entry.beside ?? []), ...twins])]
    return [{ was, ...(stateOf(entry, mod) === 'ours' ? { now: mod } : { now, ...('or' in entry && { or: entry.or }) }), ...(beside.length && { beside }) }]
  })
}

const read = (app: Pick<App, 'store'>, id: string): Kept | null => {
  const kept = readStored<Kept>(app.store, MODULE, KEY + id)
  return Array.isArray(kept?.entries) ? kept : null
}

export const entriesOf = (app: App, id: string): Entry[] => read(app, id)?.entries ?? []

export function write(app: App, { id, name }: Pick<AppInstance, 'id' | 'name'>, entries: Entry[]): void {
  if (!keep(app.store, MODULE, KEY + id, entries.length ? { name, entries } : null)) {
    throw new Refusal('APP_ERROR', 'What was there before cannot be saved, so it could not be put back later. It was left alone.')
  }
  app.told()
}

export function listChanges(app: Pick<App, 'win' | 'store'>): Change[] {
  const start = optionKey(MODULE, KEY)
  try {
    return Object.keys(app.win.localStorage).filter((key) => key.startsWith(start)).flatMap((key) => {
      const instance = key.slice(start.length)
      const kept = read(app, instance)
      return kept?.entries.length ? [{ instance, name: kept.name, count: kept.entries.length }] : []
    })
  } catch {
    return []
  }
}
