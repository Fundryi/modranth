import type { ReadyApi } from '../../../loader/src/api.ts'
import { Refused } from '../../../loader/src/fetch-filter.ts'
import { message } from '../../../loader/src/message.ts'
import { setAccountFor, type Account } from '../../shared/accounts.ts'
import { takePlace } from '../../shared/add.ts'
import { OURS, whyNotNow } from '../../shared/gate.ts'
import { askProgram, follow, newToken, NoProgram, type JobsApi, type Told } from '../../shared/jobs.ts'
import { percent, sizeOf } from '../../shared/size.ts'
import { words } from '../../shared/words.ts'
import { strings } from './strings.ts'

export interface Instance {
  id: string
  name: string
  install_stage: string
  quarantined: boolean
  icon_path?: string | null
  icon_config?: unknown
  game_version: string
  loader: string
  loader_version?: string | null
  link?: { type: string } | null
  shared_instance?: object | null
  last_played?: string | null
  synced_options: Record<string, boolean>
  [setting: string]: unknown
}

interface InstallJob {
  job_id: string
  instance_id?: string | null
  target?: { instance_id?: string | null }
  status: string
  error?: { message?: string } | null
}

export const PARTS = ['worlds', 'screenshots', 'backups', 'logs'] as const
export type Part = (typeof PARTS)[number]

export interface Sizes {
  parts: Partial<Record<Part | 'rest', number>>
  links: string[]
  free: number
  room: number
}

interface Saved {
  id: string
  job: string
  name: string
  working: string
}

export interface Wanted {
  source: Instance
  name: string
  account: Account | null
  with: Part[]
}

export type Now =
  | { kind: 'running'; text: string; part: number }
  | { kind: 'done'; id: string; links: string[] }
  | { kind: 'stopped'; why: string; left: string | null }

export interface Run extends Wanted {
  now: Now
  isStopped: boolean
}

const JOB = 'copy-files'
const KEPT = 'kept.unfinished'
const GET = 'plugin:instance|instance_get'
const LIST = 'plugin:instance|instance_list'
const EDIT = 'plugin:instance|instance_edit'
const PATH = 'plugin:instance|instance_get_full_path'
const SYNC = 'plugin:instance|instance_sync_content_files'
const SHARE = 'plugin:instance|instance_set_synced_option'
const ITEMS = 'plugin:instance|instance_get_content_items'
const FREEZE = 'plugin:instance|instance_set_project_locked'
const REMOVE = 'plugin:instance|instance_remove'
const CREATE = 'plugin:install|install_create_instance'
const INSTALL = 'plugin:install|install_job_get'
const STARTS = ['plugin:instance|instance_run', 'plugin:worlds|start_join_singleplayer_world', 'plugin:worlds|start_join_server']
const TAKEN_OVER = ['group_ids', 'update_channel', 'java_path', 'extra_launch_args', 'custom_env_vars', 'memory', 'force_fullscreen', 'game_resolution', 'hooks', 'sandbox', 'visible_tabs']
const LOOK_MS = 100
const SILENT_LOOKS = 100
const INSTALL_MS = 400

class Stop extends Error {}

const textOf = (e: unknown): string => (e && typeof e === 'object' && 'message' in e ? String(e.message) : message(e))
const firstName = (name: string) => `${name} ...`

export function freeName(wanted: string, taken: string[]): string {
  const known = new Set(taken.map((name) => name.trim().toLowerCase()))
  let name = wanted
  for (let i = 2; known.has(name.toLowerCase()); i++) name = `${wanted} (${i})`
  return name
}

export function nextName(name: string, taken: string[]): string {
  const known = new Set(taken.map((one) => one.trim().toLowerCase()))
  const numbered = (i: number) => (/\d$/.test(name) ? `${name} (${i})` : `${name} ${i}`)
  let i = 2
  while (known.has(numbered(i).toLowerCase())) i++
  return numbered(i)
}

function troubleIn({ trouble, needs, free, about }: Told): Stop {
  if (trouble === 'no-space') return new Stop(strings.noSpace({ needs: sizeOf(Number(needs)), free: sizeOf(Number(free)) }))
  if (trouble === 'changed') return new Stop(strings.whyChanged)
  if (trouble === 'stopped') return new Stop(strings.whyStopped)
  return new Stop(strings.whyOther({ why: about ?? trouble ?? '' }))
}

