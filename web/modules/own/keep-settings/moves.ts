import type { ReadyApi } from '../../../loader/src/api.ts'
import type { Entry, KeptFile } from './kept.ts'
import { isSame } from './lines.ts'

export type Content = Uint8Array | null

export interface Disk {
  read(path: string): Promise<Content>
  write(path: string, bytes: Uint8Array, isNew: boolean): Promise<void>
  remove(path: string): Promise<void>
}

const NOT_THERE = /os error [23]\b/
const LOOKS = 4
const LOOK_AGAIN_MS = 250

export const reasonOf = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e))

const isAlike = (a: Content, b: Content) => (a && b ? isSame(a, b) : a === b)

const before = (file: KeptFile): Content => file.was?.at(-1) ?? null

export function openFiles(files: KeptFile[]): KeptFile[] {
  const isBack = new Set(files.filter(({ place }) => place === 'back').map(({ path }) => path))
  return files.filter(({ path }) => !isBack.has(path))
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
    write: (path, bytes, isNew) => api.appCommand('plugin:files|file_write', { instanceId, path, bytes: [...bytes], createOnly: isNew }),
    remove: (path) => api.appCommand('plugin:files|file_delete', { instanceId, path, recursive: false }),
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
  const steps: Array<{ file: KeptFile; found: Content; wanted: Content }> = []
  const tried: KeptFile[] = []
  for (const file of chosen) {
    let moved = file
    try {
      const found = await disk.read(file.path)
      const wanted = isBack ? file.mine : before(file)
      if (isBack && !isAlike(found, wanted) && !(file.was && isAlike(found, before(file)))) file.was = [...(file.was ?? []), found]
      if (isAlike(found, wanted)) {
        if (isBack && file.was) file.place = 'back'
        else delete file.place
      } else {
        if (!isBack && found && !isAlike(found, file.mine)) {
          moved = { ...file, mine: found }
          delete file.place
          files.push(moved)
        }
        moved.place = 'writing'
        steps.push({ file: moved, found, wanted })
      }
    } catch (e) {
      hooks.failed(file.path, e)
    }
    tried.push(moved)
  }
  await hooks.save()
  for (const { file, found, wanted } of steps) {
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
    if (isWritten) await findPlace(api, disk, file)
    else if (isBack) delete file.place
    else file.place = 'back'
  }
  await hooks.save()
  return tried
}

export function entryAfter(entry: Entry, files: KeptFile[], tried: KeptFile[], isBack: boolean): Entry {
  const paths = (some: KeptFile[]) => [...new Set(some.map(({ path }) => path))]
  const open = openFiles(files).filter(({ waits }) => !waits)
  const yours = paths(open.filter(({ isYours }) => isYours)).length
  const back = files.filter(({ place }) => place === 'back').length
  const unsure = paths(files.filter(({ place }) => place === 'writing'))
  return { ...entry, state: back || unsure.length ? 'back' : 'ready', at: Date.now(), writing: null, back, yours, maybe: paths(open).length - yours, failed: paths(tried.filter(({ place }) => (isBack ? !place : place === 'back'))), unsure }
}
