import { Refusal, type Args } from './api.ts'
import { sleep, type App } from './app.ts'
import { CLOSES_IT, ensureClosed, ensureInTime, sharingOptions } from './guards.ts'
import { runningIds, type AppInstance } from './instances.ts'
import { findJob, isActive } from './jobs.ts'
import { changeValue, expectValue, mark, markOf, OPTION, OPTIONS_NOTE, settleValue, stateOfValue, valuesOf, writeValues, type Value, type Values } from './kept.ts'
import type { AppFile } from './logs.ts'
import { carryOver, changedKeys, isAlike, linesOf, OPTIONS, plainValue, setLines, withVersion, type Texts } from './options.ts'

export const FILE = 'file:'
export const PACK = 'pack:'
export const OUR_FOLDERS = '.modranth-'
export function ourFolderIn(path: string): string | null {
  const parts = path.split('/')
  const at = parts.findIndex((part) => part.startsWith(OUR_FOLDERS))
  return at < 0 ? null : parts.slice(0, at + 1).join('/')
}
export const KEPT_FOLDER = `${OUR_FOLDERS}kept`
export const NOT_PLAIN = /^\/|[:\x00-\x1f]|(?:^|\/)\.{0,2}(?:\/|$)|[. ](?:\/|$)/
export const MOST_KEPT = 256 * 1024
export const MOST_READ = 4 * 1024 * 1024
const APP_TAKES_OVER_MS = 2500
const MOST_ASKED = 10
const MOST_FOLDERS = 400
const LISTS_AT_ONCE = 8
export const OPTIONS_QUEUE = Symbol('options')

export interface PackFile {
  url: string
  filename: string
  size: number
  hashes?: { sha512?: string }
}

export const list = (app: App, id: string, path: string) => app.call<AppFile[]>('files', { instanceId: id, path })

export async function listInside(app: App, id: string, folders: string[], isWhole = false): Promise<Array<AppFile & { path: string }>> {
  const found: Array<AppFile & { path: string }> = []
  let left = isWhole ? Infinity : MOST_FOLDERS
  while (folders.length && left > 0) {
    const inside: string[] = []
    for (let i = 0; i < folders.length && left > 0; i += LISTS_AT_ONCE) {
      const lists = await Promise.all(folders.slice(i, i + LISTS_AT_ONCE).map((folder) => list(app, id, folder).then((files) => files.map((file) => ({ ...file, path: `${folder}/${file.name}` })), (e) => {
        if (isWhole) throw e
        return null
      })))
      for (const files of lists.filter((one) => one !== null)) {
        left--
        found.push(...files.filter(({ type }) => type !== 'directory'))
        inside.push(...files.flatMap(({ path, type }) => (type === 'directory' ? [path] : [])))
      }
    }
    folders = inside
  }
  return found
}

export async function ensureStill(app: App, instance: AppInstance, args: Args): Promise<void> {
  await ensureClosed(app, instance)
  ensureInTime(args)
}

const works = (request: Promise<unknown>): Promise<boolean> => request.then(() => true, () => false)
const tooLarge = (path: string, most: number) => new Refusal('REFUSED', `"${path}" is larger than ${most / 1024} KB.`)
const SHORT_NAME = /~\d/
export const foldName = (name: string) => name.normalize('NFC').toUpperCase().toLowerCase()
const isSameName = (a: string, b: string) => foldName(a) === foldName(b)
const linked = (path: string) => new Refusal('REFUSED', `"${path}" is a link or not a file, so it is left alone.`)

