import { optionKey } from '../loader/src/settings.ts'
import { Refusal, type Args, type Change } from './api.ts'
import { keep, MODULE, readStored, type App } from './app.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'
import { carryOver, plainValue } from './options.ts'

export interface Sharing {
  brought?: boolean
  here?: boolean
  with?: Array<{ id: string; version: string | null; locked?: boolean }>
  apart?: Array<{ id: string; had: boolean }>
}

export interface Mod {
  file: string | null
  name: string
  project: string | null
  version: string | null
  versionId: string | null
  enabled: boolean
  hash?: string | null
  copy?: string
  locked?: boolean
}

type Twin = Pick<Mod, 'file' | 'project' | 'hash'>

export interface Entry {
  was: Mod | null
  now: Mod | null
  or?: Mod | null
  beside?: Array<Twin | string>
  brings?: string[]
  by?: string | null
  shared?: Sharing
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

interface Bucket {
  entries: Entry[]
  values: Values
}

interface Step {
  id: number
  entries: Entry[]
  values?: Values
}

interface Steps {
  older?: boolean
  steps: Step[]
}

type Named = Pick<AppInstance, 'id' | 'name'>

export const OPTION = 'option:'
export const OPTIONS_NOTE = 'options'
const KEY = 'kept.ai.'
const STEPS = 'kept.steps.'
const MOST_OF_STEPS = 512 * 1024
const STEP = Symbol('step')
const EVERYTHING = 'everything'
export const USERS = 'The user has changed it since, so it is left as it is.'

export const asMod = (item: Listed): Mod => ({ file: fileOf(item.file_path), name: nameOf(item), project: item.project?.id ?? null, version: versionOf(item), versionId: item.version?.id ?? null, enabled: item.enabled, hash: item.hash ?? null, locked: !!item.locked })

const asTwin = ({ file, project, hash }: Mod): Twin => ({ file, project, hash })

const isReturning = (was: Mod, next: Mod) => (was.project !== null && was.project === next.project) || (!!was.hash && was.hash === next.hash)

export const isSameContent = (a: Mod, b: Mod): boolean => (a.hash && b.hash ? a.hash === b.hash : a.versionId && b.versionId ? a.versionId === b.versionId : a.file === b.file)

export const isSame = (a: Mod | null, b: Mod | null): boolean => (a && b ? a.enabled === b.enabled && isSameContent(a, b) : a === b)

export const isShareLost = ({ shared }: Entry): boolean => !!shared?.here || !!shared?.with

export function stateOf(entry: Entry, mod: Mod | null): State {
  const { was, now, or } = entry
  if (isSame(mod, was)) return mod && isShareLost(entry) ? 'ours' : 'back'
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
  return [...entries.filter((_, i) => i !== at), { was: ours ? before.was : target, now: next, or: target, ...(beside.length && { beside }), ...(ours && before.by !== undefined && { by: before.by }), ...(ours && before.shared && { shared: before.shared }) }]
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
    return [{ was, ...(stateOf(entry, mod) === 'ours' ? { now: mod, ...(mod && isShareLost(entry) && isSame(mod, was) && { or: null }) } : { now, ...(or !== undefined && { or }) }), ...(beside.length && { beside }), ...rest }]
  })
}

const read = (app: Pick<App, 'store'>, id: string): Kept | null => {
  const kept = readStored<Kept>(app.store, MODULE, KEY + id)
  return Array.isArray(kept?.entries) ? kept : null
}

const readSteps = (app: Pick<App, 'store'>, id: string): Steps => {
  const kept = readStored<Steps>(app.store, MODULE, STEPS + id)
  return Array.isArray(kept?.steps) && kept.steps.every((step) => Array.isArray(step?.entries)) ? kept : { steps: [] }
}

const idsOf = (app: Pick<App, 'win'>, kind: string): string[] => {
  const start = optionKey(MODULE, kind)
  return Object.keys(app.win.localStorage).filter((key) => key.startsWith(start)).map((key) => key.slice(start.length))
}

const isEmpty = ({ entries, values }: Pick<Step, 'entries' | 'values'>) => !entries.length && !Object.keys(values ?? {}).length

function joinOldest(app: App): boolean {
  const all = idsOf(app, STEPS).flatMap((id) => {
    const { steps } = readSteps(app, id)
    return steps[0] ? [{ id, steps, at: steps[0].id }] : []
  })
  const [oldest] = all.sort((a, b) => a.at - b.at)
  if (!oldest) return false
  const steps = oldest.steps.slice(1)
  return keep(app.store, MODULE, STEPS + oldest.id, steps.length ? { older: true, steps } : null)
}

