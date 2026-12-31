import type { ReadyApi } from '../../../loader/src/api.ts'
import { loadVersions } from '../../shared/content.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { words } from '../../shared/words.ts'
import { openShelf, type Attempt, type Entry, type KeptFile, type Shelf } from './kept.ts'
import { isSame, isSettings, linesOf, onlyAdds } from './lines.ts'
import { afterUpdate, diskOf, each, entryAfter, reasonOf, wasBack } from './moves.ts'
import { crcOf, openPack, type Pack, type PackFile, type PackVersion } from './pack.ts'
import { createRecords, report, type Found, type Records } from './record.ts'

interface Job {
  job_id: string
  kind?: string
  status?: string
  phase?: string
  instance_id?: string | null
  target?: { instance_id?: string | null }
  rollback_error?: unknown
  finished?: string | null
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

interface Target {
  id: string
  to(own: string | null): string | null
  isHalf?: boolean
  isKept?: boolean
}

interface Run extends Attempt {
  key: string
  id: string
  packs: Promise<Packs> | null
  mine: Map<string, Uint8Array>
  isOver: boolean
  saved: Promise<void>
}

export type Keeper = Pick<Records, 'entry' | 'open' | 'close' | 'takeBack' | 'undo' | 'leave' | 'stay' | 'left'> & { arrive(id: string): void }

const KIND = 'install_pack_to_existing_instance'
const CREATED = 'create_modpack_instance'
const IMPORTED = 'imported_modpack'
const UPDATE = 'plugin:instance|instance_update_managed_modrinth_version'
const REPAIR = 'plugin:instance|instance_repair_managed_modrinth'
const INSTALL = 'plugin:install|install_pack_to_existing_instance'
const RETRY = 'plugin:install|install_job_retry'
const UNTOUCHED = ['preparing_instance', 'resolving_pack']
const NOTHING_WRITTEN = [...UNTOUCHED, 'downloading_pack_file']
const ENDED = ['succeeded', 'failed', 'interrupted', 'canceled']
const GET_JOB = 'plugin:install|install_job_get'
const NO_SUCH_JOB = /unknown install job/
const FOLDERS = ['', 'config', 'defaultconfigs', 'kubejs/config', 'shaderpacks']
const MOST_FILES = 6000
const MOST_BYTES = 256 * 1024
const MOST_KEPT = 8 * 1024 * 1024
const NO_JOB_MS = 60000
const SLOW_MS = 500
const STORE_MS = 1000
const LONGEST_WAIT_MS = 30000
const UNKNOWN: Packs = { old: null, next: null }

const runKey = ({ id, key }: Run) => `${id}\nrun\n${key}`
const mineKey = ({ id, key }: Run) => `${id}\nmine\n${key}`
const printsKey = (id: string) => `${id}\nprints`

const filesOf = (mine: Map<string, Uint8Array>) => [...mine].map(([path, bytes]): KeptFile => ({ path, mine: bytes, isYours: false, waits: false, alsoInPack: false, turn: 0 }))

const hasEnded = (job: Job): boolean => ENDED.includes(job.status ?? '')

const instanceOfJob = (job: Job): string | null => job.instance_id ?? job.target?.instance_id ?? null

export function createKeeper(api: ReadyApi, changed: (id: string) => void, shelf: Shelf = openShelf()): Keeper {
  const events = api.rootProvide<AppEvents>('modrinth:appEvents')
  if (typeof events?.on !== 'function') throw new Error('events of the app not reachable')
  const runs = new Map<string, Run>()
  const runsOf = (id: string) => [...runs.values()].filter((run) => run.id === id)
  const isQuiet = (id: string, own: Run[] = []) => [...runs.values()].every((run) => (run.id && run.id !== id) || own.includes(run))
  const whyNot = async (id: string) => (await whyNotNow(api, id)) || (isQuiet(id) ? '' : words.changing)
  const records = createRecords(api, shelf, whyNot, isQuiet, changed)
  const targets = new Map<string, string | null>()
  const keyOf = (path: string) => (api.facts.os === 'linux' ? path : path.toLowerCase())
  const failed = (what: string) => (e: unknown) => {
    report.lastError = reasonOf(e)
    api.report(`${what} (${report.lastError})`)
  }
  const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => api.after(ms, () => resolve(value)))
  const inTime = <T>(work: Promise<T>, otherwise: T, ms = LONGEST_WAIT_MS): Promise<T> => Promise.race([work.catch(() => otherwise), after(ms, otherwise)])

