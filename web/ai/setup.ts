import { fittingVersions } from '../modules/shared/add.ts'
import { loadVersions, type Version } from '../modules/shared/content.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import { ensureNoSearch, ensureNotSearching } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { NEW } from './consent.ts'
import { cutName, LONGEST_NAME, stillCopying, type Copies } from './copies.ts'
import { ensureStill, ownFiles } from './files.ts'
import { GOES_ON } from './gate.ts'
import { ensureIdle, ensureInTime, STOPS } from './guards.ts'
import { isLocked, nameOf, packVersion, readInstance, readItems, readPack, type AppInstance, type Listed } from './instances.ts'
import { instanceOf, newestJob, noteBegun, stateOf, untilDone, whileAwaited, type Job, type JobState } from './jobs.ts'
import { changeValue, expectValue, isReturn, mark, valuesOf, writeValues, type Values } from './kept.ts'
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
const NOT_IN_NAMES = /[\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069]/u
const NEWEST = 'newest'
const LEAST_MEMORY = 512
const MOST_UNKNOWN = 8192
const LONGEST_WAIT_S = 20
const JAVA_WAIT_MS = 100 * 1000
const MODPACK = 'Its modpack decides the Minecraft version and the loader. Newer ones come with a newer version of the pack.'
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

export async function changeSetting<K extends keyof Settings>(app: App, instance: AppInstance, key: K, value: Settings[K], args: Args): Promise<void> {
  const look = async () => settingsOf(await readInstance(app, { id: instance.id }))[key]
  const now = await look()
  await changeValue(app, key === 'name' ? { ...instance, name: String(value) } : instance, key, now, value, (note) => app.change('edit', { instanceId: instance.id, editInstance: PATCHES[key](value) }, args, note), look)
}

const install = async (app: App, { id }: AppInstance, force: boolean, args: Args) => noteBegun(id, await app.change<Job>('install', { instanceId: id, force }, args))

export async function setVersion(app: App, instance: AppInstance, version: GameVersion, args: Args): Promise<void> {
  const look = async () => settingsOf(await readInstance(app, { id: instance.id })).version
  const now = await look()
  let undo: (() => void) | null = null
  const note = () => {
    undo = expectValue(app, instance, 'version', now, version, '')
  }
  if (mark(now) === mark(version)) {
    await ensureStill(app, instance, args)
    return note()
  }
  try {
    await app.change('edit', { instanceId: instance.id, editInstance: PATCHES.version(version) }, args, note)
  } catch (e) {
    if (undo && mark(await look()) === mark(now)) (undo as () => void)()
    throw e
  }
}

async function settleReturn(app: App, instance: AppInstance, key: 'version' | 'pack', job: Job): Promise<void> {
  const { state } = await untilDone(app, job, Infinity, true)
  const { [key]: value, ...others } = valuesOf(app, instance.id)
  if (state === 'ready' && value?.job === job.job_id && isReturn(value)) writeValues(app, instance, others)
}

function writeJob(app: App, instance: AppInstance, values: Values): void {
  try {
    writeValues(app, instance, values)
  } catch {
    throw new Refusal('APP_ERROR', 'The app is installing it now, but that cannot be saved, so "Put back" may not know all of it later. Wait until it is ready.')
  }
}

export async function installVersion(app: App, instance: AppInstance, args: Args): Promise<Job> {
  const job = await install(app, instance, false, args)
  const { version, ...others } = valuesOf(app, instance.id)
  if (version) writeJob(app, instance, { ...others, version: { ...version, job: job.job_id } })
  void settleReturn(app, instance, 'version', job).catch(() => {})
  return job
}

async function overwriteFiles(app: App, instance: AppInstance, next: string | null, work: () => Promise<Job>): Promise<Job> {
  const { id } = instance
  const now = packVersion(instance)
  const files = await ownFiles(app, instance)
  const first = valuesOf(app, id).pack?.was
  const job = noteBegun(id, await work())
  writeJob(app, instance, Object.fromEntries(Object.entries(valuesOf(app, id)).map(([key, value]) => {
    const { pack = now } = value
    if (key === 'pack') return [key, { ...value, job: job.job_id }]
    return [key, files.includes(key) && (next !== first || pack === next) ? { ...value, pack, job: job.job_id } : value]
  })))
  return job
}

