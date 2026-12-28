import { optionKey } from '../loader/src/settings.ts'
import { Refusal, type Change } from './api.ts'
import { keep, MODULE, readStored, type App } from './app.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'
import { plainValue } from './options.ts'

export interface Mod {
  file: string | null
  name: string
  project: string | null
  version: string | null
  versionId: string | null
  enabled: boolean
  hash?: string | null
  copy?: string
}

type Twin = Pick<Mod, 'file' | 'project' | 'hash'>

export interface Entry {
  was: Mod | null
  now: Mod | null
  or?: Mod | null
  beside?: Array<Twin | string>
  brings?: string[]
  by?: string | null
}

export type State = 'back' | 'ours' | 'users'

export interface Value {
  was: unknown
  now: string
  or?: string
  job?: string
  pack?: string | null
  shared?: boolean
  left?: string | null
  before?: { was: string | null; left: string | null }
}

export type Values = Record<string, Value>

interface Kept {
  name: string
  entries: Entry[]
  values?: Values
}

export const OPTION = 'option:'
export const OPTIONS_NOTE = 'options'
const KEY = 'kept.ai.'
export const USERS = 'The user has changed it since, so it is left as it is.'

export const asMod = (item: Listed): Mod => ({ file: fileOf(item.file_path), name: nameOf(item), project: item.project?.id ?? null, version: versionOf(item), versionId: item.version?.id ?? null, enabled: item.enabled, hash: item.hash ?? null })

const asTwin = ({ file, project, hash }: Mod): Twin => ({ file, project, hash })

const isReturning = (was: Mod, next: Mod) => (was.project !== null && was.project === next.project) || (!!was.hash && was.hash === next.hash)

export const isSameContent = (a: Mod, b: Mod): boolean => (a.hash && b.hash ? a.hash === b.hash : a.versionId && b.versionId ? a.versionId === b.versionId : a.file === b.file)

export const isSame = (a: Mod | null, b: Mod | null): boolean => (a && b ? a.enabled === b.enabled && isSameContent(a, b) : a === b)

export function stateOf({ was, now, or }: Entry, mod: Mod | null): State {
  if (isSame(mod, was)) return 'back'
  const isIt = (one: Mod | null) => isSame(mod, one) && (!mod || !one?.file || mod.file === one.file)
  return isIt(now) || (or !== undefined && isIt(or)) ? 'ours' : 'users'
}

const twinOf = (one: Mod): ((other: Mod | Twin) => boolean) => (other) => (!!one.hash && one.hash === other.hash) || (one.project !== null && one.project === other.project)

const besideOf = (entry: Entry): Twin[] => (entry.beside ?? []).map((one) => (typeof one === 'string' ? { file: one, project: (entry.was ?? entry.now)?.project ?? null, hash: null } : one))

export function locate(entries: Entry[], mods: Mod[]): Array<Mod | null> {
  const free = new Set(mods)
  const found = entries.map((): Mod | null => null)
  const files = new Set(mods.map(({ file }) => file))
  const known = ({ was, now, or }: Entry) => [now, or, was].filter((mod) => !!mod)
  const each = (pick: (entry: Entry) => Mod | undefined) => {
    for (const [i, entry] of entries.entries()) {
      const mod = found[i] ? undefined : pick(entry)
      if (!mod) continue
      found[i] = mod
      free.delete(mod)
    }
  }
  const isElsewhere = (entry: Entry, file: string | null) => files.has(file) || entries.some((one, i) => one !== entry && found[i] && known(one).some((mod) => mod.file === file))
  const strange = (entry: Entry, test: (mod: Mod | Twin) => boolean): Mod | undefined => {
    const beside = besideOf(entry).filter((one) => test({ ...one, hash: one.hash ?? entry.was?.hash ?? null }))
    const all = [...free].filter((mod) => test(mod) && !beside.some(({ file }) => file === mod.file))
    return all.length > beside.filter(({ file }) => !isElsewhere(entry, file)).length ? all[0] : undefined
  }
  each(({ now }) => (now ? [...free].find((mod) => (now.file ? mod.file === now.file : !!now.hash) && isSameContent(mod, now)) : undefined))
  for (const part of ['now', 'or', 'was'] as const) each((entry) => {
    const one = entry[part]
    return one?.file ? [...free].find((mod) => mod.file === one.file && (part === 'now' || isSameContent(mod, one) || twinOf(one)(mod))) : undefined
  })
  each((entry) => strange(entry, (mod) => !!mod.hash && known(entry).some((one) => one.hash === mod.hash)))
  each((entry) => (entry.now?.versionId ? strange(entry, (mod) => 'versionId' in mod ? mod.versionId === entry.now?.versionId : mod.project === entry.now?.project) : undefined))
  each((entry) => strange(entry, (mod) => mod.project !== null && known(entry).some((one) => one.project === mod.project)))
  return found
}

