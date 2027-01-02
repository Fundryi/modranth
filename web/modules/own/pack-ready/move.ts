import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { isOutage } from '../../../loader/src/public-api.ts'
import { addingNow, takePlace } from '../../shared/add.ts'
import { loaderListName, loaderName, loadVersions, withoutDisabled, type LoaderList } from '../../shared/content.ts'
import { isSearching, isSwitching } from '../../shared/crash-search.ts'
import { candidates, createCheck, type Candidate, type Named } from './check.ts'
import { copyName, freeName, needsOf, newestLoader, toPackets, type Move as Update } from './plan.ts'
import { runs } from './ready.ts'
import { strings } from './strings.ts'

export interface Instance {
  id: string
  name: string
  install_stage: string
  game_version: string
  loader: string
  loader_version?: string | null
  icon_path?: string | null
  last_played?: string | null
  link?: { type: string } | null
  shared_instance?: object | null
  quarantined?: boolean
  content_locked?: boolean
  memory?: { maximum: number } | null
  java_path?: string | null
  extra_launch_args?: string[] | null
  custom_env_vars?: Array<[string, string]> | null
  hooks?: Record<string, string | null> | null
  force_fullscreen?: boolean | null
  game_resolution?: [number, number] | null
  sandbox?: Record<string, unknown> | null
}

interface Job {
  job_id: string
  instance_id?: string | null
  target?: { instance_id?: string | null }
  status: string
  paused?: boolean
  phase: string
  progress?: { current: number; total: number } | null
  error?: { code?: string; message?: string } | null
}

export interface Saved {
  source: string
  sourceName: string
  sourcePlayed: string | null
  icon: string | null
  from: string
  target: string
  id: string
  name: string
  working: string
  isCopied: boolean
  isTorn: boolean
  frozen: string[]
  added: string[]
}

export interface Off {
  line: Candidate
  kind: 'notYet' | 'unknown' | 'failed'
  label: string
  neededBy: string[]
}

export type Now =
  | { kind: 'running'; text: string; part: number }
  | { kind: 'done'; moved: number; off: Off[]; added: string[] }
  | { kind: 'stopped'; why: string; isThere: boolean; goesOn: boolean }

export interface Move {
  saved: Saved
  now: Now
  watch(fn: () => void): () => void
}

interface AppEvents {
  on(type: 'install_job', handler: (job: Job) => void): () => void
}

const LIST = 'plugin:instance|instance_list'
const GET = 'plugin:instance|instance_get'
const ITEMS = 'plugin:instance|instance_get_content_items'
const EDIT = 'plugin:instance|instance_edit'
const TOGGLE = 'plugin:instance|instance_toggle_disable_project'
const FREEZE = 'plugin:instance|instance_set_project_locked'
const COPY = 'plugin:install|install_duplicate_instance'
const INSTALL = 'plugin:install|install_existing_instance'
const UPDATE = 'plugin:install|install_bulk_update_content'
const JOBS = 'plugin:install|install_job_list'
const JOB = 'plugin:install|install_job_get'
const LOADERS = 'plugin:metadata|metadata_get_loader_versions'
const PROCESSES = 'plugin:process|process_get_by_instance_id'
const STARTS = ['plugin:instance|instance_run', 'plugin:worlds|start_join_singleplayer_world', 'plugin:worlds|start_join_server']
const FILES = 'plugin:files|file_list'
const DELETE = 'plugin:files|file_delete'

const KEY = 'kept.copies'
const BREAK_MS = 30 * 1000
const MOST_BREAKS = 5
const REQUEST_MS = 500
const START_MS = 60 * 1000
const LOOK_MS = 500
const COPIED = 0.55
const INSTALLED = 0.75
const MOVED = 0.98
const FOLDERS_WITH_OURS = ['backups', 'config', 'saves']
const OURS = /^\.modranth-|\.modranth-old$/

class Stop extends Error {
  readonly goesOn: boolean
  constructor(why: string, goesOn = true) {
    super(why)
    this.goesOn = goesOn
  }
}

class JobFailed extends Error {
  readonly code: string
  constructor({ status, error }: Job) {
    super(error?.message ?? status)
    this.code = status === 'canceled' ? status : (error?.code ?? '')
  }
}

const isActive = ({ status }: Job): boolean => status === 'queued' || status === 'running'
const instanceOf = (job: Job): string | null => job.instance_id ?? job.target?.instance_id ?? null
export const textOf = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String(e.message) : message(e))
const keyOf = ({ project, item }: Candidate): string => project ?? withoutDisabled(item.file_path)
const firstName = (name: string): string => `${name} ...`

