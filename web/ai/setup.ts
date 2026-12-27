import { fittingVersions } from '../modules/shared/add.ts'
import { loadVersions, type Version } from '../modules/shared/content.ts'
import { Refusal, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import { ensureNoSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { NEW } from './consent.ts'
import { ensureIdle } from './guards.ts'
import { isLocked, nameOf, packVersion, readInstance, readItems, readPack, type AppInstance, type Listed } from './instances.ts'
import { instanceOf, newestJob, stateOf, untilDone, type Job, type JobState } from './jobs.ts'
import { changeValue, expectValue } from './kept.ts'
import { readProject, typeOf, type Blocked } from './plan.ts'
import { LOADERS, readGames, readLoaders } from './releases.ts'

interface GameVersion {
  minecraft: string
  loader: string
  loaderVersion: string | null
}

export interface Settings {
  name: string
  memory: number | null
  version: GameVersion
}

type Wanted = Partial<Pick<Settings, 'name' | 'memory'> & GameVersion & { pack: string }>

interface Java {
  parsed_version: number
  version: string
  path: string
}

const SETTINGS = ['name', 'memory', 'minecraft', 'loader', 'loaderVersion', 'pack']
const VERSION_SETTINGS = ['minecraft', 'loader', 'loaderVersion']
const NEWEST = 'newest'
const LEAST_MEMORY = 512
const LONGEST_NAME = 100
const LONGEST_WAIT_S = 20
const JAVA_WAIT_MS = 100 * 1000
const MODPACK = 'Its modpack decides the Minecraft version and the loader. Only the user can unlink it, in the settings of the instance.'
export const VERSION = 'Minecraft and loader'
export const PACK_VERSION = 'Modpack version'

export const settingsOf = (instance: AppInstance): Settings => ({
  name: instance.name,
  memory: instance.memory?.maximum ?? null,
  version: { minecraft: instance.game_version, loader: instance.loader, loaderVersion: instance.loader_version ?? null },
})

const PATCHES: { [K in keyof Settings]: (value: Settings[K]) => Record<string, unknown> } = {
  name: (name) => ({ name }),
  memory: (memory) => ({ memory: memory === null ? null : { maximum: memory } }),
  version: ({ minecraft, loader, loaderVersion }) => ({ game_version: minecraft, loader, loader_version: loaderVersion }),
}

export async function changeSetting<K extends keyof Settings>(app: App, instance: AppInstance, key: K, value: Settings[K]): Promise<void> {
  const look = async () => settingsOf(await readInstance(app, { id: instance.id }))[key]
  await changeValue(app, key === 'name' ? { ...instance, name: String(value) } : instance, key, await look(), value, () => app.call('edit', { instanceId: instance.id, editInstance: PATCHES[key](value) }), look)
}

export async function changePack(app: App, instance: AppInstance, version: string): Promise<Job> {
  expectValue(app, instance, 'pack', packVersion(instance), version)
  return app.call<Job>('updatePack', { instanceId: instance.id, versionId: version })
}

export const install = (app: App, { id }: AppInstance, force: boolean) => app.call<Job>('install', { instanceId: id, force })

function readName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!/[\p{L}\p{N}]/u.test(name) || name.length > LONGEST_NAME) throw new Refusal('BAD_REQUEST', `"name" is a text of 1 to ${LONGEST_NAME} characters, with a letter or a number.`)
  return name
}

function readSet(value: unknown): Wanted {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Refusal('BAD_REQUEST', `"set" names what to change: ${SETTINGS.join(', ')}.`)
  const set = Object.fromEntries(Object.entries(value).filter(([, one]) => one !== null && one !== undefined))
  const other = Object.keys(set).find((key) => !SETTINGS.includes(key))
  if (other) throw new Refusal('REFUSED', `"${other}" cannot be changed by an AI, only ${SETTINGS.join(', ')}.`)
  for (const key of [...VERSION_SETTINGS, 'pack']) if (key in set) textOf(set, key)
  if ('pack' in set && VERSION_SETTINGS.some((key) => key in set)) throw new Refusal('BAD_REQUEST', 'The modpack decides the Minecraft version and the loader, so name only "pack".')
  if ('memory' in set && !Number.isSafeInteger(set.memory)) throw new Refusal('BAD_REQUEST', '"memory" is a whole number of MiB.')
  return { ...set, ...('name' in set && { name: readName(set.name) }) }
}