export function changePack(app: App, instance: AppInstance, version: string, args: Args): Promise<Job> {
  const { id } = instance
  return overwriteFiles(app, instance, version, async () => {
    let undo = () => {}
    const job = await app.change<Job>('updatePack', { instanceId: id, versionId: version }, args, () => {
      undo = expectValue(app, instance, 'pack', packVersion(instance), version, '')
    }).catch((e) => {
      undo()
      throw e
    })
    void settleReturn(app, instance, 'pack', job).then(() => app.api().refreshQuery(['linkedModpackInfo', id])).catch(() => {})
    return job
  })
}

const repairPack = (app: App, instance: AppInstance, args: Args) => overwriteFiles(app, instance, packVersion(instance), () => app.change<Job>('repairPack', { instanceId: instance.id }, args))

function readName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!/[\p{L}\p{N}]/u.test(name) || NOT_IN_NAMES.test(name) || name.length > LONGEST_NAME) throw new Refusal('BAD_REQUEST', `"name" is one line of 1 to ${LONGEST_NAME} characters, with a letter or a number.`)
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
    return { name: nameOf(item), file: item.file_path, fits: version ? true : item.project && item.version ? false : null, version: version?.version_number ?? null }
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

async function readMost(app: App): Promise<{ most: number; why: string }> {
  try {
    const most = Math.floor((await app.call<number>('computerMemory')) / 1024 / 2)
    if (most > 0) return { most, why: `It has to be between ${LEAST_MEMORY} and ${most} MiB, half of this computer.` }
  } catch {}
  return { most: MOST_UNKNOWN, why: `The app could not say how much memory this computer has, so it has to be between ${LEAST_MEMORY} and ${MOST_UNKNOWN} MiB.` }
}

async function planEdit(app: App, instance: AppInstance, wanted: Wanted, items?: Listed[]) {
  const now = settingsOf(instance)
  const next: Partial<Settings> = {}
  const changes: Array<{ what: string; from: unknown; to: unknown; version?: string }> = []
  const blocked: Blocked[] = []
  let mods: Awaited<ReturnType<typeof modsFor>> | undefined
  if (wanted.name !== undefined && wanted.name !== now.name) {
    const isTaken = (await app.call<AppInstance[]>('instances')).some(({ id, name }) => id !== instance.id && name.trim().toLowerCase() === wanted.name?.toLowerCase())
    if (isTaken) blocked.push({ name: 'name', why: `There is an instance with the name "${wanted.name}" already.` })
    else {
      next.name = wanted.name
      changes.push({ what: 'name', from: now.name, to: wanted.name })
    }
  }
  if (wanted.memory !== undefined && wanted.memory !== null) {
    const { most, why } = await readMost(app)
    const from = now.memory ?? (await app.call<{ memory?: { maximum: number } }>('settings')).memory?.maximum ?? null
    if (wanted.memory < LEAST_MEMORY || wanted.memory > most) blocked.push({ name: 'memory', why })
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
      if (parts.includes('minecraft') || parts.includes('loader')) mods = await modsFor(app, items ?? (await readItems(app, instance)), version)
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
      changes.push({ what: 'pack', from: found.from, to: found.to, version: found.id })
    }
  }
  return { next, pack, changes, blocked, ...(mods && { mods }) }
}

