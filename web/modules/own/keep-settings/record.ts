import type { ReadyApi } from '../../../loader/src/api.ts'
import { isEqual, type Entry, type KeptFile, type Shelf } from './kept.ts'
import { isLike, isOptions } from './lines.ts'
import { diskOf, each, entryAfter, lookAgain, move, reasonOf, sharesOptions, wasBack, type Content } from './moves.ts'
import { strings } from './strings.ts'

export interface Found {
  file: KeptFile
  now: Content | undefined
}

export interface Records {
  ready: Promise<void>
  entry(id: string): Entry | null
  set(id: string, entry: Entry | null): void
  alone<T>(id: string, work: () => Promise<T>): Promise<T>
  files(id: string): Promise<KeptFile[]>
  differing(id: string, files: KeptFile[]): Promise<Found[]>
  needed(id: string, files: KeptFile[]): Promise<KeptFile[]>
  markShared(id: string, files: KeptFile[]): Promise<void>
  write(id: string, entry: Entry, files: KeptFile[], more?: Record<string, unknown>): Promise<void>
  open(id: string): Promise<Found[] | null>
  close(id: string): Promise<void>
  takeBack(id: string, seen: Entry, picked: KeptFile[]): Promise<string>
  undo(id: string): Promise<string>
  leave(id: string, seen: Entry): void
  stay(id: string): void
  left(id: string): Promise<void>
}

export const report = { kept: 0, isPartial: false, lastError: null as string | null }

const entryKey = (id: string) => `${id}\nentry`
const filesKey = (id: string) => `${id}\nfiles`

const onOffer = (entry: Entry, files: KeptFile[]): Entry => ({ ...entryAfter(entry, files), state: 'ready', unsure: [] })