async function locateFile(app: App, id: string, path: string, most = MOST_READ): Promise<{ path: string; file: AppFile | null }> {
  const parts = path.split('/')
  const real: string[] = []
  for (const [i, name] of parts.entries()) {
    const all = await list(app, id, real.join('/'))
    const asked = [...real, name].join('/')
    const alike = async () => {
      const others = all.filter((one) => isSameName(one.name, name))
      if (SHORT_NAME.test(name) || others.some(({ type }) => type !== 'file' && type !== 'directory')) throw linked(path)
      const other = others[0]
      if (other?.type === 'file' && (other.size ?? 0) > most) throw tooLarge(path, most)
      return other && (await works(other.type === 'directory' ? list(app, id, asked) : app.call('file', { instanceId: id, path: asked }))) ? other : undefined
    }
    const found = all.find((one) => one.name === name) ?? (await alike())
    if (!found) return { path: [...real, ...parts.slice(i)].join('/'), file: null }
    real.push(found.name)
    const last = i === parts.length - 1
    if (found.type !== (last ? 'file' : 'directory')) throw linked(path)
    if (last) return { path: real.join('/'), file: found }
  }
  return { path, file: null }
}

export const findFile = async (app: App, id: string, path: string, most?: number): Promise<AppFile | null> => (await locateFile(app, id, path, most)).file

export async function decodeFile(app: App, id: string, path: string): Promise<string | null> {
  const bytes = new Uint8Array(await app.call<number[]>('file', { instanceId: id, path }))
  try {
    return bytes.includes(0) ? null : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return null
  }
}

export async function readText(app: App, id: string, path: string, most = MOST_READ): Promise<string | null> {
  const file = await findFile(app, id, path, most)
  if (!file) return null
  if ((file.size ?? 0) > most) throw tooLarge(path, most)
  const text = await decodeFile(app, id, path)
  if (text === null) throw new Refusal('REFUSED', `"${path}" is not a text file.`)
  return text
}


async function ignoresCase(app: App, id: string, [top = '']: string[]): Promise<boolean> {
  const other = top === top.toUpperCase() ? top.toLowerCase() : top.toUpperCase()
  return !(await list(app, id, '')).some(({ name }) => name === other) && works(list(app, id, other))
}

async function locateKept(app: App, id: string, asked: string, most?: number): Promise<{ path: string; key: string }> {
  const { path, file } = await locateFile(app, id, asked, most)
  const keys = Object.keys(valuesOf(app, id))
  const other = keys.includes(FILE + path) ? undefined : keys.find((key) => isSameName(key, FILE + path))
  const isSameFile = other && (await (file ? locateFile(app, id, other.slice(FILE.length)).then((found) => found.path === path) : ignoresCase(app, id, path.split('/'))))
  return { path, key: isSameFile ? other : FILE + path }
}

const isFile = (key: string) => key.startsWith(FILE) || key === OPTIONS_NOTE
const pathOf = (key: string) => (key === OPTIONS_NOTE ? OPTIONS : key.slice(FILE.length))
const readKept = (app: App, id: string, key: string) => readText(app, id, pathOf(key), MOST_KEPT)

export async function settleFiles(app: App, instance: AppInstance): Promise<void> {
  const { id } = instance
  for (const [key, { job: began, ...value }] of Object.entries(valuesOf(app, id))) {
    if (!isFile(key) || !began) continue
    const job = await findJob(app, began)
    if (job && isActive(job)) continue
    let next = { ...valuesOf(app, id), [key]: value }
    if (job?.status === 'succeeded') {
      try {
        const file = await findFile(app, id, pathOf(key))
        const text = await readKept(app, id, key)
        if (file && file.modified < Math.floor(Date.parse(job.finished ?? '') / 1000)) next = settleValue({ ...next, [key]: { ...value, now: markOf(key, text), ...(key === OPTIONS_NOTE && { left: text }) } }, key, text)
      } catch (e) {
        if (!(e instanceof Refusal && e.code === 'REFUSED')) throw e
      }
    }
    writeValues(app, instance, next)
  }
}

export async function ownFiles(app: App, instance: AppInstance): Promise<string[]> {
  await settleFiles(app, instance)
  const own: string[] = []
  for (const [key, value] of Object.entries(valuesOf(app, instance.id))) {
    if (!isFile(key)) continue
    const isOurs = await readKept(app, instance.id, key).then((text) => stateOfValue(key, value, text) === 'ours', () => false)
    if (isOurs) own.push(key)
  }
  return own
}