export function expect(entries: Entry[], mods: Mod[], target: Mod | null, next: Mod | null): Entry[] {
  const found = locate(entries, mods)
  const gone = entries.filter(({ was }, i) => !target && !found[i] && was && next && isReturning(was, next))
  const at = target ? found.indexOf(target) : entries.indexOf(gone.find(({ was }) => was && next && isSameContent(was, next)) ?? gone[0] as Entry)
  const before = entries[at]
  const ours = before && stateOf(before, target) === 'ours'
  const subject = target ?? next
  const beside = mods.flatMap((mod) => (mod !== target && mod.file && subject && twinOf(subject)(mod) ? [asTwin(mod)] : []))
  return [...entries.filter((_, i) => i !== at), { was: ours ? before.was : target, now: next, or: target, ...(beside.length && { beside }), ...(ours && before.by !== undefined && { by: before.by }) }]
}

export function adopt(entries: Entry[], mods: Mod[]): Entry[] {
  const found = locate(entries, mods)
  const free = new Set(mods.filter((mod) => !found.includes(mod)))
  return entries.flatMap((entry, i): Entry[] => {
    const { brings, ...rest } = entry
    const mod = found[i]
    if (brings === undefined || !entry.now || !mod || !isSameContent(mod, entry.now)) return [entry]
    const by = entry.now.project
    const along = [...free].filter(({ project }) => !!project && brings.includes(project))
    for (const one of along) free.delete(one)
    return [rest, ...along.map((one) => ({ was: null, now: one, by }))]
  })
}

export function settle(entries: Entry[], mods: Mod[]): Entry[] {
  const found = locate(entries, mods)
  const back = entries.map((entry, i) => stateOf(entry, found[i] ?? null) === 'back')
  return entries.flatMap((entry, i) => {
    if (back[i]) return []
    const mod = found[i] ?? null
    const { was, now, or, beside: _, ...rest } = entry
    const subject = was ?? now
    const known = besideOf(entry)
    const twins = found.flatMap((one, at) => (back[at] && one?.file && subject && twinOf(subject)(one) && !known.some(({ file }) => file === one.file) ? [asTwin(one)] : []))
    const beside = [...known, ...twins]
    return [{ was, ...(stateOf(entry, mod) === 'ours' ? { now: mod } : { now, ...(or !== undefined && { or }) }), ...(beside.length && { beside }), ...rest }]
  })
}

const read = (app: Pick<App, 'store'>, id: string): Kept | null => {
  const kept = readStored<Kept>(app.store, MODULE, KEY + id)
  return Array.isArray(kept?.entries) ? kept : null
}

export const entriesOf = (app: App, id: string): Entry[] => read(app, id)?.entries ?? []

export const valuesOf = (app: App, id: string): Values => read(app, id)?.values ?? {}

export const write = (app: App, instance: Pick<AppInstance, 'id' | 'name'>, entries: Entry[]) => save(app, instance, entries, valuesOf(app, instance.id))

export const writeValues = (app: App, instance: Pick<AppInstance, 'id' | 'name'>, values: Values) => save(app, instance, entriesOf(app, instance.id), values)

export const forget = (app: App, id: string) => save(app, { id, name: '' }, [], {})