async function resolveVersion(app: App, wanted: Partial<GameVersion>, now?: GameVersion): Promise<GameVersion> {
  const minecraft = wanted.minecraft ?? now?.minecraft ?? ''
  const loader = wanted.loader ?? now?.loader ?? 'vanilla'
  if (!LOADERS.includes(loader)) throw new Refusal('BAD_REQUEST', `"loader" is one of ${LOADERS.join(', ')}.`)
  if (minecraft !== now?.minecraft && !(await readGames(app)).some(({ id }) => id === minecraft)) throw new Refusal('NOT_FOUND', `There is no Minecraft version "${minecraft}".`)
  if (loader === 'vanilla') {
    if (wanted.loaderVersion) throw new Refusal('BAD_REQUEST', 'Without a loader there is no loader version.')
    return { minecraft, loader, loaderVersion: null }
  }
  const all = await readLoaders(app, loader, minecraft)
  const asked = wanted.loaderVersion ?? (loader === now?.loader ? now.loaderVersion : null)
  const found = all.find(({ id }) => id === asked)
  if (wanted.loaderVersion && !found) throw new Refusal('NOT_FOUND', `There is no ${loader} ${wanted.loaderVersion} for Minecraft ${minecraft}. The newest is ${all[0]?.id}.`)
  return { minecraft, loader, loaderVersion: (found ?? all.find(({ stable }) => stable) ?? all[0])?.id ?? null }
}

async function modsFor(app: App, items: Listed[], { minecraft, loader }: GameVersion) {
  const mods = items.filter((item) => item.enabled && item.project_type === 'mod')
  const fitting = loader === 'vanilla' ? new Map<string, Version>() : await fittingVersions(app.api(), mods.flatMap((item) => (item.project ? [{ project: item.project.id, type: typeOf(item) }] : [])), { gameVersion: minecraft, loader })
  return mods.map((item) => {
    const version = fitting.get(item.project?.id ?? '')
    return { name: nameOf(item), file: item.file_path, fits: !!version, version: version?.version_number ?? null }
  })
}

async function findPack(app: App, instance: AppInstance, wanted: string): Promise<{ id: string; from: string | null; to: string } | string> {
  if (!isLocked(instance)) return 'This instance does not belong to a modpack from Modrinth.'
  if (instance.shared_instance?.role === 'member') return 'Somebody shares this instance with the user and decides the version of its modpack.'
  const info = await readPack(app, instance)
  if (!info) return 'The app does not know the modpack of this instance.'
  const now = packVersion(instance)
  const next = wanted === NEWEST ? info.update_version : (await loadVersions(app.api(), [wanted])).get(wanted)
  if (!next || next.id === now) return wanted === NEWEST ? 'It has the newest version already.' : next ? 'It has this version already.' : `There is no version with the id "${wanted}".`
  if ('project_id' in next && next.project_id !== info.project.id) return `The version "${wanted}" belongs to another project.`
  return { id: next.id, from: info.version?.version_number ?? null, to: next.version_number }
}

async function planEdit(app: App, instance: AppInstance, wanted: Wanted) {
  const now = settingsOf(instance)
  const next: Partial<Settings> = {}
  const changes: Array<{ what: string; from: unknown; to: unknown }> = []
  const blocked: Blocked[] = []
  let mods: Awaited<ReturnType<typeof modsFor>> | undefined
  if (wanted.name !== undefined && wanted.name !== now.name) {
    next.name = wanted.name
    changes.push({ what: 'name', from: now.name, to: wanted.name })
  }
  if (wanted.memory !== undefined && wanted.memory !== null) {
    const most = Math.floor((await app.call<number>('computerMemory')) / 1024)
    const from = now.memory ?? (await app.call<{ memory?: { maximum: number } }>('settings')).memory?.maximum ?? null
    if (wanted.memory < LEAST_MEMORY || wanted.memory > most) blocked.push({ name: 'memory', why: `It has to be between ${LEAST_MEMORY} and ${most} MiB on this computer.` })
    else if (wanted.memory !== from) {
      next.memory = wanted.memory
      changes.push({ what: 'memory', from, to: wanted.memory })
    }
  }
  if (wanted.minecraft ?? wanted.loader ?? wanted.loaderVersion) {
    try {
      if (instance.link || instance.shared_instance?.role === 'member') throw new Refusal('REFUSED', MODPACK)
      const version = await resolveVersion(app, wanted, now.version)
      const parts = (['minecraft', 'loader', 'loaderVersion'] as const).filter((part) => version[part] !== now.version[part])
      if (parts.length) next.version = version
      changes.push(...parts.map((part) => ({ what: part, from: now.version[part], to: version[part] })))
      if (parts.includes('minecraft') || parts.includes('loader')) mods = await modsFor(app, await readItems(app, instance), version)
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (!['REFUSED', 'NOT_FOUND'].includes(code)) throw e
      blocked.push({ name: VERSION, why: message })
    }
  }
  let pack: string | undefined
  if (wanted.pack) {
    const found = await findPack(app, instance, wanted.pack)
    if (typeof found === 'string') blocked.push({ name: PACK_VERSION, why: found })
    else {
      pack = found.id
      changes.push({ what: 'pack', from: found.from, to: found.to })
    }
  }
  return { next, pack, changes, blocked, ...(mods && { mods }) }
}