export function createRecords(api: ReadyApi, shelf: Shelf, whyNot: (id: string) => Promise<string>, isQuiet: (id: string) => boolean, changed: (id: string) => void): Records {
  const entries = new Map<string, Entry>()
  const queues = new Map<string, Promise<unknown>>()
  const failed = (what: string) => (e: unknown) => {
    report.lastError = reasonOf(e)
    api.report(`${what} (${report.lastError})`)
  }
  const entry = (id: string) => entries.get(id) ?? null
  const set = (id: string, next: Entry | null) => {
    if (next) entries.set(id, next)
    else entries.delete(id)
    changed(id)
  }
  const alone = <T>(id: string, work: () => Promise<T>): Promise<T> => {
    const mine = (queues.get(id) ?? ready).then(work)
    const done = mine.then(
      () => {},
      () => {},
    )
    queues.set(id, done)
    void done.then(() => {
      if (queues.get(id) === done) queues.delete(id)
    })
    return mine
  }

  const files = async (id: string) => (await shelf.get<KeptFile[]>(filesKey(id))) ?? []
  const write = async (id: string, next: Entry, left: KeptFile[], more: Record<string, unknown> = {}) => {
    const isOver = !left.length && !next.isPartial
    await shelf.put({ [entryKey(id)]: isOver ? undefined : next, [filesKey(id)]: left.length ? left : undefined, ...more })
    report.kept = left.length
    set(id, isOver ? null : next)
  }
  const differing = async (id: string, kept: KeptFile[]): Promise<Found[]> => {
    const disk = diskOf(api, id)
    const onDisk = new Map<string, Content | undefined>()
    await each([...new Set(kept.map(({ path }) => path))], async (path) => void onDisk.set(path, await disk.read(path).catch(() => undefined)))
    return kept.map((file) => ({ file, now: onDisk.get(file.path) })).filter(({ file, now }) => now === undefined || !isLike(file.path, now, file.mine))
  }
  const needed = async (id: string, kept: KeptFile[]) => {
    const found = await differing(id, kept)
    return isQuiet(id) ? found.map(({ file }) => file) : kept
  }
  const markShared = async (id: string, kept: KeptFile[]) => {
    const options = kept.filter(({ path }) => isOptions(path))
    if (!options.length) return
    const isShared = (await sharesOptions(api, id).catch(() => undefined)) === true
    for (const file of options) file.isShared = isShared
  }

  const change = (id: string, seen: Entry | null, isBack: boolean, choose: (kept: KeptFile[]) => KeptFile[]) =>
    alone(id, async () => {
      const own = entry(id)
      if (!own || (seen && own !== seen)) return ''
      const why = await whyNot(id)
      if (why) return why
      const kept = await files(id)
      const from: Entry = { ...own, at: Date.now() }
      let missed: string[]
      try {
        missed = await move(api, diskOf(api, id), kept, choose(kept), isBack, {
          save: () => shelf.put({ [entryKey(id)]: entryAfter(from, kept), [filesKey(id)]: kept }),
          stop: () => whyNot(id),
          report(path, e) {
            report.lastError = `${path}: ${reasonOf(e)}`
          },
        })
      } catch (e) {
        failed('no copy stored, so no settings file changed')(e)
        return strings.notStored
      }
      const left = [...kept.filter(({ place }) => place), ...(await needed(id, kept.filter(({ place }) => !place)))]
      const next = entryAfter(from, left, missed)
      await write(id, next, left).catch((e: unknown) => {
        failed('what became of the settings files not stored')(e)
        set(id, next)
      })
      return ''
    })

  const restore = async (id: string) =>
    alone(id, async () => {
      const own = entry(id)
      if (!own?.unsure.length) return
      const kept = await files(id)
      await lookAgain(api, diskOf(api, id), kept)
      await write(id, entryAfter(own, kept), kept)
    })
  const ready: Promise<void> = (async () => {
    for (const key of await shelf.keys()) {
      const [id = '', kind] = key.split('\n')
      const stored = kind === 'entry' ? await shelf.get<Entry>(key) : undefined
      if (!stored) continue
      entries.set(id, stored)
      changed(id)
    }
  })().catch(failed('kept settings not read'))
  void ready.then(() => {
    for (const id of entries.keys()) restore(id).catch(failed('settings files not looked at again'))
  })

  return {
    ready,
    entry,
    set,
    alone,
    files,
    differing,
    needed,
    markShared,
    write,
    open: (id) =>
      alone(id, async () => {
        const own = entry(id)
        if (own?.state !== 'ready') return null
        const kept = await files(id)
        const isNews = await lookAgain(api, diskOf(api, id), kept)
        await markShared(id, kept)
        const found = isNews ? [] : await differing(id, kept)
        const left = isNews || !isQuiet(id) ? kept : found.map(({ file }) => file)
        const next = isNews ? entryAfter(own, left) : onOffer(own, left)
        if (left.length < kept.length || !isEqual(next, own)) await write(id, next, left)
        return isNews ? null : found.filter(({ file }) => !file.waits && !wasBack(file))
      }),
    close: (id) =>
      alone(id, async () => {
        const own = entry(id)
        if (!own) return
        const kept = await files(id)
        const isNews = await lookAgain(api, diskOf(api, id), kept)
        if (isNews) return write(id, entryAfter(own, kept), kept)
        const left = await needed(id, kept)
        for (const file of left) if (file.place === 'back') file.place = 'done'
        await write(id, onOffer({ ...own, isPartial: false }, left), left)
      }),
    takeBack: (id, seen, picked) => change(id, seen, true, (kept) => kept.filter(({ path, turn }) => picked.some((one) => one.path === path && one.turn === turn))),
    undo: (id) => change(id, null, false, (kept) => kept.filter(({ place }) => place && place !== 'done')),
    leave(id, seen) {
      if (entry(id) === seen) set(id, { ...seen, state: 'leaving' })
    },
    stay(id) {
      const own = entry(id)
      if (own?.state === 'leaving') set(id, { ...own, state: 'ready' })
    },
    left: (id) =>
      alone(id, async () => {
        if (entry(id)?.state !== 'leaving') return
        set(id, null)
        await shelf.put({ [entryKey(id)]: undefined, [filesKey(id)]: undefined })
      }),
  }
}