  const instanceOf = (id: string) => api.appCommand<Instance | null>('plugin:instance|instance_get', { instanceId: id })
  const packOf = async (version: string | null): Promise<Pack | null> => {
    if (!version) return null
    try {
      const found = (await loadVersions(api, [version])).get(version) as PackVersion | undefined
      return found ? await openPack(found) : null
    } catch (e) {
      report.lastError = reasonOf(e)
      return null
    }
  }
  const printsOf = async (id: string): Promise<Pack | null> => {
    const prints = await shelf.get<Array<[string, number]>>(printsKey(id)).catch(() => undefined)
    return prints ? { files: new Map(prints.map(([path, crc]) => [path, { path, crc, method: 0, packed: 0, at: 0, ends: 0 }])), read: async () => new Map() } : null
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

  const read = async (run: Run, target: Promise<Target | null>): Promise<boolean> => {
    const found = await target
    run.id = found?.id ?? ''
    const link = found && (await instanceOf(found.id))?.link
    if (!found || !link || link.type === 'shared_instance') {
      runs.delete(run.key)
      if (found) await shelf.put({ [runKey(run)]: undefined })
      return false
    }
    run.from = link.content_version_id ?? link.version_id ?? null
    run.to = found.to(run.from)
    if (found.isKept) return false
    await records.alone(run.id, async () => {})
    run.packs = packsOf(run.id, run.from, run.to)
    const known = await inTime(run.packs, UNKNOWN, SLOW_MS)
    const places = [...placesOf(known, known.old && known.next ? null : await listFiles(run.id)).values()]
    const disk = diskOf(api, run.id)
    let left = MOST_KEPT
    let isWhole = !found.isHalf && places.length <= MOST_FILES
    await each(places.slice(0, MOST_FILES), async ({ path, old, next }) => {
      const bytes = run.isOver ? undefined : await disk.read(path).catch(() => undefined)
      if (run.isOver || bytes === undefined) isWhole = false
      if (run.isOver || !bytes || bytes.includes(0)) return
      if (old || next) {
        const crc = crcOf(bytes)
        if (crc === old?.crc || crc === next?.crc) return
      }
      if (bytes.length > Math.min(left, MOST_BYTES)) isWhole = false
      else {
        left -= bytes.length
        run.mine.set(path, bytes)
      }
    })
    return isWhole
  }
  const attemptOf = ({ job, at, from, to, isPartial, isMixed }: Run): Attempt => ({ job, at, from, to, isPartial, isMixed })
  const save = async (run: Run) => {
    if (!run.id || !runs.has(run.key)) return
    await shelf.put({ [runKey(run)]: attemptOf(run), [mineKey(run)]: filesOf(run.mine) }).catch(failed('settings not stored before the update'))
  }
  const since = (run: Run) => Math.floor(run.at / 1000) * 1000
  const jobsOf = async (id: string) => {
    const all = await api.appCommand<Job[]>('plugin:install|install_job_list', { includeFinished: true })
    return all.filter((job) => job.kind === KIND && instanceOfJob(job) === id)
  }
  const jobOf = async (run: Run): Promise<Job | null> => {
    if (run.job) {
      return api.appCommand<Job>(GET_JOB, { jobId: run.job }).catch((e: unknown) => {
        if (NO_SUCH_JOB.test(reasonOf(e))) return null
        throw e
      })
    }
    const own = await jobsOf(run.id)
    return own.find((job) => !hasEnded(job)) ?? own.find((job) => Date.parse(job.finished ?? '') >= since(run)) ?? null
  }
  const changingJobs = async (run: Run): Promise<string[]> => {
    const isChanging = (job: Job) => job.rollback_error || (hasEnded(job) ? Date.parse(job.finished ?? '') >= since(run) : !UNTOUCHED.includes(job.phase ?? ''))
    return (await jobsOf(run.id)).filter(isChanging).map((job) => job.job_id)
  }
  const checkLater = (run: Run) =>
    api.after(run.at + NO_JOB_MS - Date.now(), () => {
      if (!run.job) void check(run.id)
    })
  const begin = (target: Promise<Target | null>): { run: Run; isStored: Promise<void> } => {
    const run: Run = { key: crypto.randomUUID(), id: '', job: null, at: Date.now(), from: null, to: null, packs: null, mine: new Map(), isPartial: true, isMixed: false, isOver: false, saved: Promise.resolve() }
    runs.set(run.key, run)
    let isEarly = false
    const reading = read(run, target)
      .then(async (isWhole) => {
        const changing = await changingJobs(run)
        const isCovered = runsOf(run.id).some((other) => other !== run && !other.isPartial && !other.isMixed && changing.includes(other.job ?? ''))
        run.isMixed = changing.length > 0
        run.isPartial = run.isMixed ? !isCovered : !isWhole || run.isOver
      })
      .catch((e: unknown) => {
        if (!run.id) runs.delete(run.key)
        failed('settings not read before the update')(e)
      })
    const tooSlow = after(STORE_MS, null).then(() => void (isEarly = run.isPartial))
    const isStored = Promise.race([reading, tooSlow]).then(() => save(run))
    run.saved = Promise.all([isStored, reading]).then(() => (isEarly ? save(run) : undefined))
    checkLater(run)
    return { run, isStored }
  }

  const placesFor = async (run: Run, files: KeptFile[]) => {
    const packs = await inTime(run.packs ?? packsOf(run.id, run.from, run.to), UNKNOWN)
    const places = placesOf(packs, files.map(({ path }) => path))
    const his = files.filter(({ path, mine }) => places.get(keyOf(path))?.old?.crc !== crcOf(mine))
    const wanted = his.flatMap(({ path }) => places.get(keyOf(path))?.old ?? [])
    const originals = wanted.length && packs.old ? await inTime<Map<string, Uint8Array> | null>(packs.old.read(wanted), null) : null
    return { places, his, originals }
  }
  const judge = (places: Map<string, Place>, originals: Map<string, Uint8Array> | null, replaced: Found[]): KeptFile[] =>
    replaced.flatMap(({ file, now }): KeptFile[] => {
      const place = places.get(keyOf(file.path))
      if (!place?.old) return [file]
      const mine = linesOf(file.path, file.mine)
      const original = originals?.get(place.old.path)
      const lines = original && linesOf(file.path, original)
      if (lines && isSame(lines, mine)) return []
      const waits = !!lines && !!now && onlyAdds(lines, mine)
      return [{ ...file, isYours: !!lines && !waits, waits, alsoInPack: !!place.next && place.next.crc !== place.old.crc }]
    })
  const settle = async (run: Run, isDone: boolean, group: Run[]) => {
    const { id } = run
    await run.saved
    const { places, his, originals } = await placesFor(run, filesOf(run.mine))
    const version = run.to ? (await inTime(loadVersions(api, [run.to]), new Map())).get(run.to)?.version_number : null
    const isPartial = !!records.entry(id)?.isPartial || (isDone && run.isPartial)
    const isRepair = !!run.to && run.to === run.from
    const next: Entry = { state: 'ready', at: Date.now(), how: isRepair ? 'repair' : 'update', version: version ?? null, yours: 0, maybe: 0, waits: false, isPartial, back: 0, failed: [], unsure: [] }
    const compare = async () => {
      const found = judge(places, originals, await records.differing(id, his))
      await records.markShared(id, found)
      const own = new Set(run.isPartial || run.isMixed ? [] : his.map(({ path }) => keyOf(path)))
      const kept = (await records.files(id)).filter((file) => !wasBack(file) || !own.has(keyOf(file.path)))
      const older = (await records.differing(id, kept)).map(({ file: { place: _place, was: _was, ...file } }): KeptFile => file)
      if (!runs.has(run.key) || !isQuiet(id, group)) return
      const files = afterUpdate(older, found)
      const over = { [runKey(run)]: undefined, [mineKey(run)]: undefined }
      report.isPartial = isPartial
      if (found.length || isPartial) await records.write(id, entryAfter(files.length > found.length ? { ...next, how: 'several' } : next, files), files, over)
      else await shelf.put(over)
      runs.delete(run.key)
    }
    await records.alone(id, () =>
      compare().catch((e: unknown) => {
        const own = records.entry(id) ?? next
        records.set(id, { ...own, state: own.state === 'back' ? 'back' : 'ready', isPartial: true })
        throw e
      }),
    )
  }
  const check = async (id: string): Promise<void> => {
    if (!id) return
    try {
      const own = runsOf(id)
      const over: Array<[Run, boolean]> = []
      for (const run of own) {
        if (!run.job && Date.now() < run.at + NO_JOB_MS) return
        const job = await jobOf(run)
        if (job && !run.job) await bind(run, job.job_id)
        if (job && !hasEnded(job)) return
        if (!job?.rollback_error) over.push([run, job?.status === 'succeeded'])
      }
      if (!over.length) return
      for (const [run, isDone] of over) await settle(run, isDone, own)
      await takePrints(id)
      await tidy()
    } catch (e) {
      failed('kept settings not compared')(e)
    }
  }
  const bind = async (run: Run, job: string) => {
    run.job = job
    targets.set(job, run.to)
    if (run.id && runs.has(run.key)) await shelf.put({ [runKey(run)]: attemptOf(run) }).catch(failed('the number of the update not stored'))
  }

  const tidy = async (gone?: string) => {
    const there = new Set((await api.appCommand<Instance[]>('plugin:instance|instance_list', {})).map(({ id }) => id))
    const idOf = (key: string) => key.split('\n')[0] ?? ''
    for (const id of new Set([...(await shelf.keys()).map(idOf), ...[...runs.values()].map((run) => run.id)])) {
      if (!id || there.has(id) || (!there.size && id !== gone)) continue
      for (const run of runsOf(id)) runs.delete(run.key)
      await records.alone(id, async () => {
        const keys = (await shelf.keys()).filter((key) => idOf(key) === id)
        await shelf.put(Object.fromEntries(keys.map((key) => [key, undefined])))
        records.set(id, null)
      })
    }
  }
  const takePrints = async (id: string) => {
    if ((await instanceOf(id))?.link?.type !== IMPORTED) return
    const disk = diskOf(api, id)
    const prints: Array<[string, number]> = []
    await each(await listFiles(id), async (path) => {
      const bytes = await disk.read(path).catch(() => null)
      if (bytes) prints.push([path, crcOf(bytes)])
    })
    await shelf.put({ [printsKey(id)]: prints })
  }

  const onJob = (job: Job) => {
    const id = instanceOfJob(job)
    if (id && job.kind === CREATED && job.status === 'succeeded') takePrints(id).catch(failed('settings of the new pack not noted'))
    for (const run of runs.values()) {
      if (run.job !== job.job_id) continue
      if (!NOTHING_WRITTEN.includes(job.phase ?? '')) run.isOver = true
      if (hasEnded(job)) void check(run.id)
    }
  }

  const checkWaiting = (id: string) =>
    records.alone(id, async () => {
      const entry = records.entry(id)
      if (entry?.state !== 'ready' || !entry.waits || (await whyNotNow(api, id))) return
      const played = Date.parse((await instanceOf(id))?.last_played ?? '')
      if (!(played >= Math.floor(entry.at / 1000) * 1000)) return
      const files = await records.files(id)
      const still = (await records.needed(id, files)).map((file) => ({ ...file, waits: false }))
      await records.write(id, entryAfter(entry, still), still)
    })
  const look = (id: string) => {
    checkWaiting(id).catch(failed('kept settings not compared again'))
    void check(id)
  }

  api.onDispose(events.on('install_job', (job: Job) => onJob(job)))
  api.onDispose(
    events.on('instance', ({ instance_id: id, event }: { instance_id: string; event: string }) => {
      if (event === 'removed') tidy(id).catch(failed('kept files not removed'))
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
  let newest: Run | null = null
  const follow = (command: string, targetOf: (args: unknown) => Promise<Target | null>) => {
    api.beforeCommand(command, (args) => {
      const { run, isStored } = begin(targetOf(args))
      newest = run
      return isStored
    })
    api.afterCommand(command, () => {
      const run = newest
      newest = null
      return (answer) => {
        const { job_id: number } = answer as Job
        if (run && number) void bind(run, number).then(() => run.saved).then(() => check(run.id))
      }
    })
  }
  const known = (toOf: (args: unknown) => Target['to']) => async (args: unknown) => {
    const id = textOf(args, 'instanceId')
    return id ? { id, to: toOf(args) } : null
  }
  follow(UPDATE, known((args) => () => textOf(args, 'versionId')))
  follow(REPAIR, known(() => (own) => own))
  follow(INSTALL, known((args) => () => textOf((args as { location?: unknown }).location, 'version_id')))
  follow(RETRY, async (args) => {
    const jobId = textOf(args, 'jobId')
    const job = jobId ? await api.appCommand<Job>(GET_JOB, { jobId }) : null
    const id = job && instanceOfJob(job)
    if (job?.kind !== KIND || !id) return null
    const isHalf = !!job.rollback_error
    const kept = isHalf && runsOf(id).find((run) => run.job === jobId)
    if (kept) await save(kept)
    for (const run of runsOf(id)) run.isOver = true
    return { id, to: () => targets.get(job.job_id) ?? null, isHalf, isKept: !!kept }
  })

  void records.ready.then(async () => {
    const keys = await shelf.keys()
    if (keys.length) await tidy()
    for (const key of keys) {
      const [id = '', kind, own = ''] = key.split('\n')
      const stored = kind === 'run' && !runs.has(own) ? await shelf.get<Attempt>(key) : undefined
      if (!stored) continue
      const files = await shelf.get<KeptFile[]>(`${id}\nmine\n${own}`)
      const run: Run = { ...stored, isPartial: stored.isPartial || !files, key: own, id, packs: null, mine: new Map(files?.map(({ path, mine }) => [path, mine])), isOver: true, saved: Promise.resolve() }
      runs.set(own, run)
      if (!run.job) checkLater(run)
    }
    for (const id of new Set([...runs.values()].map((run) => run.id))) void check(id)
  }).catch(failed('the last update not looked at again'))

  return { ...records, arrive: look }
}