export function createCopies(api: ReadyApi, changed: (isOver: boolean) => void) {
  const outlasting: JobsApi = {
    jobs: api.jobs,
    onDispose: () => () => {},
    after(ms, fn) {
      const timer = window.setTimeout(fn, ms)
      return () => window.clearTimeout(timer)
    },
  }
  const pause = (ms: number) => new Promise<void>((resolve) => void outlasting.after(ms, resolve))
  const get = (instanceId: string) => api.appCommand<Instance | null>(GET, { instanceId })
  const pathOf = (instanceId: string) => api.appCommand<string>(PATH, { instanceId })
  const edit = (instanceId: string, editInstance: Record<string, unknown>) => api.appCommand(EDIT, { instanceId, editInstance })
  const stopCopying = (path: string) => askProgram(outlasting, JOB, path, { stop: true })
  let run: Run | null = null
  let held: string[] = []

  for (const command of STARTS) {
    api.gateCommand(command, (args) => (held.includes((args as { instanceId?: string } | null)?.instanceId ?? '') ? Promise.reject(new Refused(strings.held)) : null))
  }

  async function installed(jobId: string): Promise<InstallJob> {
    for (;;) {
      const job = await api.appCommand<InstallJob>(INSTALL, { jobId })
      if (job.status !== 'queued' && job.status !== 'running') return job
      await pause(INSTALL_MS)
    }
  }

  async function takeAway({ id, job, name, working }: Saved): Promise<void> {
    await installed(job).catch(() => {})
    const copy = await get(id)
    if (copy && !copy.last_played && [firstName(name), working].includes(copy.name)) {
      await stopCopying(await pathOf(id))
      await api.appCommand(REMOVE, { instanceId: id, ...OURS })
    }
    api.store(KEPT, null)
  }

  async function make(own: Run): Promise<Now> {
    const { source } = own
    let saved: Saved | null = null
    const show = (text: string, part: number) => {
      own.now = { kind: 'running', text: own.isStopped ? strings.stopping : text, part }
      changed(false)
    }
    const goOn = () => {
      if (own.isStopped) throw new Stop(strings.whyStopped)
    }
    held = [source.id]
    const leave = takePlace(source.id, '')
    try {
      if (!leave) throw new Stop(words.changing)
      const why = await whyNotNow(api, source.id)
      if (why) throw new Stop(why)
      const [original, all, from] = await Promise.all([get(source.id), api.appCommand<Instance[]>(LIST, {}), pathOf(source.id)])
      if (original?.install_stage !== 'installed' || original.quarantined) throw new Stop(words.unfinished)
      const names = all.map(({ name }) => name)
      own.name = freeName(own.name, names)
      const working = freeName(strings.unfinishedName({ name: own.name }), names)
      goOn()

      const { game_version: gameVersion, loader, loader_version: loaderVersion, icon_path: iconPath, icon_config: iconConfig, shared_instance: shared, link } = original
      const job = await api.appCommand<InstallJob>(CREATE, { request: { name: firstName(own.name), gameVersion, loader, loaderVersion, iconPath, iconConfig, link: shared || link?.type === 'imported_modpack' ? null : link } })
      const id = job.instance_id ?? job.target?.instance_id
      if (!id || id === source.id) throw new Error('the app did not say which instance it made')
      saved = { id, job: job.job_id, name: own.name, working }
      api.store(KEPT, saved)
      held = [source.id, id]
      await edit(id, { name: working })
      const { status, error } = await installed(job.job_id)
      if (status !== 'succeeded') throw new Error(error?.message ?? status)
      goOn()

      const copy = await get(id)
      if (!copy) throw new Error('the new instance is gone')
      await edit(id, Object.fromEntries(TAKEN_OVER.map((setting) => [setting, original[setting] ?? null])))
      for (const [option, isOn] of Object.entries(copy.synced_options)) if (isOn && !original.synced_options[option]) await api.appCommand(SHARE, { instanceId: id, option, enabled: false })

      const to = await pathOf(id)
      const token = newToken()
      let isTold = false
      goOn()
      api.jobs?.start(token, { do: JOB, instance: to, from, with: own.with })
      const told = await follow<Told & { done?: number; all?: number; links?: string[] }>(outlasting, token, LOOK_MS, SILENT_LOOKS, ({ done = 0, all: bytes = 0 }) => {
        if (!bytes) return
        show(strings.copying({ percent: percent(done / bytes) }), done / bytes)
        if (!own.isStopped || isTold) return
        isTold = true
        stopCopying(to).catch((e: unknown) => api.report(`copying not stopped (${textOf(e)})`))
      })
      if (!told) throw new Stop(strings.whyProgram)
      if (told.trouble) throw troubleIn(told)
      goOn()

      show(strings.finishing, 1)
      await api.appCommand(SYNC, { instanceId: id })
      const items = await api.appCommand<Array<{ file_path: string; locked?: boolean }>>(ITEMS, { instanceId: source.id })
      for (const { file_path: projectPath, locked } of items) if (locked) await api.appCommand(FREEZE, { instanceId: id, projectPath, locked })
      goOn()
      await edit(id, { name: own.name })
      if (own.account) setAccountFor(id, own.account.id)
      api.store(KEPT, null)
      return { kind: 'done', id, links: told.links ?? [] }
    } catch (e) {
      const why = e instanceof Stop ? e.message : e instanceof NoProgram ? strings.whyProgram : strings.whyOther({ why: textOf(e) })
      let left = null
      if (saved) {
        own.isStopped = true
        show(strings.stopping, 0)
        await takeAway(saved).catch((error: unknown) => {
          left = saved?.working ?? null
          api.report(`unfinished copy not removed (${textOf(error)})`)
        })
      }
      return { kind: 'stopped', why, left }
    } finally {
      leave?.()
      held = []
    }
  }

  const left = api.stored<Saved>(KEPT)
  if (left) takeAway(left).catch((e: unknown) => api.report(`unfinished copy not removed (${textOf(e)})`))
  const stop = () => {
    if (run?.now.kind !== 'running' || run.isStopped) return
    run.isStopped = true
    run.now = { ...run.now, text: strings.stopping }
    changed(false)
  }
  api.onDispose(stop)

  return {
    now: () => run,
    stop,
    look: async (instanceId: string) => askProgram<Told & Sizes>(api, JOB, await pathOf(instanceId), {}),
    begin(wanted: Wanted): void {
      if (run?.now.kind === 'running') return
      const own: Run = { ...wanted, isStopped: false, now: { kind: 'running', text: strings.preparing, part: 0 } }
      run = own
      void make(own).then((now) => {
        own.now = now
        changed(true)
      })
    },
    leave(): void {
      if (run?.now.kind !== 'running') run = null
    },
  }
}

export type Copies = ReturnType<typeof createCopies>
