import { Refusal } from './api.ts'
import type { App } from './app.ts'
import type { AppInstance } from './instances.ts'
import { changeValue } from './kept.ts'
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

export async function findFile(app: App, id: string, path: string): Promise<AppFile | null> {
  const parts = path.split('/')
  for (const [i, name] of parts.entries()) {
    const found = (await list(app, id, parts.slice(0, i).join('/'))).find((one) => one.name === name)
    if (!found) return null
    const last = i === parts.length - 1
    if (found.type !== (last ? 'file' : 'directory')) throw new Refusal('REFUSED', `"${path}" is a link or not a file, so it is left alone.`)
    if (last) return found
  }
  return null
}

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

export function changeText(app: App, instance: AppInstance, path: string, now: string | null, next: string | null): Promise<void> {
  const { id } = instance
  const work = () => (next === null ? removeFile(app, id, path) : writeBytes(app, id, path, new TextEncoder().encode(next), now === null))
  return changeValue(app, instance, FILE + path, now, next, work, () => readText(app, id, path, MOST_KEPT))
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
}

export const removePack = (app: App, instance: AppInstance, path: string, size: number) =>
  changeValue<number | null>(app, instance, PACK + path, size, null, () => removeFile(app, instance.id, path), () => packSize(app, instance.id, path))
