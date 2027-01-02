import type { ReadyApi } from '../../../loader/src/api.ts'
import { loadVersions } from '../../shared/content.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { askProgram, newToken } from '../../shared/jobs.ts'
import { createQueue } from '../../shared/queue.ts'
import { words } from '../../shared/words.ts'
import { isOptions } from './lines.ts'
import { strings } from './strings.ts'
import { entryOf, hasPlayed, isLike, isTaken, judge, merge, needed, onOffer, unwritten, type Copy, type Disk, type Entry, type Version } from './versions.ts'

interface Job {
  job_id: string
  kind?: string
  status?: string
  instance_id?: string | null
  target?: { instance_id?: string | null }
  rollback_error?: unknown
}

interface Instance {
  id: string
  last_played?: string | null
  link?: { type?: string; version_id?: string | null; content_version_id?: string | null } | null
  synced_options?: { game_options?: boolean }
}

interface Attempt {
  job: string
  from: string | null
  at: number
  isMerged?: boolean
}

interface Row {
  entry: Entry | null
  attempts: Record<string, Attempt>
  isNoted: boolean
}

interface Look {
  state: Version[]
  copies: Record<string, Copy>
  now: Disk
}

interface AppEvents {
  on(type: string, fn: (payload: never) => void): () => void
}

const ROWS = 'kept.settings'
const UPDATE = 'install_pack_to_existing_instance'
const CREATED = 'create_modpack_instance'
const IMPORTED = 'imported_modpack'
const ACTIVE = ['queued', 'running']
export const BACK_MS = 7 * 86400e3
const NO_SUCH_JOB = /unknown install job/
const LOOKS = 4
const LOOK_AGAIN_MS = 250

export const report = { kept: 0, isPartial: false, lastError: null as string | null }

const reasonOf = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e))

const folderOf = (id: string) => id.replace(/[^a-z0-9]/gi, '-')
const versionOf = (instance: Instance | null) => instance?.link?.content_version_id ?? instance?.link?.version_id ?? null
const playedOf = (instance: Instance | null) => Date.parse(instance?.last_played ?? '') || 0
const bytesOf = (text: string) => Array.from(text, (letter) => letter.charCodeAt(0))