function saveSteps(app: App, id: string, { older, steps }: Steps): void {
  const left = steps.filter((step) => !isEmpty(step))
  let isOlder = older
  while (left.length && !keep(app.store, MODULE, STEPS + id, { ...(isOlder && { older: true }), steps: left })) {
    left.shift()
    isOlder = true
  }
  if (!left.length) keep(app.store, MODULE, STEPS + id, null)
  const isTooMuch = () => idsOf(app, STEPS).reduce((sum, one) => sum + (app.store.get(optionKey(MODULE, STEPS + one))?.length ?? 0), 0) > MOST_OF_STEPS
  while (isTooMuch() && joinOldest(app));
  app.told()
}

function save(app: App, { id, name }: Named, { entries, values }: Bucket): void {
  const isChanged = Object.keys(values).length > 0
  const kept = entries.length || isChanged ? { name, entries, ...(isChanged && { values }) } : null
  while (!keep(app.store, MODULE, KEY + id, kept)) {
    if (!joinOldest(app)) throw new Refusal('APP_ERROR', 'What was there before cannot be saved, so it could not be put back later. It was left alone.')
  }
  app.told()
}

const bucketOf = (kept: Pick<Step, 'entries' | 'values'> | null | undefined): Bucket => ({ entries: kept?.entries ?? [], values: kept?.values ?? {} })

const lookInto = (app: App, id: string): Bucket => bucketOf(app.step === undefined ? read(app, id) : readSteps(app, id).steps.find((step) => step.id === app.step))

export const entriesOf = (app: App, id: string): Entry[] => lookInto(app, id).entries

export const valuesOf = (app: App, id: string): Values => lookInto(app, id).values

let noting: Args | null = null

const stepIn = (args: Args | null) => (args as { [STEP]?: number | typeof EVERYTHING } | null)?.[STEP]

const inStep = (step: number | null): Args | null => (step === null ? null : ({ [STEP]: step } as Args))

export const undoing = (args: Args, step: number | null): Args => ({ ...args, [STEP]: step ?? EVERYTHING })

export function noteFor(args: Args, note: () => void): void {
  noting = args
  try {
    note()
  } finally {
    noting = null
  }
}

function change(app: App, instance: Named, args: Args | null, edit: (bucket: Bucket, isStep: boolean) => Bucket): number | null {
  const { id } = instance
  const before = bucketOf(read(app, id))
  save(app, instance, edit(before, false))
  if (!args) return null
  const named = stepIn(args)
  if (named === EVERYTHING) {
    dropSteps(app, id)
    return null
  }
  const { older, steps } = readSteps(app, id)
  const step = named ?? Math.max(Date.now(), (steps.at(-1)?.id ?? 0) + 1)
  if (named === undefined && typeof args.until === 'number') Object.assign(args, { [STEP]: step })
  const own = steps.find((one) => one.id === step)
  const next = { id: step, ...edit(bucketOf(own), true) }
  saveSteps(app, id, { older: steps.length ? older : !isEmpty(before), steps: own ? steps.map((one) => (one === own ? next : one)) : [...steps, next] })
  return step
}

export const changeEntries = (app: App, instance: Named, args: Args, edit: (entries: Entry[]) => Entry[]): void => void change(app, instance, args, (bucket) => ({ ...bucket, entries: edit(bucket.entries) }))

function replace(app: App, instance: Named, bucket: Bucket): void {
  if (app.step === undefined) return save(app, instance, bucket)
  const { older, steps } = readSteps(app, instance.id)
  saveSteps(app, instance.id, { older, steps: steps.map((one) => (one.id === app.step ? { id: one.id, ...bucket } : one)) })
}

export const write = (app: App, instance: Named, entries: Entry[]) => replace(app, instance, { entries, values: valuesOf(app, instance.id) })

export function writeValues(app: App, instance: Named, values: Values): void {
  const before = valuesOf(app, instance.id)
  const options = values[OPTIONS_NOTE]
  if (app.step === undefined && noting && options?.before && options !== before[OPTIONS_NOTE]) {
    change(app, instance, noting, (bucket, isStep) => ({ ...bucket, values: isStep ? noteOptions(bucket.values, options) : values }))
    return
  }
  replace(app, instance, { entries: entriesOf(app, instance.id), values })
  if (app.step === undefined) followValues(app, instance.id, before, values)
}

function noteOptions(values: Values, options: Value): Values {
  const now = options.before?.left ?? null
  const own = values[OPTIONS_NOTE]
  const was = own ? carryOver({ was: own.was as string | null, left: own.left ?? null }, now) : now
  return { ...values, [OPTIONS_NOTE]: { ...options, was, before: { was, left: now } } }
}

function followValues(app: App, id: string, before: Values, after: Values): void {
  const { older, steps } = readSteps(app, id)
  let next = steps
  for (const [key, from] of Object.entries(before)) {
    const to = after[key]
    const step = next.filter(({ values }) => values?.[key]).at(-1)
    const own = step?.values?.[key]
    if (!step || !own || own.now !== from.now || JSON.stringify(from) === JSON.stringify(to)) continue
    const moved = follow(key, own, from, to)
    const { [key]: _, ...others } = step.values ?? {}
    next = next.map((one) => (one === step ? { ...step, values: moved ? { ...others, [key]: moved } : others } : one))
  }
  if (next !== steps) saveSteps(app, id, { older, steps: next })
}

