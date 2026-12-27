import { Refusal } from './api.ts'
import { sleep, type App } from './app.ts'
import { sharingOptions } from './guards.ts'
import { runningIds, type AppInstance } from './instances.ts'
import { findJob, isActive } from './jobs.ts'
import { changeValue, expected, markOf, OPTION, settleValue, stateOfValue, valuesOf, writeValues } from './kept.ts'
import type { AppFile } from './logs.ts'
import { changedKeys, isAlike, linesOf, OPTIONS, withVersion } from './options.ts'

export const FILE = 'file:'
export const PACK = 'pack:'
export const MOST_KEPT = 256 * 1024
const MOST_READ = 4 * 1024 * 1024
const MOST_PACK = 32 * 1024 * 1024
const PACK_NAME = /^(?!\.)[^\\/:*?"<>|\x00-\x1f]+\.zip$/i
const SAFE_PLACE = 'https://cdn.modrinth.com/'
const APP_TAKES_OVER_MS = 2500
const MOST_ASKED = 10
export const OPTIONS_QUEUE = 'about:options'

export interface PackFile {
  url: string
  filename: string
  size: number
  hashes?: { sha512?: string }
}

export const list = (app: App, id: string, path: string) => app.call<AppFile[]>('files', { instanceId: id, path })

const works = (request: Promise<unknown>): Promise<boolean> => request.then(() => true, () => false)
const tooLarge = (path: string, most: number) => new Refusal('REFUSED', `"${path}" is larger than ${most / 1024} KB.`)
const isSameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

async function locateFile(app: App, id: string, path: string, most = MOST_READ): Promise<{ path: string; file: AppFile | null }> {
  const parts = path.split('/')
  const real: string[] = []
  for (const [i, name] of parts.entries()) {
    const all = await list(app, id, real.join('/'))
    const asked = [...real, name].join('/')
    const alike = async () => {
      const other = all.find((one) => isSameName(one.name, name))
      if (other?.type === 'file' && (other.size ?? 0) > most) throw tooLarge(path, most)
      return other && (await works(other.type === 'directory' ? list(app, id, asked) : app.call('file', { instanceId: id, path: asked }))) ? other : undefined
    }
    const found = all.find((one) => one.name === name) ?? (await alike())
    if (!found) return { path: [...real, ...parts.slice(i)].join('/'), file: null }
    real.push(found.name)
    const last = i === parts.length - 1
    if (found.type !== (last ? 'file' : 'directory')) throw new Refusal('REFUSED', `"${path}" is a link or not a file, so it is left alone.`)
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

const removeFile = (app: App, id: string, path: string) => app.call('removeFile', { instanceId: id, path, recursive: false })
const writeBytes = (app: App, id: string, path: string, bytes: Uint8Array, createOnly: boolean) => app.call('writeFile', { instanceId: id, path, bytes: Array.from(bytes), createOnly })

async function keptPath(app: App, id: string, asked: string): Promise<string> {
  const { path } = await locateFile(app, id, asked)
  const keys = Object.keys(valuesOf(app, id))
  const other = keys.includes(FILE + path) ? undefined : keys.find((key) => isSameName(key, FILE + path))
  const [top = ''] = path.split('/')
  return other && (await works(list(app, id, top.toUpperCase()))) ? other.slice(FILE.length) : path
}

const isFile = (key: string) => key.startsWith(FILE) || key.startsWith(OPTION)
const pathOf = (key: string) => (key.startsWith(OPTION) ? OPTIONS : key.slice(FILE.length))

async function readKept(app: App, id: string, key: string): Promise<string | null> {
  const text = await readText(app, id, pathOf(key), MOST_KEPT)
  return key.startsWith(OPTION) ? (linesOf(text).get(key.slice(OPTION.length)) ?? null) : text
}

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
        if (!file || file.modified <= Date.parse(job.finished ?? '') / 1000) next = settleValue({ ...next, [key]: { ...value, now: markOf(key, text) } }, key, text)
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

const showFiles = (app: App, id: string) => app.api().refreshQuery(['instances', 'summary', id, 'files'])

const writeText = (app: App, id: string, path: string, now: string | null, next: string | null) =>
  next === null ? removeFile(app, id, path) : writeBytes(app, id, path, new TextEncoder().encode(next), now === null)

export async function changeText(app: App, instance: AppInstance, asked: string, now: string | null, next: string | null): Promise<void> {
  const { id } = instance
  await settleFiles(app, instance)
  const path = await keptPath(app, id, asked)
  await changeValue(app, instance, FILE + path, now, next, () => writeText(app, id, path, now, next), () => readText(app, id, path, MOST_KEPT))
  showFiles(app, id)
}

async function readFirst(app: App, { id, game_version: version }: AppInstance, sharing: AppInstance[], now: Map<string, string>, next: Map<string, string>, keys: string[]): Promise<Map<string, string | null>> {
  const others = sharing.filter((one) => one.id !== id).sort((a, b) => Number(b.game_version === version) - Number(a.game_version === version))
  const first = new Map<string, string | null>(keys.map((key) => [key, now.get(key) ?? null]))
  const isMissing = (key: string) => first.get(key) === null
  for (const other of others.slice(0, MOST_ASKED)) {
    if (!keys.some(isMissing)) break
    const lines = linesOf(await readText(app, other.id, OPTIONS, MOST_KEPT).catch(() => null))
    for (const key of keys.filter(isMissing)) {
      const value = lines.get(key)
      if (value !== undefined && (other.game_version === version || isAlike(value, next.get(key) ?? ''))) first.set(key, value)
    }
  }
  for (const other of others) {
    const kept = valuesOf(app, other.id)
    for (const [key, seen] of first) {
      const value = kept[OPTION + key]
      if (!value?.shared || seen === null || stateOfValue(OPTION + key, value, seen) !== 'ours') continue
      const was = value.was as string | null
      if (was === null || other.game_version === version || isAlike(was, next.get(key) ?? seen)) first.set(key, was)
    }
  }
  return first
}

export async function changeOptions(app: App, instance: AppInstance, now: string | null, asked: string | null): Promise<string[]> {
  const { id } = instance
  await settleFiles(app, instance)
  const sharing = await sharingOptions(app, instance)
  const running = sharing.length ? await runningIds(app) : new Set<string>()
  const open = sharing.find((one) => running.has(one.id) || app.starting.has(one.id))
  if (open) throw new Refusal('RUNNING', `The game in "${open.name}" is running. It shares the game settings and would write its old ones over the new ones when it closes. Close it first.`)
  const next = asked === null ? null : withVersion(asked, now)
  const [before, after] = [linesOf(now), linesOf(next)]
  const keys = changedKeys(before, after)
  const first = await readFirst(app, instance, sharing, before, after, keys)
  const shared = sharing.length > 0
  const kept = valuesOf(app, id)
  const expects = keys.map((key) => [OPTION + key, expected(OPTION + key, kept[OPTION + key], before.get(key) ?? null, after.get(key) ?? null, { was: first.get(key), shared })])
  writeValues(app, instance, { ...kept, ...Object.fromEntries(expects) })
  try {
    await writeText(app, id, OPTIONS, now, next)
  } finally {
    const text = await readText(app, id, OPTIONS, MOST_KEPT)
    const lines = linesOf(text)
    writeValues(app, instance, text === now ? kept : keys.reduce((values, key) => settleValue(values, OPTION + key, lines.get(key) ?? null), valuesOf(app, id)))
  }
  if (shared) await sleep(app.win, APP_TAKES_OVER_MS)
  showFiles(app, id)
  const noted = valuesOf(app, id)
  return shared ? keys.filter((key) => noted[OPTION + key]?.was === null) : []
}

export const packSize = async (app: App, id: string, path: string): Promise<number | null> => (await findFile(app, id, path, MOST_PACK))?.size ?? null

export const packPath = (world: string, { filename, url, size }: PackFile): string | null =>
  PACK_NAME.test(filename) && url.startsWith(SAFE_PLACE) && size <= MOST_PACK ? `saves/${world}/datapacks/${filename}` : null

export async function addPack(app: App, instance: AppInstance, path: string, { url, size, hashes }: PackFile): Promise<void> {
  const { id } = instance
  const response = await app.win.fetch(url, { credentials: 'omit' })
  const bytes = new Uint8Array(response.ok ? await response.arrayBuffer() : [])
  const { subtle } = app.win.crypto as { subtle?: SubtleCrypto }
  const hash = subtle && [...new Uint8Array(await subtle.digest('SHA-512', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  if (bytes.length !== size || (hash && hashes?.sha512 && hash !== hashes.sha512)) throw new Refusal('APP_ERROR', 'The file did not arrive complete. Try again.')
  await changeValue<number | null>(app, instance, PACK + path, null, size, () => writeBytes(app, id, path, bytes, true), () => packSize(app, id, path))
  showFiles(app, id)
}

export async function removePack(app: App, instance: AppInstance, path: string, size: number): Promise<void> {
  await changeValue<number | null>(app, instance, PACK + path, size, null, () => removeFile(app, instance.id, path), () => packSize(app, instance.id, path))
  showFiles(app, instance.id)
}