export function createKeeper(api: ReadyApi, changed: (id: string) => void) {
  const events = api.rootProvide<AppEvents>('modrinth:appEvents')
  if (typeof events?.on !== 'function') throw new Error('events of the app not reachable')
  const rows = new Map(Object.entries(api.stored<Record<string, Row>>(ROWS) ?? {}))
  const running = new Map<string, Promise<unknown>>()
  const ended = new Map<string, string>()
  const alone = createQueue<string>()
  const going = new Set<string>()
  let root = ''
  let latest = 0

  const failed = (what: string) => (e: unknown) => {
    report.lastError = reasonOf(e)
    api.report(`${what} (${report.lastError})`)
  }
  const nextTime = () => (latest = Math.max(latest + 1, Date.now()))
  const entry = (id: string) => rows.get(id)?.entry ?? null
  const set = (id: string, change: Partial<Row> | null) => {
    const row: Row | null = change && { entry: null, attempts: {}, isNoted: false, ...rows.get(id), ...change }
    if (JSON.stringify(row) === JSON.stringify(rows.get(id))) return
    if (row && (row.entry || row.isNoted || Object.keys(row.attempts).length)) rows.set(id, row)
    else rows.delete(id)
    api.store(ROWS, Object.fromEntries(rows))
    changed(id)
  }

  const instanceOf = (id: string) => api.appCommand<Instance | null>('plugin:instance|instance_get', { instanceId: id })
  const rootOf = async (): Promise<string> => {
    if (!root) {
      const { custom_dir: next, prev_custom_dir: current } = await api.appCommand<{ custom_dir: string; prev_custom_dir?: string | null }>('plugin:settings|settings_get', {})
      root = current ?? next
    }
    return root
  }
  const ask = async (id: string, question: Record<string, unknown>): Promise<Look> => {
    const folder = question.gone ? '' : await api.appCommand<string>('plugin:instance|instance_get_full_path', { instanceId: id })
    return askProgram<Look & { [detail: string]: unknown }>(api, 'kept', await rootOf(), { id: folderOf(id), folder, ...question })
  }
  const sharesOptions = async (instance: Instance | null) => {
    const own = instance?.synced_options?.game_options
    return own ? (await api.appCommand<{ game_options?: boolean }>('plugin:instance|instance_get_global_synced_options', {})).game_options : own
  }
  const attemptsOf = (id: string) => rows.get(id)?.attempts ?? {}
  const isChanging = (id: string) => Object.values(attemptsOf(id)).some(({ job }) => running.has(job))
  const stillNeeded = (id: string, files: Version[], now: Disk) => (isChanging(id) ? files : needed(files, now))
  const whyNot = async (id: string) => (await whyNotNow(api, id)) || (Object.keys(attemptsOf(id)).length ? words.changing : '')

  const tell = async (id: string, base: Entry, files: Version[], now: Disk, missed: string[] = [], merged: string[] = []) => {
    const instance = await instanceOf(id)
    const isShared = (await sharesOptions(instance).catch(() => undefined)) === true
    const next = entryOf(base, files, now, playedOf(instance), isShared, missed)
    report.kept = files.length
    report.isPartial = next.isPartial
    const attempts = Object.entries(attemptsOf(id)).map(([name, attempt]): [string, Attempt] => [name, merged.includes(name) ? { ...attempt, isMerged: true } : attempt])
    set(id, { entry: files.length || next.isPartial ? { ...next, state: base.state === 'leaving' && entry(id)?.state === 'leaving' ? 'leaving' : next.state } : null, attempts: Object.fromEntries(attempts) })
    return { files: onOffer(files, now, playedOf(instance), isShared), now, isShared: isShared && needed(files, now).some(({ path }) => isOptions(path)) }
  }
  const lookAgain = async (id: string) => {
    const own = entry(id)
    if (!own) return null
    const { state, now } = await ask(id, {})
    const files = stillNeeded(id, unwritten(state, now, own.unsure), now)
    if (files.length < state.length || files.filter(isTaken).length < state.filter(isTaken).length) await ask(id, { state: files })
    return tell(id, own, files, now)
  }

  const begin = async (job: string, id: string, isFromStart: boolean) => {
    if (!isFromStart && !ACTIVE.includes((await jobOf(job)).status ?? '')) return void running.delete(job)
    const at = nextTime()
    const name = `${job}-${at}`
    const note = (from: string | null) => set(id, { attempts: { ...attemptsOf(id), [name]: { job, from, at } } })
    note(null)
    const token = newToken()
    const isStarted = rootOf().then((folder) => api.jobs?.start(token, { do: 'kept', instance: folder, id: folderOf(id), wait: name, job }))
    const instance = await instanceOf(id)
    if (isFromStart && attemptsOf(id)[name]) note(versionOf(instance))
    await isStarted
    return token
  }
  const compareAll = async (id: string, done: Array<[string, Attempt]>, known: string[]) => {
    const last = done.at(-1)?.[1] ?? null
    const instance = await instanceOf(id)
    const to = versionOf(instance)
    const versions = await loadVersions(api, [...done.map(([, { from }]) => from), to].filter((version) => version !== null)).catch(() => new Map())
    const packOf = (version: string | null) => {
      const files = (versions.get(version ?? '')?.files ?? []) as Array<{ primary?: boolean; hashes?: { sha512?: string } }>
      return (files.find(({ primary }) => primary) ?? files[0])?.hashes?.sha512 ?? null
    }
    const { state, copies, now } = await ask(id, { copies: Object.fromEntries(done.map(([name, { from }]) => [name, packOf(from)])) })
    if (Object.keys(attemptsOf(id)).some((name) => !known.includes(name))) return false
    const isWhole = done.every(([, { job }]) => done.some(([name, other]) => other.job === job && copies[name]?.isWhole))
    const own = entry(id)
    const older = needed(
      unwritten(state, now).flatMap(({ was, ...file }) => {
        if (was === undefined) return [file]
        return isWhole && !own?.unsure.includes(file.path) ? [] : [{ ...file, at: (last?.at ?? file.at) - 0.5 }]
      }),
      now,
    )
    let files = older
    for (const [name, { at }] of done) files = merge(files, copies[name] ? judge(copies[name], now, at) : [])
    const isNews = files.some(({ at }) => done.some(([, own]) => own.at === at))
    const next: Entry = { state: 'ready', at: Date.now(), how: older.length || new Set(done.map(([, { job }]) => job)).size > 1 ? 'several' : to && to === last?.from ? 'repair' : 'update', version: versions.get(to ?? '')?.version_number ?? null, yours: 0, maybe: 0, back: 0, waits: false, isPartial: !isWhole || !!own?.isPartial, failed: [], unsure: [] }
    const isNoted = instance?.link?.type === IMPORTED && !hasPlayed(playedOf(instance), last?.at ?? 0)
    await ask(id, { state: files, first: isNoted })
    if (isNoted) set(id, { isNoted })
    await tell(
      id,
      own && !isNews && isWhole ? own : next,
      files,
      now,
      [],
      done.map(([name]) => name),
    )
    return true
  }
  const jobOf = (job: string): Promise<Job> =>
    api.appCommand<Job>('plugin:install|install_job_get', { jobId: job }).catch((e: unknown) => {
      if (NO_SUCH_JOB.test(reasonOf(e))) return { job_id: job, status: 'succeeded' }
      throw e
    })
  const settle = async (id: string) => {
    const attempts = Object.entries(attemptsOf(id)).sort(([, a], [, b]) => a.at - b.at)
    if (!attempts.length || isChanging(id)) return
    const jobs = new Map<string, Job>()
    for (const { job } of new Map(attempts).values()) {
      const now = jobs.get(job) ?? (await jobOf(job))
      if (ACTIVE.includes(now.status ?? '')) return
      jobs.set(job, now)
    }
    const over = attempts.filter(([, { job }]) => !jobs.get(job)?.rollback_error)
    if (!over.length) return
    const names = over.map(([name]) => name)
    const done = over.filter(([, { job, isMerged }]) => !isMerged && jobs.get(job)?.status === 'succeeded')
    if (done.length && !(await compareAll(id, done, attempts.map(([name]) => name)))) return
    await ask(id, { over: names })
    set(id, { attempts: Object.fromEntries(Object.entries(attemptsOf(id)).filter(([name]) => !names.includes(name))) })
    if (!done.length) await lookAgain(id)
  }

  const swap = (id: string, seen: Entry, picked: Version[] | null): Promise<string> =>
    alone(id, async () => {
      if (entry(id) !== seen) return ''
      const why = await whyNot(id)
      if (why) return why
      const { state, now } = await ask(id, {})
      const mayWriteOptions = (await sharesOptions(await instanceOf(id))) === false
      const files = stillNeeded(id, unwritten(state, now, seen.unsure), now)
      const writes: Array<{ path: string; to: string | null; from: string | null }> = []
      const missed: string[] = []
      for (const file of files.filter((one) => (picked ? picked.some(({ path, at }) => path === one.path && at === one.at) : isTaken(one)))) {
        const { path, mine, was = null } = file
        const from = now[path]
        if (from === undefined || (isOptions(path) && !mayWriteOptions)) missed.push(path)
        else if (picked) {
          for (const other of files) if (other.path === path) delete other.was
          file.was = from
          writes.push({ path, to: mine, from })
        } else {
          if (from !== null && !isLike(path, from, mine)) files.push({ path, mine: from, at: nextTime(), isYours: true, alsoInPack: false, waits: false })
          writes.push({ path, to: was, from })
        }
      }
      set(id, { entry: { ...seen, state: seen.state === 'leaving' ? 'ready' : seen.state, unsure: writes.map(({ path }) => path) } })
      let before: Disk
      try {
        before = (await ask(id, { state: files })).now
      } catch (e) {
        set(id, { entry: seen })
        failed('no copy stored, so no settings file changed')(e)
        return strings.notStored
      }
      const isWritten = new Set<string>()
      for (const { path, to, from } of writes) {
        if (before[path] !== from || (isOptions(path) && (await sharesOptions(await instanceOf(id))) !== false)) continue
        if (await whyNot(id)) break
        await (to === null ? api.appCommand('plugin:files|file_delete', { instanceId: id, path, recursive: false }) : api.appCommand('plugin:files|file_write', { instanceId: id, path, bytes: bytesOf(to), createOnly: from === null })).then(
          () => isWritten.add(path),
          (e: unknown) => {
            report.lastError = `${path}: ${reasonOf(e)}`
          },
        )
      }
      let after = await ask(id, {})
      for (let look = 1; look < LOOKS && writes.some(({ path }) => after.now[path] === undefined); look++) {
        await new Promise<void>((resolve) => void api.after(LOOK_AGAIN_MS, resolve))
        after = await ask(id, {})
      }
      for (const { path, to } of writes) {
        const isThere = isWritten.has(path) || isLike(path, after.now[path], to)
        if (!isThere && after.now[path] === undefined) continue
        if (!isThere) missed.push(path)
        if (isThere !== !!picked) for (const file of files) if (file.path === path) delete file.was
      }
      const left = stillNeeded(id, unwritten(files, after.now), after.now)
      await ask(id, { state: left }).catch(failed('what became of the settings files not stored'))
      await tell(id, { ...seen, state: 'ready', at: Date.now() }, left, after.now, missed)
      return ''
    })

  const close = async (id: string) => {
    const own = entry(id)
    if (!own) return
    const { state, now } = await ask(id, {})
    const files = stillNeeded(
      id,
      unwritten(state, now, own.unsure).flatMap(({ was, ...file }) => (was === undefined || now[file.path] === undefined ? [file] : [])),
      now,
    )
    await ask(id, { state: files })
    await tell(id, { ...own, isPartial: false }, files, now)
  }
  const letGo = async (id: string) => {
    if (entry(id)?.state !== 'leaving') return
    going.add(id)
    try {
      await ask(id, { state: [] })
      set(id, { entry: null })
    } finally {
      going.delete(id)
    }
  }
  const goneWith = async (id: string) => {
    if (!rows.has(id)) return
    await ask(id, { gone: true, over: Object.keys(attemptsOf(id)) })
    set(id, null)
  }
  const isDue = async (id: string, { state, at, yours, maybe, waits, isPartial, failed }: Entry) => {
    if (waits) return hasPlayed(playedOf(await instanceOf(id)), at)
    return state === 'ready' && !isPartial && yours + maybe + failed.length === 0 && !(await sharesOptions(await instanceOf(id)).catch(() => true))
  }
  const arrive = async (id: string) => {
    const row = rows.get(id)
    if (!row) return
    if (Object.keys(row.attempts).length) return settle(id)
    if (row.entry?.state === 'leaving') return
    if (row.entry?.state === 'back' && Date.now() - row.entry.at > BACK_MS) return close(id)
    if (row.entry?.unsure.length || (row.entry && (await isDue(id, row.entry)) && !(await whyNot(id)))) await lookAgain(id)
  }
  const look = (id: string) => void alone(id, () => arrive(id)).catch(failed('kept settings not compared'))

  api.onDispose(
    events.on('install_job', (job: Job) => {
      const { job_id: number, kind, status = '' } = job
      const id = job.instance_id ?? job.target?.instance_id
      if (!id) return
      if (ACTIVE.includes(status)) {
        const isFromStart = status === 'queued'
        const isKnown = isFromStart ? ended.get(number) === 'succeeded' : ended.has(number) || Object.values(attemptsOf(id)).some(({ job: known }) => known === number)
        if (kind === UPDATE && !isKnown && !running.has(number)) running.set(number, begin(number, id, isFromStart).catch(failed('the settings of this update are not kept')))
        return
      }
      if (kind === CREATED && status === 'succeeded') {
        void alone(id, async () => {
          if ((await instanceOf(id))?.link?.type !== IMPORTED) return
          set(id, { isNoted: true })
          await ask(id, { first: true })
        }).catch(failed('settings of the new pack not noted'))
      }
      if (kind !== UPDATE) return
      const begun = running.get(number)
      running.delete(number)
      ended.set(number, status)
      void alone(id, async () => {
        const token = await begun
        const end = () => typeof token === 'string' && api.jobs?.end(token)
        if (status !== 'succeeded') end()
        await settle(id)
        end()
      }).catch(failed('kept settings not compared'))
    }),
  )
  api.onDispose(
    events.on('instance', ({ instance_id: id, event }: { instance_id: string; event: string }) => {
      if (event === 'removed') alone(id, () => goneWith(id)).catch(failed('kept files not removed'))
    }),
  )
  api.onDispose(
    events.on('process', ({ instance_id: id, event }: { instance_id: string; event: string }) => {
      if (event === 'finished') look(id)
    }),
  )
  const start = async () => {
    const ids = [...rows.keys()]
    if (!ids.length) return
    const there = new Set((await api.appCommand<Instance[]>('plugin:instance|instance_list', {})).map(({ id }) => id))
    for (const id of ids) {
      if (there.has(id)) {
        alone(id, () => letGo(id)).catch(failed('kept files not removed'))
        look(id)
      } else if (there.size) alone(id, () => goneWith(id)).catch(failed('kept files not removed'))
    }
  }
  start().catch(failed('kept settings not looked at'))

  return {
    entry,
    arrive: look,
    open: (id: string) =>
      alone(id, async () => {
        await settle(id)
        return lookAgain(id)
      }),
    close: (id: string) => alone(id, () => close(id)),
    takeBack: (id: string, seen: Entry, picked: Version[]) => swap(id, seen, picked),
    undo: (id: string, seen: Entry) => swap(id, seen, null),
    leave(id: string, seen: Entry) {
      if (entry(id) === seen) set(id, { entry: { ...seen, state: 'leaving' } })
    },
    stay(id: string) {
      const own = entry(id)
      if (own?.state === 'leaving' && !going.has(id)) set(id, { entry: { ...own, state: 'ready' } })
    },
    left: (id: string) => alone(id, () => letGo(id)),
  }
}