function follow(key: string, own: Value, from: Value, to: Value | undefined): Value | null {
  if (to) return key === OPTIONS_NOTE && own.was === to.left ? null : { ...to, was: own.was }
  if (key !== OPTIONS_NOTE) return own
  const { before, ...rest } = own
  const next = before && from.was !== from.left ? { ...rest, ...before, now: mark(before.left) } : rest
  return next.was === next.left ? null : next
}

export const dropSteps = (app: App, id: string): void => saveSteps(app, id, { steps: [] })

export function dropAfter(app: App, id: string, step: number | null): void {
  const { older, steps } = readSteps(app, id)
  saveSteps(app, id, { older, steps: step === null ? [] : steps.filter((one) => one.id <= step) })
}

export function lastStep(app: App, id: string): { step: number | null; more: number } {
  const { older, steps } = readSteps(app, id)
  return { step: steps.at(-1)?.id ?? null, more: Math.max(steps.length - (older ? 0 : 1), 0) }
}

export function forget(app: App, id: string): void {
  dropSteps(app, id)
  save(app, { id, name: '' }, { entries: [], values: {} })
}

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

function expected(values: Values, key: string, current: unknown, next: unknown, job?: string): Values {
  const before = values[key]
  const { was, pack } = before && stateOfValue(key, before, current) === 'ours' ? before : { was: current, pack: undefined }
  return { ...values, [key]: { was, now: markOf(key, next), or: markOf(key, current), ...(pack !== undefined && { pack }), ...(job !== undefined && { job }) } }
}

function noteValue(app: App, instance: Named, key: string, current: unknown, next: unknown, job?: string) {
  const { id } = instance
  const named = stepIn(noting)
  const before = valuesOf(app, id)[key]
  const own = readSteps(app, id).steps.find((one) => one.id === named)?.values?.[key]
  const step = change(app, instance, noting, (bucket) => ({ ...bucket, values: expected(bucket.values, key, current, next, job) }))
  const edit = (work: (values: Values, isStep: boolean) => Values) => void change(app, instance, inStep(step), (bucket, isStep) => ({ ...bucket, values: work(bucket.values, isStep) }))
  return {
    settle: (seen: unknown) => edit((values) => settleValue(values, key, seen)),
    undo: () => edit(({ [key]: _, ...others }, isStep) => {
      const first = isStep ? own : before
      return first ? { ...others, [key]: first } : others
    }),
  }
}

export const expectValue = (app: App, instance: Named, key: string, current: unknown, next: unknown, job?: string): (() => void) => noteValue(app, instance, key, current, next, job).undo

export async function changeValue<T>(app: App, instance: Named, key: string, current: T, next: T, work: (note: () => void) => Promise<unknown>, look: () => Promise<T>): Promise<void> {
  if (markOf(key, await look()) !== markOf(key, current)) throw new Refusal('REFUSED', 'It was changed by something else just now, so it was left as it is.')
  const noted: Array<ReturnType<typeof noteValue>> = []
  try {
    await work(() => void noted.push(noteValue(app, instance, key, current, next)))
  } catch (e) {
    const seen = noted[0] && (await look().then((value) => markOf(key, value), () => null))
    if (seen && seen !== markOf(key, next)) noted[0]?.undo()
    throw e
  }
  noted[0]?.settle(await look())
}

export const keptPacks = (app: App, id: string): Array<[key: string, was: unknown]> =>
  [read(app, id), ...readSteps(app, id).steps].flatMap((kept) => Object.entries(kept?.values ?? {}).map(([key, { was }]): [string, unknown] => [key, was]))

export function listCopies(app: Pick<App, 'win' | 'store'>): string[] {
  const read = (kind: string, id: string) => readStored<{ entries?: unknown; steps?: unknown[] }>(app.store, MODULE, kind + id)
  const lists = [...idsOf(app, KEY).map((id): unknown => read(KEY, id)), ...idsOf(app, STEPS).flatMap((id): unknown[] => read(STEPS, id)?.steps ?? [null])]
  return lists.flatMap((kept) => {
    const entries = (kept as Partial<Bucket> | null)?.entries
    if (!Array.isArray(entries)) throw new Refusal('APP_ERROR', 'What is kept for "Put back" cannot be read.')
    return entries.flatMap(({ was }) => was?.copy ?? [])
  })
}

export function listChanges(app: Pick<App, 'win' | 'store'>): Change[] {
  try {
    return idsOf(app, KEY).flatMap((instance) => {
      const kept = read(app, instance)
      const count = kept ? kept.entries.length + Object.keys(kept.values ?? {}).length : 0
      const { older, steps } = readSteps(app, instance)
      return kept && count ? [{ instance, name: kept.name, count, steps: steps.length + (older || !steps.length ? 1 : 0) }] : []
    })
  } catch {
    return []
  }
}