export function setupHands(app: App): Record<string, Hand> {
  const finishing = new Set<string>()
  const madeBy = new Map<string, string>()
  const javas = new Map<number, Promise<void>>()

  const ensureNew = async (name: string) => {
    const all = await app.call<AppInstance[]>('instances')
    if (all.some((one) => one.name.trim().toLowerCase() === name.toLowerCase())) throw new Refusal('EXISTS', `There is an instance with the name "${name}" already. Use that one or take another name.`)
  }

  const makeNew = async (name: string, work: () => Promise<Job>) => {
    await ensureNew(name)
    await app.consent.allow({ id: NEW, name: 'new instances' })
    await ensureNew(name)
    const job = await work()
    const id = instanceOf(job)
    if (!id) throw new Refusal('APP_ERROR', 'The app did not say which instance it made. Look for it in the list.')
    app.consent.own(id)
    madeBy.set(id, job.job_id)
    return { job, answer: { id, name, state: stateOf(job).state } }
  }

  const keepMemory = async (job: Job, id: string, maximum: number) => {
    finishing.add(id)
    try {
      if ((await untilDone(app, job, Infinity)).state === 'ready') await app.call('edit', { instanceId: id, editInstance: PATCHES.memory(maximum) })
    } finally {
      finishing.delete(id)
    }
  }

  const loadJava = async (major: number) => {
    const path = await app.call<string>('installJava', { javaVersion: major })
    const java = await app.call<Java>('readJava', { path })
    if (java.parsed_version !== major) throw new Refusal('APP_ERROR', `The app loaded Java ${java.version}, but Java ${major} is needed.`)
    await app.call('useJava', { javaVersion: java })
  }

  const jobNow = async (id: string): Promise<JobState> => {
    if (finishing.has(id)) {
      const job = await newestJob(app, id, madeBy.get(id))
      const seen = job && stateOf(job)
      return seen && seen.state !== 'ready' ? seen : { state: 'working', step: 'finalizing' }
    }
    const job = await newestJob(app, id, madeBy.get(id))
    if (job) return stateOf(job)
    const { install_stage: stage } = await readInstance(app, { id })
    return stage === 'installed' ? { state: 'ready' } : { state: 'failed', why: 'It is not installed completely. Repair it.' }
  }

  return {
    create: (args) => app.alone(NEW, async () => {
      const name = readName(args.name)
      const { minecraft, loader, loaderVersion } = await resolveVersion(app, { minecraft: textOf(args, 'minecraft'), loader: textOf(args, 'loader'), ...(args.loaderVersion ? { loaderVersion: textOf(args, 'loaderVersion') } : {}) })
      return (await makeNew(name, () => app.call<Job>('create', { request: { name, gameVersion: minecraft, loader, loaderVersion, iconPath: null, iconConfig: null, link: null } }))).answer
    }),
    pack: (args) => app.alone(NEW, async () => {
      const project = await readProject(app, textOf(args, 'project'))
      if (!project) throw new Refusal('NOT_FOUND', 'There is no such project on Modrinth.')
      if (project.project_type !== 'modpack') throw new Refusal('BAD_REQUEST', `"${project.title}" is not a modpack.`)
      const name = readName(args.name ?? project.title.slice(0, LONGEST_NAME))
      const all = [...(await app.api().publicApi.get<Version[]>(`/v2/project/${project.id}/version?include_changelog=false`))].sort((a, b) => b.date_published.localeCompare(a.date_published))
      const version = args.version ? all.find(({ id }) => id === args.version) : (all.find((one) => one.version_type === 'release') ?? all[0])
      if (!version) throw new Refusal('NOT_FOUND', `"${project.title}" has no such version.`)
      const location = { type: 'fromVersionId', project_id: project.id, version_id: version.id, title: name, icon_url: project.icon_url ?? null }
      return (await makeNew(name, () => app.call<Job>('createPack', { location, postInstallEdit: null }))).answer
    }),
    copy: (args) => app.alone(NEW, async () => {
      const source = await readInstance(app, args)
      await ensureIdle(app, source)
      const name = readName(args.name ?? `${source.name.slice(0, LONGEST_NAME - 7)} (copy)`)
      const { job, answer } = await makeNew(name, async () => {
        await ensureIdle(app, source)
        const copyWith = (icon: { path: null; config: null } | null) => app.call<Job>('copy', { request: { sourceInstanceId: source.id, name, icon } })
        return copyWith(null).catch((e) => {
          if (!/instance icon/i.test(refusalOf(e).message)) throw e
          return copyWith({ path: null, config: null })
        })
      })
      const memory = source.memory?.maximum
      if (memory) void keepMemory(job, answer.id, memory).catch((e) => app.api().report(`memory of the copy not set (${refusalOf(e).message})`))
      return { ...answer, state: 'working' }
    }),
    async job(args) {
      const id = textOf(args, 'id')
      const wait = typeof args.wait === 'number' ? Math.min(Math.max(args.wait, 0), LONGEST_WAIT_S) : 0
      for (const until = Date.now() + wait * 1000; ;) {
        const now = await jobNow(id)
        if (now.state !== 'working' || Date.now() >= until) return now
        await sleep(app.win, 1000)
      }
    },
    edit: async (args) => {
      const wanted = readSet(typeof args.pack === 'string' ? { ...(args.set as object), pack: args.pack } : args.set)
      return app.alone(textOf(args, 'id'), async () => {
        const look = async () => {
          const instance = await readInstance(app, args)
          if (args.apply === true) {
            await ensureIdle(app, instance)
            if (wanted.minecraft ?? wanted.loader ?? wanted.loaderVersion ?? wanted.pack) ensureNoSearch(app, instance, await readItems(app, instance))
          }
          return { instance, ...(await planEdit(app, instance, wanted)) }
        }
        const { instance, next: _, pack: __, ...plan } = await look()
        if (args.apply !== true || !plan.changes.length) return { ...plan, applied: false, state: 'ready' }
        await app.consent.allow(instance)
        const { instance: now, next, pack, changes, blocked, mods } = await look()
        const made = new Set<string>()
        let state: JobState['state'] = 'ready'
        const carry = async (name: string, whats: string[], work: () => Promise<unknown>) => {
          try {
            await work()
            for (const what of whats) made.add(what)
          } catch (e) {
            blocked.push({ name, why: refusalOf(e).message })
          }
        }
        const { memory, name, version } = next
        if (memory !== undefined) await carry('memory', ['memory'], () => changeSetting(app, now, 'memory', memory))
        if (name !== undefined) await carry('name', ['name'], () => changeSetting(app, now, 'name', name))
        if (version) {
          await carry(VERSION, ['minecraft', 'loader', 'loaderVersion'], () => changeSetting(app, { ...now, name: made.has('name') && name ? name : now.name }, 'version', version))
          if (made.has('minecraft')) {
            state = 'failed'
            await carry(VERSION, [], async () => {
              state = stateOf(await install(app, now, false)).state
            })
          }
        }
        if (pack) {
          await carry(PACK_VERSION, ['pack'], async () => {
            state = stateOf(await changePack(app, { ...now, name: made.has('name') && name ? name : now.name }, pack)).state
          })
        }
        return { changes: changes.filter(({ what }) => made.has(what)), blocked, ...(mods && { mods }), applied: made.size > 0, state }
      })
    },
    repair: (args) => app.alone(textOf(args, 'id'), async () => {
      await ensureIdle(app, await readInstance(app, args))
      await app.consent.allow(await readInstance(app, args))
      const instance = await readInstance(app, args)
      await ensureIdle(app, instance)
      return { state: stateOf(isLocked(instance) ? await app.call<Job>('repairPack', { instanceId: instance.id }) : await install(app, instance, true)).state }
    }),
    async java(args) {
      const instance = await readInstance(app, args)
      const needs = await app.call<number>('neededJava', { instanceId: instance.id })
      const look = async () => {
        const java = await app.call<Java | null>('java', { instanceId: instance.id })
        const works = !!java && (await app.call<boolean>('testJava', { path: java.path, majorVersion: java.parsed_version }))
        return { needs, have: works ? java.version : null, installed: works && java.parsed_version === needs }
      }
      const now = await look()
      if (now.installed || args.install !== true) return now
      if (!javas.has(needs)) {
        await app.consent.allow(instance)
        if (!javas.has(needs)) javas.set(needs, loadJava(needs).finally(() => javas.delete(needs)))
      }
      const done = await Promise.race([javas.get(needs)?.then(() => true), sleep(app.win, JAVA_WAIT_MS).then(() => false)])
      if (done === false) throw new Refusal('NOT_READY', `The app is still loading Java ${needs}. Call again, it goes on.`)
      return { ...(await look()), installed: true }
    },
  }
}
