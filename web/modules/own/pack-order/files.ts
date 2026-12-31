import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { fromBinary, toBinary } from './options.ts'

const LONGEST = 2 * 1024 * 1024
const COPY = '.modranth-old'

const turns = new Map<string, Promise<unknown>>()

export class LeftCopy extends Error {
  copy: string

  constructor(copy: string, cause: unknown) {
    super(message(cause))
    this.copy = copy
  }
}

export interface Files {
  bytes(path: string): Promise<Uint8Array>
  read(path: string): Promise<string | null>
  names(folder: string): Promise<Set<string>>
  replace(path: string, before: string | null, after: string, isOver?: () => boolean): Promise<void>
  alone<T>(path: string, work: () => Promise<T>): Promise<T>
}

export function filesOf(api: ReadyApi, instanceId: string): Files {
  const names = async (path: string) => new Set((await api.appCommand<Array<{ name: string }>>('plugin:files|file_list', { instanceId, path })).map((entry) => entry.name))
  const remove = (path: string) => api.appCommand<void>('plugin:files|file_delete', { instanceId, path, recursive: false })
  const bytesOf = async (path: string) => Uint8Array.from(await api.appCommand<number[]>('plugin:files|file_read', { instanceId, path }))
  const load = async (path: string) => {
    const bytes = await bytesOf(path)
    if (bytes.length > LONGEST) throw new Error(`${path} is too large`)
    return toBinary(bytes)
  }
  const isThere = async (path: string) => {
    const folder = path.slice(0, Math.max(path.lastIndexOf('/'), 0))
    if (folder && !(await names('')).has(folder)) return false
    return (await names(folder)).has(path.slice(path.lastIndexOf('/') + 1))
  }
  const put = (path: string, text: string, createOnly = false) => api.appCommand<void>('plugin:files|file_write', { instanceId, path, bytes: [...fromBinary(text)], createOnly })
  const now = (path: string) => load(path).catch(() => null)
  return {
    bytes: bytesOf,
    names,
    async read(path) {
      try {
        return await load(path)
      } catch (e) {
        if (await isThere(path)) throw e
        return null
      }
    },
    async replace(path, before, after, isOver = () => false) {
      const copy = path + COPY
      const different = new Error(`${path} is not what was saved`)
      if (before === after) return remove(copy).catch(() => {})
      if (before === null) {
        await put(path, after, true)
        if ((await now(path)) !== after) throw different
        return
      }
      await put(copy, before)
      if ((await load(copy)) !== before) throw new Error(`${copy} reads back differently`)
      const isSame = (await now(path)) === before && !isOver()
      const problem: unknown = isSame && (await put(path, after).then(() => null, (e: unknown) => e))
      const found = isSame ? await now(path) : null
      if (isSame && found !== after && found !== before) throw new LeftCopy(copy, problem || different)
      await remove(copy).catch((e: unknown) => api.report(`${copy} not removed (${message(e)})`))
      if (found !== after) throw problem || different
    },
    alone(path, work) {
      const key = `${instanceId}/${path}`
      const mine = (turns.get(key) ?? Promise.resolve()).then(work)
      const over = mine.then(() => {}, () => {}).then(() => {
        if (turns.get(key) === over) turns.delete(key)
      })
      turns.set(key, over)
      return mine
    },
  }
}
