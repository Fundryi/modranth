import type { ReadyApi } from '../../../loader/src/api.ts'
import type { Entry, KeptFile } from './kept.ts'
import { isSame } from './lines.ts'

export type Content = Uint8Array | null

export interface Disk {
  read(path: string): Promise<Content>
  write(path: string, bytes: Uint8Array, isNew: boolean): Promise<void>
  remove(path: string): Promise<void>
}

export const OPTIONS = 'options.txt'
const NOT_THERE = /os error [23]\b/
const LOOKS = 4
const LOOK_AGAIN_MS = 250

export const reasonOf = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e))

const isAlike = (a: Content, b: Content) => (a && b ? isSame(a, b) : a === b)

const before = (file: KeptFile): Content => file.was?.at(-1) ?? null

export const oldestFirst = (files: KeptFile[]): KeptFile[] => [...files].sort((a, b) => a.turn - b.turn)

const nextTurn = (files: KeptFile[]): number => Math.max(0, ...files.map(({ turn }) => turn)) + 1

export const openFiles = (files: KeptFile[]): KeptFile[] => files.filter(({ place }) => place !== 'back')

export async function sharesOptions(api: ReadyApi, instanceId: string): Promise<boolean> {
  const instance = await api.appCommand<{ synced_options?: { game_options?: boolean } } | null>('plugin:instance|instance_get', { instanceId })
  return !!instance?.synced_options?.game_options && (await api.appCommand<{ game_options?: boolean }>('plugin:instance|instance_get_global_synced_options', {})).game_options !== false
}

export function diskOf(api: ReadyApi, instanceId: string): Disk {
  const change = async (path: string, command: string, args: Record<string, unknown>) => {
    if (path === OPTIONS && (await sharesOptions(api, instanceId))) throw new Error('every instance that shares its options would change')
    await api.appCommand(command, { instanceId, path, ...args })
  }
  return {
    async read(path) {
      try {
        return Uint8Array.from(await api.appCommand<number[]>('plugin:files|file_read', { instanceId, path }))
      } catch (e) {
        if (NOT_THERE.test(reasonOf(e))) return null
        throw e
      }
    },
    write: (path, bytes, isNew) => change(path, 'plugin:files|file_write', { bytes: [...bytes], createOnly: isNew }),
    remove: (path) => change(path, 'plugin:files|file_delete', { recursive: false }),
  }
}

export async function findPlace(api: ReadyApi, disk: Disk, file: KeptFile): Promise<void> {
  for (let look = 1; look <= LOOKS; look++) {
    try {
      const now = await disk.read(file.path)
      if (isAlike(now, file.mine)) file.place = 'back'
      else if (isAlike(now, before(file))) delete file.place
      return
    } catch {
      if (look < LOOKS) await new Promise<void>((resolve) => api.after(LOOK_AGAIN_MS, resolve))
    }
  }
}

export async function move(api: ReadyApi, disk: Disk, files: KeptFile[], chosen: KeptFile[], isBack: boolean, hooks: { save(): Promise<void>; stop(): string | null; failed(path: string, e: unknown): void }): Promise<KeptFile[]> {
  const steps: Array<{ file: KeptFile; found: Content; wanted: Content; place: KeptFile['place'] }> = []
  const tried: KeptFile[] = []
  for (const file of chosen) {
    let moved = file
    try {
      const found = await disk.read(file.path)
      const wanted = isBack ? file.mine : before(file)
      for (const other of files) if (other !== file && other.path === file.path) delete other.place
      if (isBack && !isAlike(found, wanted) && !(file.was && isAlike(found, before(file)))) file.was = [...(file.was ?? []), found]
      if (isAlike(found, wanted)) {
        if (isBack && file.was) file.place = 'back'
        else delete file.place
      } else {
        if (!isBack && found && !isAlike(found, file.mine)) {
          const twin = files.find((other) => other.path === file.path && isAlike(other.mine, found))
          moved = { ...file, mine: found, turn: nextTurn(files), was: [...(twin?.was ?? []), ...(file.was ?? [])] }
          delete file.place
          if (twin) files.splice(files.indexOf(twin), 1)
          files.push(moved)
        }
        steps.push({ file: moved, found, wanted, place: moved.place })
        moved.place = 'writing'
      }
    } catch (e) {
      hooks.failed(file.path, e)
    }
    tried.push(moved)
  }
  await hooks.save()
  for (const { file, found, wanted, place } of steps) {
    let isWritten = false
    try {
      const reason = hooks.stop()
      if (reason) throw new Error(reason)
      if (!isAlike(await disk.read(file.path), found)) throw new Error('the file was changed in between')
      isWritten = true
      if (wanted) await disk.write(file.path, wanted, !found)
      else await disk.remove(file.path)
    } catch (e) {
      hooks.failed(file.path, e)
    }
    if (isWritten || !isBack) await findPlace(api, disk, file)
    else file.place = place
  }
  await hooks.save()
  return tried
}

export async function closeFiles(api: ReadyApi, disk: Disk, files: KeptFile[]): Promise<{ files: KeptFile[]; isNews: boolean }> {
  const unsure = files.filter(({ place }) => place === 'writing')
  for (const file of unsure) await findPlace(api, disk, file)
  const isNews = unsure.some(({ place }) => place === 'back')
  return { files: isNews ? files : openFiles(files), isNews }
}

export function afterUpdate(files: KeptFile[], found: KeptFile[]): KeptFile[] {
  const older = openFiles(files).map(({ place: _place, was: _was, ...file }) => file)
  const turn = nextTurn(older)
  const isAgain = (file: KeptFile) => found.some(({ path, mine }) => path === file.path && isSame(mine, file.mine))
  return [...older.filter((file) => !isAgain(file)), ...found.map((file) => ({ ...file, turn }))]
}

export function entryAfter(entry: Entry, files: KeptFile[], tried: KeptFile[], isBack: boolean): Entry {
  const paths = (some: KeptFile[]) => [...new Set(some.map(({ path }) => path))]
  const open = openFiles(files).filter(({ waits }) => !waits)
  const yours = paths(open.filter(({ isYours }) => isYours)).length
  const back = files.filter(({ place }) => place === 'back').length
  const unsure = paths(files.filter(({ place }) => place === 'writing'))
  return { ...entry, state: back || unsure.length ? 'back' : 'ready', at: Date.now(), writing: null, back, yours, maybe: paths(open).length - yours, failed: paths(tried.filter(({ place }) => (isBack ? !place : place === 'back'))), unsure }
}
