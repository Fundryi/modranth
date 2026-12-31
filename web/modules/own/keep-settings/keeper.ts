import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { loadVersions } from '../../shared/content.ts'
import { dropKept, keptKeys, readKept, readPrints, writeKept, writePrints, type Entry, type KeptFile, type Running } from './kept.ts'
import { isSame, isSettings, linesOf, onlyAdds } from './lines.ts'
import { crcOf, openPack, type Pack, type PackFile, type PackVersion } from './pack.ts'

interface Job {
  job_id: string
  kind?: string
  status?: string
  phase?: string
  instance_id?: string | null
  target?: { instance_id?: string | null }
  rollback_error?: unknown
}

interface Instance {
  id: string
  last_played?: string | null
  link?: { type?: string; version_id?: string | null; content_version_id?: string | null } | null
}

interface AppFile {
  name: string
  type: string
  size?: number | null
}

interface AppEvents {
  on(type: string, fn: (payload: never) => void): () => void
}

interface Packs {
  old: Pack | null
  next: Pack | null
}

interface Place {
  path: string
  old?: PackFile
  next?: PackFile
}

interface Run {
  id: string
  from: string | null
  to: string | null
  packs: Promise<Packs>
  mine: Map<string, Uint8Array>
  hasJob: boolean
  isOver: boolean
  isPartial: boolean
  done: Promise<void>
  noted: Promise<void>
}

export interface Keeper {
  entry(id: string): Entry | null
  set(id: string, entry: Entry): void
  forget(id: string): void
  readFile(id: string, path: string): Promise<Uint8Array | null>
  arrive(id: string): void
}

const ENTRIES = 'kept.updates'
const RUNNING = 'kept.running'
const KIND = 'install_pack_to_existing_instance'
const CREATED = 'create_modpack_instance'
const IMPORTED = 'imported_modpack'
const UPDATE = 'plugin:instance|instance_update_managed_modrinth_version'
const REPAIR = 'plugin:instance|instance_repair_managed_modrinth'
const INSTALL = 'plugin:install|install_pack_to_existing_instance'
const RETRY = 'plugin:install|install_job_retry'
const BEFORE_CHANGES = ['preparing_instance', 'resolving_pack', 'downloading_pack_file']
const FAILED = ['failed', 'interrupted', 'canceled']
const FOLDERS = ['', 'config', 'defaultconfigs', 'kubejs/config', 'shaderpacks']
const AT_ONCE = 12
const MOST_FILES = 6000
const MOST_BYTES = 256 * 1024
const MOST_KEPT = 8 * 1024 * 1024
const NO_JOB_MS = 60000
const SLOW_MS = 500
const UNKNOWN: Packs = { old: null, next: null }

export const report = { kept: 0, isPartial: false, lastError: null as string | null }

async function each<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const left = items.values()
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (const item of left) await work(item)
    }),
  )
}

const pendingKey = (id: string) => `${id}\nrunning`
const printsKey = (id: string) => `${id}\nprints`

const instanceOfJob = (job: Job): string | null => job.instance_id ?? job.target?.instance_id ?? null

