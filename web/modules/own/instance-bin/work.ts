import type { ReadyApi } from '../../../loader/src/api.ts'
import { Refused } from '../../../loader/src/fetch-filter.ts'
import { message } from '../../../loader/src/message.ts'
import { accountFor, setAccountFor } from '../../shared/accounts.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { askProgram, newToken, type Told } from '../../shared/jobs.ts'
import { takeNotesAlong } from '../../shared/notes.ts'
import { createQueue } from '../../shared/queue.ts'
import { words } from '../../shared/words.ts'
import { strings } from './strings.ts'

type Link = { type: string; modpack_project_id?: string | null; modpack_version_id?: string | null }

export interface Instance {
  id: string
  path: string
  name: string
  install_stage: string
  game_version: string
  loader: string
  loader_version?: string | null
  icon_path?: string | null
  icon_config?: unknown
  group_ids: string[]
  synced_options: Record<string, boolean>
  link?: Link | null
  shared_instance?: object | null
  [setting: string]: unknown
}

export interface Content {
  worlds: number
  bytes: number
}

export type Way = 'bin' | 'linked' | 'new'

export interface Seen {
  content: Content | null
  way: Way
}

export interface Kept {
  token: string
  at: number
  worlds: number | null
  bytes: number | null
  busy: boolean
  icon: string | null
  info: Instance
}

interface Answer extends Told {
  cause?: string
  why?: string
  entries?: Kept[]
  found?: Array<Partial<Content> & { cause?: string }>
}

interface Job {
  status: string
  instance_id?: string | null
  target?: { type?: string; instance_id?: string | null }
  error?: { message?: string } | null
}

export interface Back {
  made: Instance
  isShared: boolean
}

interface Going {
  servers?: string[] | null
  token: string
  id: string
  info: Instance
}

const LIST = 'plugin:instance|instance_list'
const GET = 'plugin:instance|instance_get'
const PATH = 'plugin:instance|instance_get_full_path'
const EDIT = 'plugin:instance|instance_edit'
const CREATE = 'plugin:install|install_create_instance'
const JOB = 'plugin:install|install_job_get'
const JOBS = 'plugin:install|install_job_list'
const SYNC = 'plugin:instance|instance_sync_content_files'
const SHARE = 'plugin:instance|instance_set_synced_option'
const SHARED = 'plugin:instance|instance_get_global_synced_options'
const GROUPS = 'plugin:instance|instance_list_groups'
const SETTINGS = 'plugin:settings|settings_get'
const WORLDS = 'plugin:worlds|get_instance_worlds'

const SAME = ['update_channel', 'java_path', 'extra_launch_args', 'custom_env_vars', 'memory', 'force_fullscreen', 'game_resolution', 'hooks', 'sandbox', 'visible_tabs']
const FAVORITES = 'group:favorites'
const SESSION = 'modranth:instanceBin'
const GOING = 'kept.going'
const FILLED = 'kept.filled'
const JOB_MS = 500
const BUSY_MS = 500
const BUSY_TRIES = 20
const FILES = 'files'
const BACK = 'back'
const SERVERS = 'multiplayer_servers'

export class Trouble extends Error {}

const freeName = (name: string, taken: string[]): string => {
  const base = name.replace(/ \(\d+\)$/, '')
  let free = name
  for (let count = 2; taken.includes(free); count++) free = `${base} (${count})`
  return free
}

export const isPackFromFile = ({ link }: Instance): boolean => link?.type === 'imported_modpack'

const linkOf = (instance: Instance): object | null => {
  const { link } = instance
  if (isPackFromFile(instance)) return null
  if (link?.type !== 'shared_instance' && link?.type !== 'modrinth_hosting') return link ?? null
  const { modpack_project_id: project_id, modpack_version_id: version_id } = link
  return project_id && version_id ? { type: 'modrinth_modpack', project_id, version_id } : null
}

const reasonOf = ({ cause, about, why }: Answer): string =>
  cause === 'held' ? strings.held({ name: about ?? '' })
  : cause === 'busy' ? strings.busy
  : cause === 'missing' ? strings.gone
  : cause === 'taken' ? strings.taken({ name: about ?? '' })
  : strings.noRoom({ why: about ?? why ?? String(cause) })

export type Work = ReturnType<typeof createWork>