function markCodes(length: number, codeAt: (i: number) => number): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < length; i++) {
    a = Math.imul(a ^ codeAt(i), 2654435761)
    b = Math.imul(b ^ codeAt(i), 1597334677)
  }
  return `${length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`
}

export function mark(value: unknown): string {
  const text = JSON.stringify(value)
  return markCodes(text.length, (i) => text.charCodeAt(i))
}

export const markBytes = (bytes: ArrayLike<number>): string => markCodes(bytes.length, (i) => bytes[i] ?? 0)

export const markOf = (key: string, value: unknown): string => mark(key.startsWith(OPTION) && typeof value === 'string' ? plainValue(value) : value)

export function stateOfValue(key: string, { was, now, or }: Value, current: unknown): State {
  const seen = markOf(key, current)
  return seen === markOf(key, was) ? 'back' : seen === now || seen === or ? 'ours' : 'users'
}

export function settleValue(values: Values, key: string, current: unknown): Values {
  const { [key]: value, ...others } = values
  if (!value) return values
  const state = stateOfValue(key, value, current)
  const { or: _, job: __, ...rest } = value
  return state === 'back' ? others : state === 'ours' ? { ...others, [key]: { ...rest, now: markOf(key, current) } } : values
}

export const isReturn = ({ was, now }: Value): boolean => now === mark(was)

export function expectValue(app: App, instance: AppInstance, key: string, current: unknown, next: unknown, job?: string): () => void {
  const values = valuesOf(app, instance.id)
  const before = values[key]
  const { was, pack } = before && stateOfValue(key, before, current) === 'ours' ? before : { was: current, pack: undefined }
  writeValues(app, instance, { ...values, [key]: { was, now: markOf(key, next), or: markOf(key, current), ...(pack !== undefined && { pack }), ...(job !== undefined && { job }) } })
  return () => {
    const { [key]: _, ...others } = valuesOf(app, instance.id)
    writeValues(app, instance, before ? { ...others, [key]: before } : others)
  }
}

export async function changeValue<T>(app: App, instance: AppInstance, key: string, current: T, next: T, work: (note: () => void) => Promise<unknown>, look: () => Promise<T>): Promise<void> {
  if (markOf(key, await look()) !== markOf(key, current)) throw new Refusal('REFUSED', 'It was changed by something else just now, so it was left as it is.')
  let undo: (() => void) | null = null
  try {
    await work(() => {
      undo = expectValue(app, instance, key, current, next)
    })
  } catch (e) {
    if (undo && markOf(key, await look()) !== markOf(key, next)) (undo as () => void)()
    throw e
  }
  writeValues(app, instance, settleValue(valuesOf(app, instance.id), key, await look()))
}

function save(app: App, { id, name }: Pick<AppInstance, 'id' | 'name'>, entries: Entry[], values: Values): void {
  const changed = Object.keys(values).length > 0
  if (!keep(app.store, MODULE, KEY + id, entries.length || changed ? { name, entries, ...(changed && { values }) } : null)) {
    throw new Refusal('APP_ERROR', 'What was there before cannot be saved, so it could not be put back later. It was left alone.')
  }
  app.told()
}

export function listCopies(app: Pick<App, 'win' | 'store'>): string[] {
  const start = optionKey(MODULE, KEY)
  return Object.keys(app.win.localStorage).filter((key) => key.startsWith(start)).flatMap((key) => {
    const kept = read(app, key.slice(start.length))
    if (!kept) throw new Refusal('APP_ERROR', 'What is kept for "Put back" cannot be read.')
    return kept.entries.flatMap(({ was }) => was?.copy ?? [])
  })
}

export function listChanges(app: Pick<App, 'win' | 'store'>): Change[] {
  const start = optionKey(MODULE, KEY)
  try {
    return Object.keys(app.win.localStorage).filter((key) => key.startsWith(start)).flatMap((key) => {
      const instance = key.slice(start.length)
      const kept = read(app, instance)
      const count = kept ? kept.entries.length + Object.keys(kept.values ?? {}).length : 0
      return kept && count ? [{ instance, name: kept.name, count }] : []
    })
  } catch {
    return []
  }
}
