import { Refusal } from './api.ts'
import type { App } from './app.ts'
import type { AppInstance } from './instances.ts'
import { findJob, isActive } from './jobs.ts'
import { changeValue, mark, settleValue, stateOfValue, valuesOf, writeValues } from './kept.ts'
import type { AppFile } from './logs.ts'

export const FILE = 'file:'
export const PACK = 'pack:'
export const MOST_KEPT = 256 * 1024
const MOST_READ = 4 * 1024 * 1024
const MOST_PACK = 32 * 1024 * 1024
const PACK_NAME = /^(?!\.)[^\\/:*?"<>|\x00-\x1f]+\.zip$/i
const SAFE_PLACE = 'https://cdn.modrinth.com/'

export interface PackFile {
  url: string
  filename: string
  size: number
  hashes?: { sha512?: string }
}

export const list = (app: App, id: string, path: string) => app.call<AppFile[]>('files', { instanceId: id, path })

const works = (request: Promise<unknown>): Promise<boolean> => request.then(() => true, () => false)
const isSameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

async function locateFile(app: App, id: string, path: string): Promise<{ path: string; file: AppFile | null }> {
  const parts = path.split('/')
  const real: string[] = []
  for (const [i, name] of parts.entries()) {
    const all = await list(app, id, real.join('/'))
    const asked = [...real, name].join('/')
    const alike = async () => {
      const other = all.find((one) => isSameName(one.name, name))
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

export const findFile = async (app: App, id: string, path: string): Promise<AppFile | null> => (await locateFile(app, id, path)).file

export async function readText(app: App, id: string, path: string, most = MOST_READ): Promise<string | null> {
  const file = await findFile(app, id, path)
  if (!file) return null
  if ((file.size ?? 0) > most) throw new Refusal('REFUSED', `"${path}" is larger than ${most / 1024} KB.`)
  const bytes = new Uint8Array(await app.call<number[]>('file', { instanceId: id, path }))
  try {
    if (!bytes.includes(0)) return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {}
  throw new Refusal('REFUSED', `"${path}" is not a text file.`)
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

export async function settleFiles(app: App, instance: AppInstance): Promise<void> {
  const { id } = instance
  for (const [key, { job: began, ...value }] of Object.entries(valuesOf(app, id))) {
    if (!key.startsWith(FILE) || !began) continue
    const path = key.slice(FILE.length)
    const job = await findJob(app, began)
    if (job && isActive(job)) continue
    let next = { ...valuesOf(app, id), [key]: value }
    if (job?.status === 'succeeded') {
      try {
        const file = await findFile(app, id, path)
        const text = await readText(app, id, path, MOST_KEPT)
        if (!file || file.modified <= Date.parse(job.finished ?? '') / 1000) next = settleValue({ ...next, [key]: { ...value, now: mark(text) } }, key, text)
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
    if (!key.startsWith(FILE)) continue
    const isOurs = await readText(app, instance.id, key.slice(FILE.length), MOST_KEPT).then((text) => stateOfValue(value, text) === 'ours', () => false)
    if (isOurs) own.push(key)
  }
  return own
}

const showFiles = (app: App, id: string) => app.api().refreshQuery(['instances', 'summary', id, 'files'])

export async function changeText(app: App, instance: AppInstance, asked: string, now: string | null, next: string | null): Promise<void> {
  const { id } = instance
  await settleFiles(app, instance)
  const path = await keptPath(app, id, asked)
  const work = () => (next === null ? removeFile(app, id, path) : writeBytes(app, id, path, new TextEncoder().encode(next), now === null))
  await changeValue(app, instance, FILE + path, now, next, work, () => readText(app, id, path, MOST_KEPT))
  showFiles(app, id)
}

export const packSize = async (app: App, id: string, path: string): Promise<number | null> => (await findFile(app, id, path))?.size ?? null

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
