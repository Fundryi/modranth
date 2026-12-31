import type { ReadyApi } from '../../../loader/src/api.ts'
import type { Entry, KeptFile } from './kept.ts'
import { isLike, isOptions, isSame } from './lines.ts'

export type Content = Uint8Array | null

interface Disk {
  read(path: string): Promise<Content>
  mayChange(path: string): Promise<boolean>
  write(path: string, bytes: Uint8Array, isNew: boolean): Promise<void>
  remove(path: string): Promise<void>
}

interface Step {
  file: KeptFile
  others: Array<{ file: KeptFile; place: KeptFile['place'] }>
  found: Content
  wanted: Content
  place: KeptFile['place']
}

const NOT_THERE = /os error [23]\b/
const LOOKS = 4
const LOOK_AGAIN_MS = 250
const AT_ONCE = 12

export const reasonOf = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e))

export async function each<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const left = items.values()
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (const item of left) await work(item)
    }),
  )
}

const isAlike = (a: Content, b: Content) => (a && b ? isSame(a, b) : a === b)

const before = (file: KeptFile): Content => file.was?.at(-1) ?? null

export const wasBack = ({ place }: KeptFile): boolean => place === 'back' || place === 'done'

const nextTurn = (files: KeptFile[]): number => Math.max(0, ...files.map(({ turn }) => turn)) + 1

const put = (file: KeptFile, place: KeptFile['place']) => {
  if (place) file.place = place
  else delete file.place
}

export async function sharesOptions(api: ReadyApi, instanceId: string): Promise<boolean | undefined> {
  const own = (await api.appCommand<{ synced_options?: { game_options?: boolean } } | null>('plugin:instance|instance_get', { instanceId }))?.synced_options?.game_options
  return own ? (await api.appCommand<{ game_options?: boolean }>('plugin:instance|instance_get_global_synced_options', {})).game_options : own
}

export function diskOf(api: ReadyApi, instanceId: string): Disk {
  return {
    async read(path) {
      try {
        return Uint8Array.from(await api.appCommand<number[]>('plugin:files|file_read', { instanceId, path }))
      } catch (e) {
        if (NOT_THERE.test(reasonOf(e))) return null
        throw e
      }
    },
    mayChange: async (path) => !isOptions(path) || (await sharesOptions(api, instanceId)) === false,
    write: (path, bytes, isNew) => api.appCommand('plugin:files|file_write', { instanceId, path, bytes: [...bytes], createOnly: isNew }),
    remove: (path) => api.appCommand('plugin:files|file_delete', { instanceId, path, recursive: false }),
  }
}

async function findPlace(api: ReadyApi, disk: Disk, file: KeptFile): Promise<void> {
  for (let look = 1; look <= LOOKS; look++) {
    try {
      const now = await disk.read(file.path)
      if (isLike(file.path, now, file.mine)) file.place = 'back'
      else if (isLike(file.path, now, before(file))) delete file.place
      return
    } catch {
      if (look < LOOKS) await new Promise<void>((resolve) => api.after(LOOK_AGAIN_MS, resolve))
    }
  }
}

export async function lookAgain(api: ReadyApi, disk: Disk, files: KeptFile[]): Promise<boolean> {
  const unsure = files.filter(({ place }) => place === 'writing')
  for (const file of unsure) await findPlace(api, disk, file)
  return unsure.some(({ place }) => place === 'back')
}

export async function move(api: ReadyApi, disk: Disk, files: KeptFile[], chosen: KeptFile[], isBack: boolean, hooks: { save(): Promise<void>; stop(): Promise<string>; report(path: string, e: unknown): void }): Promise<string[]> {
  const steps: Step[] = []
  const failed: string[] = []
  for (const file of chosen) {
    const { path } = file
    let found: Content
    try {
      found = await disk.read(path)
    } catch (e) {
      hooks.report(path, e)
      failed.push(path)
      continue
    }
    const wanted = isBack ? file.mine : before(file)
    const others = files.flatMap((other) => (other !== file && other.path === path && other.place ? [{ file: other, place: other.place }] : []))
    for (const other of others) put(other.file, undefined)
    if (isBack && !isAlike(found, wanted) && !(file.was && isAlike(found, before(file)))) file.was = [...(file.was ?? []), found]
    if (isAlike(found, wanted)) {
      put(file, isBack && file.was ? 'back' : undefined)
      continue
    }
    const { place } = file
    let moved = file
    if (!isBack && found && !isLike(path, found, file.mine)) {
      const twin = files.find((other) => other !== file && other.path === path && isAlike(other.mine, found))
      moved = { ...file, mine: found, isYours: file.isYours || !!twin?.isYours, turn: nextTurn(files), was: [...(twin?.was ?? []), ...(file.was ?? [])] }
      put(file, undefined)
      if (twin) files.splice(files.indexOf(twin), 1)
      files.push(moved)
    }
    moved.place = 'writing'
    steps.push({ file: moved, others, found, wanted, place })
  }
  if (steps.length) await hooks.save()
  for (const { file, others, found, wanted, place } of steps) {
    let isWritten = false
    try {
      if (!isAlike(await disk.read(file.path), found)) throw new Error('the file was changed in between')
      if (!(await disk.mayChange(file.path))) throw new Error('every instance that shares its options would change')
      const reason = await hooks.stop()
      if (reason) throw new Error(reason)
      isWritten = true
      if (wanted) await disk.write(file.path, wanted, !found)
      else await disk.remove(file.path)
    } catch (e) {
      hooks.report(file.path, e)
    }
    if (isWritten) await findPlace(api, disk, file)
    else {
      put(file, place)
      for (const other of others) put(other.file, other.place)
    }
    if (file.place === (isBack ? undefined : 'back')) failed.push(file.path)
  }
  return failed
}

export function afterUpdate(older: KeptFile[], found: KeptFile[]): KeptFile[] {
  const turn = nextTurn(older)
  const isAgain = (file: KeptFile) => found.some(({ path, mine }) => path === file.path && isSame(mine, file.mine))
  return [...older.filter((file) => !isAgain(file)), ...found.map((file) => ({ ...file, turn }))]
}

export function entryAfter(entry: Entry, files: KeptFile[], failed: string[] = []): Entry {
  const paths = (some: KeptFile[]) => [...new Set(some.map(({ path }) => path))]
  const open = files.filter((file) => !wasBack(file) && !file.waits && !file.isShared)
  const yours = paths(open.filter(({ isYours }) => isYours)).length
  const back = files.filter(({ place }) => place === 'back').length
  const unsure = paths(files.filter(({ place }) => place === 'writing'))
  return { ...entry, state: back || unsure.length ? 'back' : 'ready', back, yours, maybe: paths(open).length - yours, waits: files.some(({ waits }) => waits), failed, unsure }
}