export function createKeeper(api: ReadyApi, changed: () => void): Keeper {
  const events = api.rootProvide<AppEvents>('modrinth:appEvents')
  if (typeof events?.on !== 'function') throw new Error('events of the app not reachable')
  const runs = new Map<string, Run>()
  const keyOf = (path: string) => (api.facts.os === 'linux' ? path : path.toLowerCase())
  const load = <T>(key: string): Record<string, T> => {
    const stored = api.stored<Record<string, T>>(key)
    return stored && typeof stored === 'object' ? Object.fromEntries(Object.entries(stored).filter(([, value]) => value && typeof value === 'object')) : {}
  }
  let entries = load<Entry>(ENTRIES)
  let running = load<Running>(RUNNING)

  const put = <T>(key: string, all: Record<string, T>, id: string, value: T | null): Record<string, T> => {
    const { [id]: _before, ...rest } = all
    const next = value ? { ...rest, [id]: value } : rest
    api.store(key, Object.keys(next).length ? next : null)
    return next
  }
  const setEntry = (id: string, entry: Entry | null) => {
    entries = put(ENTRIES, entries, id, entry)
    changed()
  }
  const setRunning = (id: string, now: Running | null) => {
    running = put(RUNNING, running, id, now)
  }
  const failed = (what: string) => (e: unknown) => {
    report.lastError = message(e)
    api.report(`${what} (${message(e)})`)
  }
  const forget = (id: string) => {
    if (entries[id]) setEntry(id, null)
    dropKept(id).catch(failed('kept files not removed'))
  }
  const forgetRunning = (id: string) => {
    setRunning(id, null)
    dropKept(pendingKey(id)).catch(failed('kept files not removed'))
  }

  const instanceOf = (id: string) => api.appCommand<Instance | null>('plugin:instance|instance_get', { instanceId: id })
  const readFile = (id: string, path: string) =>
    api.appCommand<number[]>('plugin:files|file_read', { instanceId: id, path }).then(
      (bytes) => Uint8Array.from(bytes),
      () => null,
    )
  const packOf = async (version: string | null): Promise<Pack | null> => {
    if (!version) return null
    try {
      const found = (await loadVersions(api, [version])).get(version) as PackVersion | undefined
      return found ? await openPack(found) : null
    } catch (e) {
      report.lastError = message(e)
      return null
    }
  }
  const printsOf = async (id: string): Promise<Pack | null> => {
    const prints = await readPrints(printsKey(id)).catch(() => null)
    return prints && { files: new Map(prints.map(([path, crc]) => [path, { path, crc, method: 0, packed: 0, at: 0, ends: 0 }])), read: async () => new Map() }
  }
  const packsOf = async (id: string, from: string | null, to: string | null): Promise<Packs> => {
    const isRepair = from !== null && to === from
    const [old, next] = await Promise.all([from ? packOf(from) : printsOf(id), isRepair ? null : packOf(to)])
    return { old, next: isRepair ? old : next }
  }
  const listFiles = async (id: string): Promise<string[]> => {
    const found: string[] = []
    for (let folders = FOLDERS; folders.length && found.length < MOST_FILES; ) {
      const inside: string[] = []
      await each(folders, async (folder) => {
        const files = await api.appCommand<AppFile[]>('plugin:files|file_list', { instanceId: id, path: folder }).catch(() => [])
        for (const { name, type, size } of files) {
          const path = folder ? `${folder}/${name}` : name
          if (type === 'directory') {
            if (folder && folder !== 'shaderpacks') inside.push(path)
          } else if (type === 'file' && (size ?? 0) <= MOST_BYTES && isSettings(path)) found.push(path)
        }
      })
      folders = inside
    }
    return found
  }
  const placesOf = ({ old, next }: Packs, paths: string[] | null): Map<string, Place> => {
    const places = new Map((paths ?? []).map((path): [string, Place] => [keyOf(path), { path }]))
    const add = (pack: Pack | null, more: (file: PackFile) => Partial<Place>) => {
      for (const [path, file] of pack?.files ?? []) {
        const known = places.get(keyOf(path))
        if (known) Object.assign(known, more(file))
        else if (!paths && isSettings(path)) places.set(keyOf(path), { path, ...more(file) })
      }
    }
    add(old, (file) => ({ old: file }))
    add(next, (file) => ({ next: file }))
    return places
  }

  const read = async (run: Run, wanted: (own: string | null) => string | null) => {
    const link = (await instanceOf(run.id))?.link
    if (!link || link.type === 'shared_instance') return void runs.delete(run.id)
    run.from = link.content_version_id ?? link.version_id ?? null
    run.to = wanted(run.from)
    run.packs = packsOf(run.id, run.from, run.to)
    const inTime = await Promise.race([run.packs, new Promise<Packs>((resolve) => api.after(SLOW_MS, () => resolve(UNKNOWN)))])
    const places = [...placesOf(inTime, inTime.old && inTime.next ? null : await listFiles(run.id)).values()]
    let left = MOST_KEPT
    await each(places.slice(0, MOST_FILES), async ({ path, old, next }) => {
      if (run.isOver) return
      const bytes = await readFile(run.id, path)
      if (!bytes && old && run.hasJob) run.isPartial = true
      if (run.isOver || !bytes || bytes.includes(0)) return
      if (old || next) {
        const crc = crcOf(bytes)
        if (crc === old?.crc || crc === next?.crc) return
      }
      left -= bytes.length
      if (left < 0 || bytes.length > MOST_BYTES) run.isPartial = true
      else run.mine.set(path, bytes)
    })
    if (run.isOver || places.length > MOST_FILES) run.isPartial = true
  }
  const start = (id: string, wanted: (own: string | null) => string | null): Promise<void> => {
    const run: Run = { id, from: null, to: null, packs: Promise.resolve(UNKNOWN), mine: new Map(), hasJob: false, isOver: false, isPartial: false, done: Promise.resolve(), noted: Promise.resolve() }
    runs.set(id, run)
    run.done = read(run, wanted).catch((e: unknown) => {
      run.isPartial = true
      failed('settings not read before the update')(e)
    })
    api.after(NO_JOB_MS, () => {
      if (!run.hasJob && runs.get(id) === run) runs.delete(id)
    })
    return run.done
  }

  const note = async (run: Run, job: string) => {
    await run.done
    if (runs.get(run.id) !== run) return
    const own = new Set([...run.mine.keys()].map(keyOf))
    const stranded = running[run.id] ? await readKept(pendingKey(run.id)) : []
    const mine = [...run.mine].map(([path, bytes]): KeptFile => ({ path, mine: bytes, isYours: false, waits: false, alsoInPack: false }))
    await writeKept(pendingKey(run.id), [...mine, ...stranded.filter(({ path }) => !own.has(keyOf(path)))])
    setRunning(run.id, { job, from: run.from, to: run.to, isPartial: run.isPartial })
  }

  const replacedOf = async (id: string, files: KeptFile[]) => {
    const replaced: Array<{ file: KeptFile; mine: string[]; now: string[] | null }> = []
    await each(files, async (file) => {
      const bytes = await readFile(id, file.path)
      if (bytes && isSame(bytes, file.mine)) return
      const mine = linesOf(file.path, file.mine)
      const now = bytes && linesOf(file.path, bytes)
      if (!now || !isSame(now, mine)) replaced.push({ file, mine, now })
    })
    return replaced
  }
  const judge = async (id: string, packs: Packs, files: KeptFile[]): Promise<KeptFile[]> => {
    const places = placesOf(packs, files.map(({ path }) => path))
    const replaced = await replacedOf(id, files.filter(({ path, mine }) => places.get(keyOf(path))?.old?.crc !== crcOf(mine)))
    const wanted = replaced.flatMap(({ file }) => places.get(keyOf(file.path))?.old ?? [])
    const originals = wanted.length && packs.old ? await packs.old.read(wanted).catch(() => null) : null
    return replaced.flatMap(({ file, mine, now }): KeptFile[] => {
      const place = places.get(keyOf(file.path))
      if (!place?.old) return [file]
      const original = originals?.get(place.old.path)
      const lines = original && linesOf(file.path, original)
      if (lines && isSame(lines, mine)) return []
      const waits = !!lines && now !== null && onlyAdds(lines, mine)
      return [{ ...file, isYours: !waits, waits, alsoInPack: !!place.next && place.next.crc !== place.old.crc }]
    })
  }
  const store = async (id: string, entry: Entry, files: KeptFile[]) => {
    if (!files.length && !entry.isPartial) return forget(id)
    await writeKept(id, files)
    const yours = files.filter((file) => file.isYours).length
    const waiting = files.filter((file) => file.waits).length
    report.kept = files.length
    setEntry(id, { ...entry, state: 'ready', yours, maybe: files.length - yours - waiting, waits: waiting > 0 })
  }
  const tidy = async () => {
    const there = new Set((await api.appCommand<Instance[]>('plugin:instance|instance_list', {})).map(({ id }) => id))
    if (!there.size) return
    for (const id of Object.keys(entries)) if (!there.has(id)) setEntry(id, null)
    for (const id of Object.keys(running)) if (!there.has(id)) setRunning(id, null)
    for (const key of await keptKeys()) if (!there.has(key.split('\n')[0] ?? '')) await dropKept(key)
  }
  const takePrints = async (id: string) => {
    if ((await instanceOf(id))?.link?.type !== IMPORTED) return
    const prints: Array<[string, number]> = []
    await each(await listFiles(id), async (path) => {
      const bytes = await readFile(id, path)
      if (bytes) prints.push([path, crcOf(bytes)])
    })
    await writePrints(printsKey(id), prints)
  }
  const settle = async (id: string, job: string) => {
    const run = runs.get(id)
    await run?.noted
    if (run && runs.get(id) === run) runs.delete(id)
    const now = running[id]
    if (now?.job !== job) return
    const files = await readKept(pendingKey(id))
    const found = files.length ? await judge(id, await (run?.packs ?? packsOf(id, now.from, now.to)), files) : []
    const version = now.to ? (await loadVersions(api, [now.to]).catch(() => null))?.get(now.to)?.version_number : null
    const before = entries[id]
    const own = new Set(files.map(({ path }) => keyOf(path)))
    const older = before?.state === 'ready' ? (await replacedOf(id, (await readKept(id)).filter(({ path }) => !own.has(keyOf(path))))).map(({ file }) => file) : []
    report.isPartial = now.isPartial
    await store(id, { state: 'ready', at: Date.now(), how: older.length ? 'several' : now.to && now.to === now.from ? 'repair' : 'update', version: version ?? null, yours: 0, maybe: 0, waits: false, isPartial: now.isPartial }, [...found, ...older])
    forgetRunning(id)
    await takePrints(id)
    await tidy()
  }
  const stop = async (id: string, job: Job) => {
    const run = runs.get(id)
    await run?.noted
    if (run && runs.get(id) === run) runs.delete(id)
    if (running[id]?.job === job.job_id && !job.rollback_error) await dropKept(pendingKey(id))
  }

  const onJob = (job: Job) => {
    const id = instanceOfJob(job)
    if (id && job.kind === CREATED && job.status === 'succeeded') takePrints(id).catch(failed('settings of the new pack not noted'))
    if (!id || job.kind !== KIND) return
    const run = runs.get(id)
    if (run && !run.hasJob) {
      run.hasJob = true
      run.noted = note(run, job.job_id).catch(failed('settings not kept'))
    }
    if (run && !BEFORE_CHANGES.includes(job.phase ?? '')) run.isOver = true
    if (!run && running[id]?.job !== job.job_id) return
    if (job.status === 'succeeded') settle(id, job.job_id).catch(failed('kept settings not compared'))
    else if (FAILED.includes(job.status ?? '')) stop(id, job).catch(failed('kept settings not removed'))
  }

  const checkWaiting = async (id: string) => {
    const entry = entries[id]
    if (entry?.state !== 'ready' || !entry.waits) return
    const played = Date.parse((await instanceOf(id))?.last_played ?? '')
    if (!(played > entry.at)) return
    const files = await readKept(id)
    const still = new Set((await replacedOf(id, files.filter((file) => file.waits))).map(({ file }) => file.path))
    if (entries[id] === entry) await store(id, entry, files.flatMap((file) => (!file.waits ? [file] : still.has(file.path) ? [{ ...file, waits: false }] : [])))
  }
  const look = (id: string) => void checkWaiting(id).catch(failed('kept settings not compared again'))

  api.onDispose(events.on('install_job', (job: Job) => onJob(job)))
  api.onDispose(
    events.on('instance', ({ instance_id: id, event }: { instance_id: string; event: string }) => {
      if (event !== 'removed') return
      if (entries[id]) setEntry(id, null)
      if (running[id]) setRunning(id, null)
      Promise.all([id, pendingKey(id), printsKey(id)].map(dropKept)).catch(failed('kept files not removed'))
    }),
  )
  api.onDispose(
    events.on('process', ({ instance_id: id, event }: { instance_id: string; event: string }) => {
      if (event === 'finished') look(id)
    }),
  )

  const textOf = (args: unknown, name: string): string | null => {
    const value = (args as Record<string, unknown> | null | undefined)?.[name]
    return typeof value === 'string' ? value : null
  }
  const hold = (command: string, wanted: (args: unknown) => (own: string | null) => string | null) =>
    api.beforeCommand(command, (args) => {
      const id = textOf(args, 'instanceId')
      return id ? start(id, wanted(args)) : null
    })
  hold(UPDATE, (args) => () => textOf(args, 'versionId'))
  hold(REPAIR, () => (own) => own)
  hold(INSTALL, (args) => () => textOf((args as { location?: unknown }).location, 'version_id'))
  api.beforeCommand(RETRY, (args) => {
    const jobId = textOf(args, 'jobId')
    if (!jobId) return null
    return api.appCommand<Job>('plugin:install|install_job_get', { jobId }).then((job) => {
      const id = instanceOfJob(job)
      return job.kind === KIND && id ? start(id, () => (running[id]?.job === jobId ? running[id].to : null)) : undefined
    })
  })

  for (const [id, { state }] of Object.entries(entries)) if (state === 'leaving') forget(id)
  for (const [id, { job }] of Object.entries(running)) {
    api
      .appCommand<Job>('plugin:install|install_job_get', { jobId: job })
      .then(onJob)
      .catch(() => forgetRunning(id))
  }
  api.onStored(ENTRIES, () => {
    entries = load(ENTRIES)
    changed()
  })

  return { entry: (id) => entries[id] ?? null, set: setEntry, forget, readFile, arrive: look }
}
