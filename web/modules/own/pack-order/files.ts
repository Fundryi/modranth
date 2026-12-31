import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { fromBinary, toBinary } from './options.ts'

const LONGEST = 2 * 1024 * 1024
const COPY = '.modranth-old'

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
  replace(path: string, before: string | null, after: string): Promise<void>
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
  const write = async (path: string, text: string, createOnly = false) => {
    await api.appCommand<void>('plugin:files|file_write', { instanceId, path, bytes: [...fromBinary(text)], createOnly })
    if ((await load(path)) !== text) throw new Error(`${path} reads back differently`)
  }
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
    async replace(path, before, after) {
      if (before === null) return write(path, after, true)
      const copy = path + COPY
      await write(copy, before)
      try {
        await write(path, after)
      } catch (e) {
        try {
          if ((await load(path).catch(() => null)) !== before) await write(path, before)
        } catch {
          throw new LeftCopy(copy, e)
        }
        await remove(copy).catch(() => {})
        throw e
      }
      await remove(copy).catch((e: unknown) => api.report(`${copy} not removed (${message(e)})`))
    },
  }
}