export async function loaderFor(api: ReadyApi, loader: string): Promise<(minecraft: string) => string | null> {
  if (loader === 'vanilla') return () => null
  const list = await api.appCommand<LoaderList>(LOADERS, { loader: loaderListName(loader) })
  return (minecraft) => newestLoader(list, minecraft)
}

function knownWhy(e: unknown, name = ''): Stop | null {
  if (e instanceof Stop) return e
  const said = textOf(e)
  if (e instanceof JobFailed && e.code === 'canceled') return new Stop(strings.whyCancelled)
  if (/stop (?:this|the source) instance/i.test(said)) return new Stop(strings.whyPlaying)
  if (/symbolic link/i.test(said)) return new Stop(strings.whyShared, false)
  const damaged = /repair (.+) before duplicating/i.exec(said)
  if (damaged) return new Stop(strings.whyDamaged({ file: damaged[1] ?? '', name }))
  if (/os error (?:28|112)\b|no space left|not enough space/i.test(said)) return new Stop(strings.whyFull)
  if (isOutage(e) || (e instanceof JobFailed && e.code === 'network_error') || /too many requests|error sending request/i.test(said)) return new Stop(strings.whyOffline)
  return null
}

export function createMoves(api: ReadyApi, order: () => string[], changed: () => void) {
  const moves: Move[] = []
  let isLive = true
  api.onDispose(() => {
    isLive = false
  })
  let kept = api.stored<Saved[]>(KEY) ?? []
  const starts = new Map<string, number>()
  for (const command of STARTS) {
    api.afterCommand(command, (args) => {
      const { instanceId } = args as { instanceId: string }
      starts.set(instanceId, performance.now())
      return () => starts.delete(instanceId)
    })
  }
  const isStarting = (id: string) => !!api.rootProvide<{ isStarting(id: string): boolean }>('modrinth:instanceLaunchState')?.isStarting(id) || performance.now() - (starts.get(id) ?? -Infinity) < START_MS

  const save = () => {
    api.store(KEY, kept.length ? kept : null)
    changed()
  }
  const keep = (saved: Saved) => {
    kept = [...kept.filter((other) => other.id !== saved.id), saved]
    save()
  }
  const forget = (saved: Saved) => {
    kept = kept.filter((other) => other.id !== saved.id)
    save()
  }

  const get = (instanceId: string) => api.appCommand<Instance | null>(GET, { instanceId })
  const pause = (ms: number) => new Promise<void>((resolve) => void api.after(ms, resolve))

  async function follow(begun: Job, seen: (job: Job) => void): Promise<void> {
    const events = api.rootProvide<AppEvents>('modrinth:appEvents')
    if (typeof events?.on !== 'function') throw new Error('the events of the app are not reachable')
    let stop = () => {}
    const finished = new Promise<Job>((resolve) => {
      const see = (job: Job) => {
        if (job.job_id !== begun.job_id) return
        if (isActive(job)) seen(job)
        else resolve(job)
      }
      stop = api.onDispose(events.on('install_job', see))
      api.appCommand<Job>(JOB, { jobId: begun.job_id }).then(see, () => {})
    })
    const last = await finished.finally(() => stop())
    if (last.status !== 'succeeded') throw new JobFailed(last)
  }

  function start(saved: Saved): Move {
    const watchers = new Set<() => void>()
    const move: Move = {
      saved,
      now: { kind: 'running', text: strings.copyingFiles, part: 0 },
      watch(fn) {
        watchers.add(fn)
        return () => watchers.delete(fn)
      },
    }
    moves.splice(0, moves.length, ...moves.filter((known) => known.saved !== saved && (known.saved.source !== saved.source || known.now.kind === 'running')), move)
    const show = (now: Now) => {
      if (!isLive) return
      const isOther = move.now.kind !== now.kind
      move.now = now.kind === 'running' && move.now.kind === 'running' ? { ...now, part: Math.max(now.part, move.now.part) } : now
      for (const fn of [...watchers]) fn()
      if (isOther) changed()
    }
    const say = (text: string, part: number) => show({ kind: 'running', text, part })
    const during = (text: (done: number, all: number) => string, from: number, to: number) => (job: Job) => {
      const { current = 0, total = 0 } = job.progress ?? {}
      say(job.paused ? strings.paused : text(Math.min(current, total), total), from + (total ? Math.min(1, current / total) : 0) * (to - from))
    }
    const change = async <T>(command: string, args: Record<string, unknown>): Promise<T> => {
      if (!isLive || !saved.id || saved.id === saved.source) throw new Error('only the copy may be changed')
      for (let isClear = false; !isClear; ) {
        isClear = !isStarting(saved.id)
        if ((await api.appCommand<unknown[] | null>(PROCESSES, { instanceId: saved.id }))?.length) throw new Stop(strings.whyPlaying)
        isClear &&= !isStarting(saved.id)
        if (!isClear) await pause(LOOK_MS)
      }
      return api.appCommand<T>(command, { instanceId: saved.id, ...args })
    }

    const copying = during((done, all) => (all ? strings.copying({ done, all }) : strings.copyingFiles), 0, COPIED)
    const removeOurs = async () => {
      const list = (path: string) => api.appCommand<Array<{ name: string; path: string; type: string }>>(FILES, { instanceId: saved.id, path })
      const note = (e: unknown) => {
        if (e instanceof Stop || !isLive) throw e
        api.report(`own files not removed from the copy (${textOf(e)})`)
        return []
      }
      const top = await list('').catch(note)
      const folders = top.filter(({ name, type }) => type === 'directory' && FOLDERS_WITH_OURS.includes(name))
      const all = [top, ...(await Promise.all(folders.map(({ path }) => list(path).catch(note))))].flat()
      for (const { name, path } of all) if (OURS.test(name)) await change(DELETE, { path, recursive: true }).catch(note)
    }
    const copyFiles = async () => {
      let job: Job | undefined
      if (saved.id) {
        job = (await api.appCommand<Job[]>(JOBS, { includeFinished: false })).find((one) => instanceOf(one) === saved.id && isActive(one))
      } else {
        const all = await api.appCommand<Instance[]>(LIST, {})
        const source = all.find(({ id }) => id === saved.source)
        if (!source) throw new Stop(strings.whyGone({ name: saved.sourceName }), false)
        if (source.install_stage !== 'installed' || isSwitching(saved.source)) throw new Stop(strings.whyInstalling({ name: source.name }))
        if (isSearching(saved.source)) throw new Stop(strings.whySearching({ name: source.name }))
        const names = all.map(({ name }) => name)
        saved.name = freeName(copyName(source.name, saved.from, saved.target), names)
        saved.working = freeName(strings.unfinishedName({ name: saved.name }), names)
        saved.sourcePlayed = source.last_played ?? null
        job = await api.appCommand<Job>(COPY, { request: { sourceInstanceId: saved.source, name: firstName(saved.name) } })
        const id = instanceOf(job)
        if (!id) throw new Error('the app did not say which copy it makes')
        saved.id = id
        keep(saved)
        await change(EDIT, { editInstance: { name: saved.working } })
      }
      if (job) await follow(job, (now) => (now.phase === 'preparing_instance' ? copying(now) : say(strings.copyingFiles, COPIED)))
      const [copy, source] = await Promise.all([get(saved.id), get(saved.source)])
      if (copy?.install_stage !== 'installed') throw new Stop(strings.whyHalf, false)
      if (copy.name === firstName(saved.name)) await change(EDIT, { editInstance: { name: saved.working } })
      await removeOurs()
      if (!isLive) throw new Error('the feature was switched off')
      saved.isTorn = !!source && (source.last_played ?? null) !== saved.sourcePlayed
      saved.isCopied = true
      keep(saved)
    }

    const setVersion = async () => {
      const [copy, source] = await Promise.all([get(saved.id), get(saved.source)])
      if (!copy) throw new Stop(strings.whyGone({ name: saved.working }), false)
      say(strings.getting({ version: saved.target }), COPIED)
      const loaderVersion = (await loaderFor(api, copy.loader))(saved.target)
      if (copy.loader !== 'vanilla' && !loaderVersion) throw new Stop(strings.noLoader({ loader: loaderName(copy.loader), version: saved.target }), false)
      if (copy.link || copy.game_version !== saved.target || (loaderVersion && copy.loader_version !== loaderVersion)) {
        await change(EDIT, { editInstance: { link: null, game_version: saved.target, ...(loaderVersion && { loader_version: loaderVersion }), ...(source?.memory && !copy.memory && { memory: source.memory }) } })
        for (const key of [['linkedModpackInfo', saved.id], ['instances', 'content', saved.id], ['linkedModpackContent', saved.id]]) api.refreshQuery(key)
      }
      const job = await change<Job>(INSTALL, { force: false })
      await follow(job, during(() => strings.getting({ version: saved.target }), COPIED, INSTALLED))
      return copy.loader
    }

    const update = async (all: Update[], state: { done: number; total: number; breaks: number }): Promise<Update[]> => {
      const { done } = state
      try {
        const job = await change<Job>(UPDATE, { updates: all.map(({ path, version }) => ({ project_path: path, version_id: version.id })) })
        await follow(job, (now) => {
          const at = done + (now.phase === 'downloading_content' ? Math.min(now.progress?.current ?? 0, all.length) : 0)
          say(now.paused ? strings.paused : strings.moving({ done: at, all: state.total }), INSTALLED + (at / state.total) * (MOVED - INSTALLED))
        })
        state.done = done + all.length
        return []
      } catch (e) {
        if (/too many requests/i.test(textOf(e)) && state.breaks < MOST_BREAKS) {
          state.breaks++
          say(strings.rest, 0)
          await pause(BREAK_MS)
          return update(all, state)
        }
        if (!(e instanceof JobFailed) || !['pack_error', 'content_error'].includes(e.code) || knownWhy(e)) throw e
        if (all.length === 1) {
          state.done = done + 1
          return all
        }
        const half = Math.ceil(all.length / 2)
        return [...(await update(all.slice(0, half), state)), ...(await update(all.slice(half), state))]
      }
    }

    const failed = new Set<string>()
    const moveMods = async (loader: string) => {
      const { target } = saved
      const read = (cacheBehaviour?: string) => api.appCommand<Named[]>(ITEMS, { instanceId: saved.id, cacheBehaviour })
      const lines = candidates(await read('must_revalidate'), loader)
      const check = createCheck(api, lines, order())
      await check.load(target, () => {}, () => isLive)
      if (!isLive) throw new Error('the feature was switched off')
      const fits = new Map(lines.flatMap((line) => {
        const version = line.item.synced_pack ? undefined : check.fit(line, target)
        return version ? [[line, version] as const] : []
      }))
      const states = new Map(lines.flatMap((line) => (line.item.synced_pack ? [] : [[line, check.judge(line, target)] as const])))
      if ([...states.values()].some(({ kind }) => kind === 'looking')) throw new Stop(strings.whyOffline)

      const updates = [...fits].flatMap(([line, version]) => (version.id === line.installed || failed.has(withoutDisabled(line.item.file_path)) ? [] : [{ path: line.item.file_path, version }]))
      const frozen = lines.filter(({ item }) => item.locked && updates.some(({ path }) => path === item.file_path))
      if (frozen.length) {
        saved.frozen = [...new Set([...saved.frozen, ...frozen.map((line) => line.project ?? '')])]
        keep(saved)
        for (const { item } of frozen) await change(FREEZE, { projectPath: item.file_path, locked: false })
      }
      const state = { done: 0, total: updates.length, breaks: 0 }
      if (updates.length) say(strings.moving({ done: 0, all: updates.length }), INSTALLED)
      const packets = toPackets(updates)
      for (const [i, packet] of packets.entries()) {
        const next = Date.now() + packet.requests * REQUEST_MS
        for (const { path } of await update(packet.moves, state)) failed.add(withoutDisabled(path))
        if (i < packets.length - 1) await pause(Math.max(0, next - Date.now()))
      }

      const off = lines.flatMap((line): Off[] => {
        const found = states.get(line)
        if (failed.has(withoutDisabled(line.item.file_path))) return [{ line, kind: 'failed', label: strings.failedMove, neededBy: [] }]
        return found?.kind === 'notYet' || found?.kind === 'unknown' ? [{ line, ...found, neededBy: [] }] : []
      })
      say(strings.turningOff, MOVED)
      for (const { line } of off) if (line.item.enabled) await change(TOGGLE, { projectPath: line.item.file_path, desiredEnabled: false })

      const after = await read()
      const isOff = new Set(off.map(({ line }) => line))
      const stillOn = off.filter(({ line }) => after.some((item) => item.enabled && withoutDisabled(item.file_path) === withoutDisabled(line.item.file_path)))
      const notMoved = updates.filter(({ path, version }) => !failed.has(withoutDisabled(path)) && !after.some((item) => item.version?.id === version.id))
      if (stillOn.length || notMoved.length) throw new Stop(strings.whyMissing({ count: stillOn.length + notMoved.length }))
      if (saved.frozen.length) {
        for (const item of after) if (item.project && saved.frozen.includes(item.project.id) && !item.locked) await change(FREEZE, { projectPath: item.file_path, locked: true })
        saved.frozen = []
        keep(saved)
      }
      const known = new Set(lines.map(keyOf))
      const more = candidates(after, loader).filter((line) => !known.has(keyOf(line)))
      if (more.length) {
        saved.added.push(...more.map(keyOf))
        keep(saved)
      }
      const named = [...fits.values()].flatMap((version) => needsOf(version).flatMap((need) => (need.project_id ? [] : (need.version_id ?? []))))
      const versions = await loadVersions(api, [...more.flatMap((line) => line.installed || []), ...named])
      const came = more.flatMap((line) => {
        const version = versions.get(line.installed)
        return version && runs(version, target, line.loaders) ? [[line, version] as const] : []
      })
      for (const [line, version] of [...fits, ...came]) {
        if (!line.item.enabled || isOff.has(line)) continue
        const needs = needsOf(version).map((need) => need.project_id ?? versions.get(need.version_id ?? '')?.project_id)
        for (const one of off) if (one.line.project && needs.includes(one.line.project)) one.neededBy.push(line.name)
      }
      const on = [...lines.filter((line) => !isOff.has(line)), ...more]
      const added = on.filter((line) => saved.added.includes(keyOf(line))).map((line) => line.name)
      return { isMore: came.length < more.length, moved: on.length - added.length, added, off: off.sort((a, b) => a.line.name.localeCompare(b.line.name)) }
    }

    const finish = async () => {
      const copy = await get(saved.id)
      if (!copy) throw new Stop(strings.whyGone({ name: saved.working }), false)
      if (copy.name === saved.working) {
        const taken = (await api.appCommand<Instance[]>(LIST, {})).flatMap(({ id, name }) => (id === saved.id ? [] : [name]))
        saved.name = freeName(saved.name, taken)
        await change(EDIT, { editInstance: { name: saved.name } })
      } else saved.name = copy.name
    }

    const hold = (instance: string) => {
      const place = takePlace(instance, '')
      return place && api.onDispose(place)
    }
    const run = async () => {
      let leave: (() => void) | null = null
      try {
        if (!saved.isCopied) {
          leave = hold(saved.source)
          if (!leave) throw new Stop(strings.whyInstalling({ name: saved.sourceName }))
          await copyFiles()
          leave()
        }
        if (saved.isTorn) throw new Stop(strings.whyTorn({ name: saved.sourceName }), false)
        while (!(leave = hold(saved.id))) {
          await addingNow(saved.id)?.done
          if (!isLive) return
        }
        if (isSearching(saved.id)) throw new Stop(strings.whySearching({ name: saved.working }))
        const loader = await setVersion()
        let { isMore, ...result } = await moveMods(loader)
        while (isMore) ({ isMore, ...result } = await moveMods(loader))
        await finish()
        forget(saved)
        show({ kind: 'done', ...result })
      } catch (e) {
        if (!isLive) return
        const stop = knownWhy(e, saved.sourceName) ?? new Stop(strings.whySaid({ text: textOf(e) }))
        const isThere = !!saved.id && (await get(saved.id).then((copy) => !!copy, () => true))
        if (!isThere && saved.id) {
          forget(saved)
          saved.id = ''
          saved.isCopied = false
        }
        show({ kind: 'stopped', why: stop.message, isThere, goesOn: stop.goesOn })
      } finally {
        leave?.()
      }
    }
    void run()
    changed()
    return move
  }

  return {
    ofInstance: (id: string): Move | undefined => moves.find(({ saved }) => saved.source === id || saved.id === id),
    ofCopy: (id: string): { saved: Saved; move?: Move } | undefined => {
      const move = moves.find(({ saved }) => saved.id && saved.id === id)
      const saved = move?.saved ?? kept.find((one) => one.id === id)
      return saved && { saved, ...(move && { move }) }
    },
    unfinished: (source: string): Saved[] => kept.filter((saved) => saved.source === source && !saved.isTorn),
    async look(source: string): Promise<void> {
      for (const saved of kept) if (saved.source === source && moves.every((move) => move.saved !== saved || move.now.kind !== 'running') && !(await get(saved.id))) forget(saved)
    },
    begin: (source: Instance, target: string): Move =>
      start({ source: source.id, sourceName: source.name, sourcePlayed: null, icon: source.icon_path ?? null, from: source.game_version, target, id: '', name: copyName(source.name, source.game_version, target), working: '', isCopied: false, isTorn: false, frozen: [], added: [] }),
    goOn: (saved: Saved): Move => start(saved),
    leave(move: Move): void {
      if (move.now.kind === 'running') return
      const at = moves.indexOf(move)
      if (at >= 0) moves.splice(at, 1)
      changed()
    },
  }
}

export type Moves = ReturnType<typeof createMoves>