export function setupHands(app: App, copies: Copies): Record<string, Hand> {
  const javas = new Map<number, Promise<void>>()
  const failedJavas = new Map<number, unknown>()

  const ensureNew = async (name: string) => {
    const all = await app.call<AppInstance[]>('instances')
    if (all.some((one) => one.name.trim().toLowerCase() === name.toLowerCase())) throw new Refusal('EXISTS', `There is an instance with the name "${name}" already. Use that one or take another name.`)
  }

  const withCopy = async <T>(id: string, args: Args, work: (isMade: boolean) => Promise<T | null>) => {
    const done = await app.alone(id, () => work(false))
    if (done) return done
    const copying = await copies.awaitCopyOf(id, args)
    return copying ? stillCopying(copying) : app.alone(id, () => work(true))
  }

  const readMemory = async ({ memory }: Args): Promise<number | null> => {
    if (memory === undefined || memory === null) return null
    const { most, why } = await readMost(app)
    if (typeof memory !== 'number' || !Number.isSafeInteger(memory) || memory < LEAST_MEMORY || memory > most) throw new Refusal('BAD_REQUEST', `"memory" is a whole number of MiB. ${why}`)
    return memory
  }

  const makeNew = async (args: Args, name: string, work: () => Promise<Job>, memory: number | null = null, isOwn = () => true) => {
    await ensureNew(name)
    await app.consent.allow({ id: NEW, name: 'new instances' }, args)
    return app.alone(NEW, async () => {
      ensureInTime(args)
      await ensureNew(name)
      ensureInTime(args)
      const job = await work()
      const id = instanceOf(job)
      if (!id) throw new Refusal('APP_ERROR', 'The app did not say which instance it made. Look for it in the list.')
      if (isOwn()) app.consent.own(id)
      noteBegun(id, job)
      if (memory) copies.giveMemory(id, name, job, memory)
      return { id, name, state: stateOf(job).state }
    })
  }

  const loadJava = async (major: number, args: Args) => {
    const path = await app.change<string>('installJava', { javaVersion: major }, args)
    const java = await app.call<Java>('readJava', { path })
    if (java.parsed_version !== major) throw new Refusal('APP_ERROR', `The app loaded Java ${java.version}, but Java ${major} is needed.`)
    await app.change('useJava', { javaVersion: java }, GOES_ON.java)
    app.api().refreshQuery(['system', 'java-versions'])
  }

  const jobNow = async (id: string): Promise<JobState> => {
    const isCopied = copies.isGoingOn(id)
    const job = await newestJob(app, id)
    const seen = job && stateOf(job)
    if (isCopied) return seen && seen.state !== 'ready' ? seen : { state: 'working', step: 'finalizing' }
    if (seen && seen.state !== 'ready') return seen
    const why = copies.tellWhy(id)
    if (why) return { state: 'failed', why }
    if (seen) return seen
    const { install_stage: stage } = await readInstance(app, { id })
    return stage === 'installed' ? { state: 'ready' } : { state: 'failed', why: 'It is not installed completely. Repair it.' }
  }

  return {
    async create(args) {
      const name = readName(args.name)
      const { minecraft, loader, loaderVersion } = await resolveVersion(app, { minecraft: textOf(args, 'minecraft'), loader: textOf(args, 'loader'), ...(args.loaderVersion ? { loaderVersion: textOf(args, 'loaderVersion') } : {}) })
      const memory = await readMemory(args)
      return makeNew(args, name, () => app.change<Job>('create', { request: { name, gameVersion: minecraft, loader, loaderVersion, iconPath: null, iconConfig: null, link: null } }, args), memory)
    },
    async pack(args) {
      const project = await readProject(app, textOf(args, 'project'))
      if (!project) throw new Refusal('NOT_FOUND', 'There is no such project on Modrinth.')
      if (project.project_type !== 'modpack') throw new Refusal('BAD_REQUEST', `${quoted(project.title)} is not a modpack.`)
      const name = readName(args.name ?? cutName(project.title))
      const all = [...(await app.api().publicApi.get<Version[]>(`/v2/project/${project.id}/version?include_changelog=false`))].sort((a, b) => b.date_published.localeCompare(a.date_published))
      const version = args.version ? all.find(({ id }) => id === args.version) : (all.find((one) => one.version_type === 'release') ?? all[0])
      if (!version) throw new Refusal('NOT_FOUND', `${quoted(project.title)} has no such version.`)
      const location = { type: 'fromVersionId', project_id: project.id, version_id: version.id, title: name, icon_url: project.icon_url ?? null }
      const memory = await readMemory(args)
      return makeNew(args, name, () => app.change<Job>('createPack', { location, postInstallEdit: null }, args), memory)
    },
    async copy(args) {
      const source = await readInstance(app, args)
      app.consent.check(source)
      await ensureIdle(app, source)
      await ensureNotSearching(app, source)
      const name = readName(args.name ?? `${cutName(source.name, LONGEST_NAME - 7)} (copy)`)
      const memory = await readMemory(args)
      const answer = await makeNew(args, name, () => app.alone(source.id, async () => {
        app.consent.check(source)
        await ensureIdle(app, source)
        await ensureNotSearching(app, source)
        return copies.begin(await readInstance(app, args), name, memory, args)
      }), null, () => app.consent.isAllowed(source.id))
      return { ...answer, state: 'working' }
    },
    async job(args) {
      const id = textOf(args, 'id')
      const wait = typeof args.wait === 'number' ? Math.min(Math.max(args.wait, 0), LONGEST_WAIT_S) : 0
      for (const until = Date.now() + wait * 1000; ;) {
        const now = await jobNow(id)
        if (now.state !== 'working' || Date.now() >= until) return now
        await sleep(app.win, 1000)
      }
    },
    async edit(args) {
      const wanted = readSet(typeof args.pack === 'string' ? { ...(args.set as object), pack: args.pack } : args.set)
      const id = textOf(args, 'id')
      const copying = args.apply === true ? await copies.awaitCopyOf(id, args) : null
      if (copying) return stillCopying(copying)
      const look = async () => {
        const instance = await readInstance(app, args)
        let items: Listed[] | undefined
        if (args.apply === true) {
          await ensureIdle(app, instance)
          if (wanted.minecraft ?? wanted.loader ?? wanted.loaderVersion ?? wanted.pack) ensureNoSearch(app, instance, (items = await readItems(app, instance)))
        }
        return { instance, ...(await planEdit(app, instance, wanted, items)) }
      }
      const { instance, next: _, pack: __, shared, ...plan } = await app.alone(id, async () => {
        const seen = await look()
        if (!seen.pack) return { ...seen, shared: [] }
        try {
          await ensureIdle(app, seen.instance)
          ensureNoSearch(app, seen.instance, await readItems(app, seen.instance))
          return { ...seen, shared: await copies.ensureCopyable(seen.instance) }
        } catch (e) {
          if (args.apply === true) throw e
          return { ...seen, shared: [], changes: seen.changes.filter(({ what }) => what !== 'pack'), blocked: [...seen.blocked, { name: PACK_VERSION, why: refusalOf(e).message }] }
        }
      })
      if (args.apply !== true || !plan.changes.length) return { ...plan, applied: false, state: 'ready', ...(shared.length && { shared }) }
      await app.consent.allow(instance, args)
      return withCopy(id, args, async (isMade) => {
        ensureInTime(args)
        const { instance: now, next, pack, changes, blocked, mods } = await look()
        const copy = pack ? await copies.saveBefore(now, args, isMade) : null
        if (copy && !copy.isDone) return null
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
        if (memory !== undefined) await carry('memory', ['memory'], () => changeSetting(app, now, 'memory', memory, args))
        if (name !== undefined) await carry('name', ['name'], () => changeSetting(app, now, 'name', name, args))
        if (version) {
          await carry(VERSION, ['minecraft', 'loader', 'loaderVersion'], () => setVersion(app, { ...now, name: made.has('name') && name ? name : now.name }, version, args))
          if (made.has('minecraft')) {
            state = 'failed'
            await carry(VERSION, [], async () => {
              state = stateOf(await installVersion(app, { ...now, name: made.has('name') && name ? name : now.name }, args)).state
            })
          }
        }
        if (pack) {
          await carry(PACK_VERSION, ['pack'], async () => {
            state = stateOf(await changePack(app, { ...now, name: made.has('name') && name ? name : now.name }, pack, args)).state
          })
        }
        return { changes: changes.filter(({ what }) => made.has(what)), blocked, ...(mods && { mods }), applied: made.size > 0, state, ...(copy && { copy: copy.name, shared }) }
      })
    },
    async repair(args) {
      const found = await readInstance(app, args)
      const copying = await copies.awaitCopyOf(found.id, args)
      if (copying) return stillCopying(copying)
      await ensureIdle(app, found)
      await ensureNotSearching(app, found)
      await app.consent.allow(found, args)
      return withCopy(found.id, args, async (isMade) => {
        ensureInTime(args)
        const instance = await readInstance(app, args)
        await ensureIdle(app, instance)
        await ensureNotSearching(app, instance)
        if (!isLocked(instance)) {
          return { state: stateOf(await install(app, instance, true, args)).state }
        }
        const shared = await copies.ensureCopyable(instance)
        const copy = await copies.saveBefore(instance, args, isMade)
        return copy.isDone ? { state: stateOf(await repairPack(app, instance, args)).state, copy: copy.name, shared } : null
      })
    },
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
      if (instance.java_path) throw new Refusal('REFUSED', `${quoted(instance.name)} has a Java of its own that does not fit, and the game uses that one. It needs Java ${needs}. Only the user can change it, in the settings of the instance, under Java and memory.`)
      if (STOPS.includes(refusalOf(failedJavas.get(needs)).code)) failedJavas.delete(needs)
      if (!javas.has(needs)) {
        await app.consent.allow(instance, args)
        ensureInTime(args)
        if (!javas.has(needs) && !failedJavas.has(needs)) javas.set(needs, loadJava(needs, args).catch((e) => void failedJavas.set(needs, e)).finally(() => javas.delete(needs)))
      }
      if (!(await whileAwaited(app, args, javas.get(needs) ?? Promise.resolve(), JAVA_WAIT_MS))) return { ...now, loading: true }
      const failed = failedJavas.get(needs)
      failedJavas.delete(needs)
      if (failed) throw failed
      return look()
    },
  }
}