export function createWork(api: ReadyApi, onChange: () => void) {
  const known = sessionStorage.getItem(SESSION)
  const session = known ?? newToken()
  sessionStorage.setItem(SESSION, session)
  const queue = createQueue<string>()
  const inTurn = <T>(work: () => Promise<T>) => queue(FILES, work)
  let isFirst = true
  let comingBack: string | null = null
  let entries: Kept[] | null = null

  const command = <T>(name: string, args: Record<string, unknown>): Promise<T> =>
    api.appCommand<T>(name, args).catch((e: unknown) => {
      throw e instanceof Error ? e : new Error((e as { message?: string } | null)?.message ?? String(e))
    })
  const rootOf = async (): Promise<string> => {
    const { custom_dir: next, prev_custom_dir: current } = await command<{ custom_dir: string; prev_custom_dir?: string | null }>(SETTINGS, {})
    return current ?? next
  }
  const ask = async (job: string, question: Record<string, unknown>) => askProgram<Answer>(api, job, await rootOf(), question)
  const serversOf = async (instanceId: string): Promise<string[]> =>
    (await command<Array<{ type: string; address?: string }>>(WORLDS, { instanceId })).flatMap(({ type, address }) => (type === 'server' && address ? [address] : []))
  const instances = () => command<Instance[]>(LIST, {})
  const instanceOf = (id: string) => command<Instance | null>(GET, { instanceId: id })

  const read = async (): Promise<void> => {
    const there = isFirst ? Object.fromEntries((await instances()).map(({ id, path }) => [id, path])) : {}
    const told = await ask('bin-list', { isFirst, session, there, going: api.stored<Going>(GOING)?.token })
    if (told.cause && told.cause !== 'missing') throw new Error(reasonOf(told))
    isFirst = false
    entries = (told.entries ?? []).sort((a, b) => b.at - a.at)
    api.store(FILLED, entries.length > 0 || null)
    onChange()
  }

  const look = async (paths: string[]): Promise<Array<Content | 'linked' | null>> => {
    const { found = [] } = await ask('bin-list', { look: paths })
    return paths.map((_, i) => {
      const { cause, worlds = 0, bytes = 0 } = found[i] ?? { cause: 'missing' }
      return cause === 'link' ? 'linked' : cause ? null : { worlds, bytes }
    })
  }

  const jobsNow = async (): Promise<Job[]> => (await command<Job[]>(JOBS, { includeFinished: false })).filter(({ status }) => status === 'queued' || status === 'running')
  const jobOf = (jobs: Job[], id: string) => jobs.find((job) => (job.instance_id ?? job.target?.instance_id) === id)
  const isNew = (jobs: Job[], id: string): boolean => jobOf(jobs, id)?.target?.type === 'new_instance'

  const see = async (all: Instance[]): Promise<Seen[]> => {
    const [found, jobs] = await Promise.all([look(all.map(({ path }) => path)), jobsNow()])
    return all.map(({ id }, i) => {
      const one = found[i] ?? null
      return one === 'linked' ? { content: null, way: 'linked' } : { content: one, way: isNew(jobs, id) ? 'new' : 'bin' }
    })
  }
  const canKeep = async (id: string): Promise<boolean> => {
    const info = await instanceOf(id)
    return !!info && (await see([info]))[0]?.way === 'bin'
  }

  const hindrance = async ({ id }: Instance): Promise<string> => {
    if (jobOf(await jobsNow(), id)) return words.unfinished
    const reason = await whyNotNow(api, id)
    return reason === words.unfinished ? '' : reason
  }

  const keep = async (id: string, content: Content | null, isPromised: boolean): Promise<Kept | null> => {
    const info = await instanceOf(id)
    if (!info) return null
    const leave = (): null => {
      if (isPromised) throw new Refused(strings.nothingDeleted({ why: strings.cannot }))
      return null
    }
    if (isNew(await jobsNow(), id)) return leave()
    const reason = await hindrance(info)
    if (reason) throw new Refused(strings.nothingDeleted({ why: reason }))
    const token = newToken()
    api.store(FILLED, true)
    let told: Answer
    try {
      told = await ask('bin-keep', { path: info.path, token, session, info, ...content })
    } catch (e) {
      api.report(`instance not kept (${message(e)})`)
      await takeBack(token, info.path)
      throw new Refused(strings.nothingDeleted({ why: strings.noAnswer({ why: message(e) }) }))
    }
    if (told.cause === 'link') return leave()
    if (told.cause === 'missing' && !(await hasFolder(id))) return null
    if (told.cause) {
      await takeBack(token, info.path)
      throw new Refused(strings.nothingDeleted({ why: reasonOf(told) }))
    }
    return { token, at: Date.now(), worlds: content?.worlds ?? null, bytes: content?.bytes ?? null, busy: false, icon: info.icon_path ?? null, info }
  }

  const hasFolder = (id: string): Promise<boolean> =>
    command(PATH, { instanceId: id }).then(
      () => true,
      () => false,
    )

  const takeBack = async (token: string, path: string): Promise<void> => {
    const attempt = () => ask('bin-back', { token, path }).catch((e: unknown): Answer => ({ cause: 'system', about: message(e) }))
    let told = await attempt()
    for (let tries = 0; told.cause === 'busy' && tries < BUSY_TRIES; tries++) {
      await new Promise<void>((resolve) => void api.after(BUSY_MS, resolve))
      told = await attempt()
    }
    if (told.cause && told.cause !== 'missing') api.report(`instance not taken back (${told.cause})`)
  }

  const isStillThere = async (id: string): Promise<boolean> => !!(await instanceOf(id).catch(() => null))

  const waitFor = async (job: { job_id: string }): Promise<string> => {
    for (;;) {
      const { status, error, instance_id: id, target } = await command<Job>(JOB, { jobId: job.job_id })
      const made = id ?? target?.instance_id
      if (status === 'succeeded' && made) return made
      if (status !== 'queued' && status !== 'running') throw new Trouble(strings.notMade({ why: error?.message ?? status }))
      await new Promise<void>((resolve) => void api.after(JOB_MS, resolve))
    }
  }

  const finish = async ({ token, id, info, servers: everybodys }: Going, say: (text: string) => void, isResumed = false): Promise<Back | null> => {
    const made = await instanceOf(id)
    if (!made) {
      api.store(GOING, null)
      return null
    }
    const reason = await hindrance(made)
    if (reason) throw new Trouble(reason)
    say(strings.moving)
    const shared = await command<Record<string, boolean>>(SHARED, {})
    const share = (option: string, enabled: boolean) => command(SHARE, { instanceId: id, option, enabled })
    for (const [option, isOn] of Object.entries(made.synced_options)) if (isOn && (shared[option] || !info.synced_options[option])) await share(option, false)
    const told = await ask('bin-back', { token, path: made.path, isNew: true })
    if (told.cause && !(isResumed && told.cause === 'missing')) throw new Trouble(strings.stillEmpty({ why: reasonOf(told) }))
    say(strings.finishing)
    const lesser = (what: string, act: () => Promise<unknown>) => act().catch((e: unknown) => api.report(`${what} not put back (${message(e)})`))
    await lesser('list of mods', () => command(SYNC, { instanceId: id }))
    await lesser('settings', () => command(EDIT, { instanceId: id, editInstance: Object.fromEntries(SAME.flatMap((name) => (name in info ? [[name, info[name]]] : []))) }))
    await lesser('groups', async () => {
      const there = (await command<Array<{ id: string }>>(GROUPS, {})).map((group) => group.id)
      const group_ids = info.group_ids.filter((group) => group === FAVORITES || there.includes(group))
      if (group_ids.length) await command(EDIT, { instanceId: id, editInstance: { group_ids } })
    })
    await lesser('account', async () => setAccountFor(id, accountFor(info.id)))
    await lesser('notes', async () => takeNotesAlong(info.id, id))
    let isShared = true
    const own = everybodys && (await serversOf(id).catch(() => null))
    const hasOnlyEverybodys = !!own && own.every((address) => everybodys.includes(address))
    for (const [option, isOn] of Object.entries(info.synced_options)) {
      if (!isOn || !shared[option]) continue
      if (option === SERVERS && !hasOnlyEverybodys) isShared = false
      else await share(option, true).catch(() => (isShared = false))
    }
    api.store(GOING, null)
    for (const key of [['instances'], ['worlds', 'recent']]) api.refreshQuery(key)
    return { made, isShared }
  }

  const putBack = (kept: Kept, say: (text: string) => void): Promise<Back> =>
    queue(BACK, async () => {
      const { token, info } = kept
      comingBack = token
      await inTurn(read)
      const entry = entries?.find((one) => one.token === token)
      if (!entry || entry.busy) throw new Trouble(entry ? strings.busy : strings.gone)
      const begun = api.stored<Going>(GOING)
      let back = begun?.token === token ? await inTurn(() => finish(begun, say)) : null
      if (!back) {
        const name = freeName(info.name, (await instances()).map((one) => one.name))
        const request = { name, gameVersion: info.game_version, loader: info.loader, loaderVersion: info.loader_version ?? null, iconPath: entry.icon, iconConfig: info.icon_config ?? null, link: linkOf(info) }
        const id = await waitFor(await command<{ job_id: string }>(CREATE, { request }))
        api.store(GOING, { token, id, info })
        const servers = info.synced_options[SERVERS] ? await serversOf(id).catch(() => null) : null
        const going = { token, id, info, servers }
        api.store(GOING, going)
        back = await inTurn(() => finish(going, say))
        if (!back) throw new Trouble(strings.notMade({ why: name }))
      }
      await inTurn(read).catch((e: unknown) => api.report(message(e)))
      return back
    }).finally(() => {
      if (comingBack === kept.token) comingBack = null
    })

  const empty = (tokens: string[]): Promise<void> =>
    inTurn(async () => {
      if (comingBack && tokens.includes(comingBack)) throw new Trouble(strings.busy)
      const told = await ask('bin-empty', { tokens })
      await read()
      if (told.cause) throw new Trouble(reasonOf(told))
    })

  const begin = (): Promise<void> =>
    queue(BACK, async () => {
      const going = api.stored<Going>(GOING)
      if (going) await inTurn(() => finish(going, () => {}, true)).catch((e: unknown) => api.report(`not finished putting back (${message(e)})`))
      if (isFirst) await inTurn(read)
    })

  return {
    entries: () => entries,
    isWorthALook: () => known === null || api.stored<boolean>(FILLED) === true || api.stored<Going>(GOING) !== null,
    read: () => inTurn(read),
    add(kept: Kept) {
      entries = [kept, ...(entries ?? [])]
      api.store(FILLED, true)
      onChange()
    },
    inTurn,
    see,
    canKeep,
    keep,
    takeBack,
    isStillThere,
    putBack,
    empty,
    begin,
  }
}
