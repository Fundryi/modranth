import { Refusal, type Args } from './api.ts'
import type { App } from './app.ts'
import { refusalOf } from './commands.ts'
import { findFile, PACK, type PackFile } from './files.ts'
import { ensureInTime, timeLeft } from './guards.ts'
import type { AppInstance } from './instances.ts'
import { changeValue, markBytes } from './kept.ts'

const MOST_PACK = 32 * 1024 * 1024
const PACK_NAME = /^(?!\.)[^\\/:*?"<>|\x00-\x1f]+\.zip$/i
const SAFE_PLACE = 'https://cdn.modrinth.com/'
const QUIET_MS = 60 * 1000

export const packPath = (world: string, { filename, url, size }: PackFile): string | null =>
  PACK_NAME.test(filename) && url.startsWith(SAFE_PLACE) && size <= MOST_PACK ? `saves/${world}/datapacks/${filename}` : null

export const hasPack = async (app: App, id: string, path: string): Promise<boolean> => (await findFile(app, id, path, MOST_PACK)) !== null

export async function readPackMark(app: App, id: string, path: string): Promise<string | null> {
  const file = await findFile(app, id, path, MOST_PACK)
  if (!file) return null
  if ((file.size ?? 0) > MOST_PACK) throw new Refusal('REFUSED', `"${path}" is too large to be compared, so it is left alone.`)
  return markBytes(await app.call<number[]>('file', { instanceId: id, path }))
}

async function loadBytes({ win }: App, url: string, size: number, args: Args): Promise<Uint8Array> {
  const stop = new AbortController()
  const { signal } = args
  const giveUp = () => stop.abort()
  if (signal instanceof AbortSignal) signal.addEventListener('abort', giveUp)
  const parts: Array<Uint8Array<ArrayBuffer>> = []
  let length = 0
  let timer = 0
  const expectMore = () => {
    win.clearTimeout(timer)
    timer = win.setTimeout(giveUp, timeLeft(args, QUIET_MS) + 1)
  }
  try {
    ensureInTime(args)
    expectMore()
    const response = await win.fetch(url, { credentials: 'omit', signal: stop.signal })
    const reader = response.ok ? response.body?.getReader() : undefined
    for (let part = await reader?.read(); part?.value && length <= size; part = await reader?.read()) {
      expectMore()
      parts.push(part.value)
      length += part.value.length
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer())
  } catch (e) {
    ensureInTime(args)
    throw stop.signal.aborted ? new Refusal('APP_ERROR', `Modrinth sent nothing for ${QUIET_MS / 1000} seconds, so the file was not added. Try again.`) : refusalOf(e)
  } finally {
    win.clearTimeout(timer)
    if (signal instanceof AbortSignal) signal.removeEventListener('abort', giveUp)
    stop.abort()
  }
}

export async function loadPack(app: App, { url, size, hashes }: PackFile, args: Args): Promise<Uint8Array> {
  const bytes = await loadBytes(app, url, size, args)
  const { subtle } = app.win.crypto as { subtle?: SubtleCrypto }
  const hash = subtle && [...new Uint8Array(await subtle.digest('SHA-512', new Uint8Array(bytes)))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  if (bytes.length !== size || (hash && hashes?.sha512 && hash !== hashes.sha512)) throw new Refusal('APP_ERROR', 'The file did not arrive complete. Try again.')
  return bytes
}

async function changePack(app: App, instance: AppInstance, path: string, now: string | null, next: string | null, work: (note: () => void) => Promise<unknown>): Promise<void> {
  await changeValue(app, instance, PACK + path, now, next, work, () => readPackMark(app, instance.id, path))
  app.api().refreshQuery(['instances', 'summary', instance.id, 'files'])
}

export const addPack = (app: App, instance: AppInstance, path: string, bytes: Uint8Array, args: Args): Promise<void> =>
  changePack(app, instance, path, null, markBytes(bytes), (note) => app.change('writeFile', { instanceId: instance.id, path, bytes: Array.from(bytes), createOnly: true }, args, note))

export const removePack = (app: App, instance: AppInstance, path: string, now: string, args: Args): Promise<void> =>
  changePack(app, instance, path, now, null, (note) => app.change('removeFile', { instanceId: instance.id, path, recursive: false }, args, note))