export const showFiles = (app: App, id: string) => app.api().refreshQuery(['instances', 'summary', id, 'files'])

const writeText = (app: App, id: string, path: string, now: string | null, next: string | null, args: Args, note: () => void) =>
  next === null
    ? app.change('removeFile', { instanceId: id, path, recursive: false }, args, note)
    : app.change('writeFile', { instanceId: id, path, bytes: Array.from(new TextEncoder().encode(next)), createOnly: now === null }, args, note)

async function ensureUntouched(app: App, id: string, path: string, now: string | null): Promise<void> {
  if ((await readText(app, id, path, MOST_KEPT)) !== now) throw new Refusal('NOT_READY', `"${path}" was changed just now, so nothing was written. Read it again.`)
}

export async function changeText(app: App, instance: AppInstance, asked: string, now: string | null, next: string | null, args: Args): Promise<void> {
  const { id } = instance
  await settleFiles(app, instance)
  const { path, key } = await locateKept(app, id, asked)
  await ensureUntouched(app, id, path, now)
  await changeValue(app, instance, key, now, next, (note) => writeText(app, id, path, now, next, args, note), () => readText(app, id, path, MOST_KEPT))
  showFiles(app, id)
}

export async function moveText(app: App, instance: AppInstance, from: string, to: string, text: string | null, args: Args): Promise<void> {
  const { id } = instance
  await settleFiles(app, instance)
  const source = await locateKept(app, id, from, Infinity)
  const target = await locateKept(app, id, to, Infinity)
  if (text !== null) await ensureUntouched(app, id, source.path, text)
  let undo: Array<() => void> = []
  try {
    await app.change('moveFile', { instanceId: id, source: source.path, destination: target.path }, args, () => {
      if (text !== null) undo = [expectValue(app, instance, source.key, text, null), expectValue(app, instance, target.key, null, text)]
    })
  } catch (e) {
    if (await findFile(app, id, source.path, Infinity)) for (const back of undo.reverse()) back()
    throw e
  }
  if (text === null) return
  for (const { key } of [source, target]) writeValues(app, instance, settleValue(valuesOf(app, id), key, await readKept(app, id, key)))
}

function noteOfOldLines(values: Values, now: string | null): Value | null {
  const old = Object.entries(values).filter(([key]) => key.startsWith(OPTION))
  if (!old.length) return null
  const lines = linesOf(now)
  const own = old.filter(([key, value]) => now !== null && stateOfValue(key, value, lines.get(key.slice(OPTION.length)) ?? null) === 'ours')
  if (!own.length) return { was: null, left: '', now: '' }
  const was = setLines(now ?? '', new Map(own.map(([key, value]) => [key.slice(OPTION.length), value.was as string | null])))
  return { was, left: now, now: mark(now), ...(own.some(([, { shared }]) => shared) && { shared: true }) }
}

export function optionsNote(app: App, id: string, now: string | null): Value | null {
  const values = valuesOf(app, id)
  const note = values[OPTIONS_NOTE] ?? noteOfOldLines(values, now)
  if (!note) return null
  const { before, ...rest } = note
  return before && now === before.left && now !== note.left ? { ...rest, ...before, now: mark(before.left) } : rest
}

export function writeOptionsNote(app: App, instance: AppInstance, note: Value | null): void {
  const others = Object.fromEntries(Object.entries(valuesOf(app, instance.id)).filter(([key]) => key !== OPTIONS_NOTE && !key.startsWith(OPTION)))
  writeValues(app, instance, note ? { ...others, [OPTIONS_NOTE]: note } : others)
}

export const textsOf = ({ was, left = null }: Value): Texts => ({ was: was as string | null, left })

async function readFirst(app: App, { id, game_version: version }: AppInstance, sharing: AppInstance[], now: Map<string, string>, next: Map<string, string>, keys: string[]): Promise<Map<string, string | null>> {
  const others = sharing.filter((one) => one.id !== id).sort((a, b) => Number(b.game_version === version) - Number(a.game_version === version))
  const first = new Map<string, string | null>(keys.map((key) => [key, now.get(key) ?? null]))
  if (!keys.length) return first
  const texts = new Map<string, string | null>()
  const isMissing = (key: string) => first.get(key) === null
  for (const other of others.slice(0, MOST_ASKED)) {
    if (!keys.some(isMissing)) break
    const text = await readText(app, other.id, OPTIONS, MOST_KEPT).catch(() => null)
    texts.set(other.id, text)
    const lines = linesOf(text)
    for (const key of keys.filter(isMissing)) {
      const value = lines.get(key)
      if (value !== undefined && (other.game_version === version || isAlike(value, next.get(key) ?? ''))) first.set(key, value)
    }
  }
  for (const other of others) {
    if (!Object.values(valuesOf(app, other.id)).some(({ shared }) => shared)) continue
    const text = texts.get(other.id) ?? (await readText(app, other.id, OPTIONS, MOST_KEPT).catch(() => null))
    const note = optionsNote(app, other.id, text)
    if (!note?.shared) continue
    const [was, left] = [linesOf(note.was as string | null), linesOf(note.left ?? null)]
    for (const [key, seen] of first) {
      const [before, ours] = [was.get(key) ?? null, left.get(key) ?? null]
      if (seen === null || ours === null || before === ours || plainValue(ours) !== plainValue(seen)) continue
      if (before === null || other.game_version === version || isAlike(before, next.get(key) ?? seen)) first.set(key, before)
    }
  }
  return first
}

export async function writeOptions(app: App, instance: AppInstance, now: string | null, next: string | null, args: Args, note = () => {}): Promise<void> {
  await ensureUntouched(app, instance.id, OPTIONS, now)
  const sharing = await sharingOptions(app, instance)
  const running = sharing.length ? await runningIds(app) : new Set<string>()
  const open = sharing.find((one) => running.has(one.id) || app.starting.has(one.id))
  if (open) throw new Refusal('RUNNING', `The game in "${open.name}" is running. It shares the game settings and would write its old ones over the new ones when it closes. ${CLOSES_IT}`)
  await writeText(app, instance.id, OPTIONS, now, next, args, note)
  if (sharing.length) void app.alone(OPTIONS_QUEUE, () => sleep(app.win, APP_TAKES_OVER_MS))
  showFiles(app, instance.id)
}

export async function changeOptions(app: App, instance: AppInstance, now: string | null, next: string | null, args: Args): Promise<string[]> {
  const { id } = instance
  await settleFiles(app, instance)
  const sharing = await sharingOptions(app, instance)
  const isShared = sharing.length > 0
  const note = optionsNote(app, id, now)
  const first = note ? carryOver(textsOf(note), now) : now
  const { shared, pack } = note ?? {}
  const [seen, own] = [linesOf(now), linesOf(first)]
  const fresh = isShared ? changedKeys(seen, linesOf(next)).filter((key) => own.get(key) === seen.get(key)) : []
  const firsts = await readFirst(app, instance, sharing, seen, linesOf(next), fresh)
  const apart = new Map([...firsts].filter(([key, value]) => value !== (seen.get(key) ?? null)))
  const was = apart.size ? setLines(first ?? withVersion('', null), apart) : first
  const before = { was: first, left: now }
  const rest = { ...((shared || isShared) && { shared: true }), ...(pack !== undefined && { pack }) }
  let isNoted = false
  try {
    await writeOptions(app, instance, now, next, args, () => {
      writeOptionsNote(app, instance, { was, left: next, now: mark(next), before, ...rest })
      isNoted = true
    })
  } catch (e) {
    if (isNoted && (await readText(app, id, OPTIONS, MOST_KEPT)) === now) writeOptionsNote(app, instance, first === now ? null : { ...before, now: mark(now), ...rest })
    throw e
  }
  writeOptionsNote(app, instance, was === next ? null : { was, left: next, now: mark(next), ...rest })
  const known = linesOf(was)
  return isShared ? changedKeys(seen, linesOf(next)).filter((key) => !known.has(key)) : []
}
