import type { Store } from '../loader/src/settings.ts'
import { quoted, Refusal, type Args } from './api.ts'
import { keep, MODULE, readStored, sleep, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { list, listInside, OUR_FOLDERS, ourFolderIn } from './files.ts'
import { GOES_ON } from './gate.ts'
import { holdWhile, sharesWithOthers } from './guards.ts'
import { readInstance, readItems, type AppInstance } from './instances.ts'
import { instanceOf, untilDone, whileAwaited, type Job } from './jobs.ts'
import { mark } from './kept.ts'
import type { Kind } from './kinds.ts'

interface Copy {
  id: string
  source: string | null
  name: string
  job: string | null
  memory: number | null
  state: string | null
  at: number
  why: string | null
}

interface Aside {
  id: string
  path: string
  bytes: number[]
}

interface Seen {
  state: string
  at: number
  own: Array<{ path: string; size?: number | null; modified: number }>
  files: string[]
  there: Set<string>
  links: string[]
  shared: string[]
  unlinked: Array<{ one: Shared; isOn: boolean }>
  hasLink: boolean
}

export interface Copies {
  begin(source: AppInstance, name: string, memory: number | null, args: Args): Promise<Job>
  giveMemory(id: string, name: string, job: Job, memory: number): void
  isGoingOn(id: string): boolean
  tellWhy(id: string): string | null
  awaitCopyOf(source: string, args: Args): Promise<string | null>
  ensureCopyable(source: AppInstance): Promise<string[]>
  saveBefore(source: AppInstance, args: Args, isMade?: boolean): Promise<{ name: string; isDone: boolean }>
}

export const LONGEST_NAME = 100
export const cutName = (name: string, most = LONGEST_NAME): string => name.slice(0, most).replace(/[\ud800-\udbff]$/, '')
export const stillCopying = (copy: string) => ({ changes: [], blocked: [], applied: false, state: 'working', copy })
const COPIES = 'kept.copies'
const ASIDE = 'kept.aside'
const LINKING = Symbol('linking')
const FIRST = ['saves', 'config']
const BACKUPS = 'backups'
const NOT_NEEDED = ['logs', 'crash-reports', BACKUPS]
const APPS_OWN = /^(?:mods|resourcepacks|shaderpacks|datapacks)\/[^/]+\.(?:jar|zip)(?:\.disabled)?$/i
const SHARED = [
  { option: 'multiplayer_servers', file: 'servers.dat', name: 'the server list', click: 'Sync multiplayer servers' },
  { option: 'creative_hotbars', file: 'hotbar.nbt', name: 'the saved hotbars', click: 'Sync saved creative hotbars' },
  { option: 'command_history', file: 'command_history.txt', name: 'the command history', click: 'Sync command history' },
  { option: 'game_options', file: null, name: 'most settings of the game', click: null },
] as const
type Shared = (typeof SHARED)[number]
const MOST_COMPARED = 20
const LARGEST_COMPARED = 1024 * 1024
const LOOK_MS = 1000
const BRING_BACK_MS = 5000
const LONGEST_WAIT_MS = 100 * 1000
const MOST_NAMED = 5

const listed = (paths: string[]) => paths.slice(0, MOST_NAMED).join(', ') + (paths.length > MOST_NAMED ? ` and ${paths.length - MOST_NAMED} more` : '')
const plain = (path: string) => path.replace(/\.disabled$/i, '')

async function lookAt(app: App, instance: AppInstance): Promise<Seen> {
  const { id, name, game_version: minecraft, loader, loader_version: version, link, memory, last_played: played } = instance
  const at = Math.floor(Date.now() / 1000)
  const items = await readItems(app, instance)
  const on = await Promise.all(SHARED.map(({ option }) => sharesWithOthers(app, instance, option)))
  const shared = SHARED.filter((_, i) => on[i])
  const isShared = (path: string) => shared.some(({ file }) => file === path)
  const top = await list(app, id, '')
  const folders = top.filter((one) => one.type === 'directory' && !NOT_NEEDED.includes(one.name) && !one.name.startsWith(OUR_FOLDERS)).map((one) => one.name)
  const inside = await listInside(app, id, folders.sort((a, b) => Number(FIRST.includes(b)) - Number(FIRST.includes(a)) || a.localeCompare(b)))
  const all = [...top.flatMap((one) => (one.type === 'directory' ? [] : [{ ...one, path: one.name }])), ...inside]
  const own = all.filter(({ path }) => !isShared(path)).sort((a, b) => a.path.localeCompare(b.path))
  const others = own.filter(({ path }) => !APPS_OWN.test(path))
  return {
    state: mark([name, minecraft, loader, version, link, memory, played, items.map((item) => `${item.file_path} ${item.version?.id}`).sort(), own.map(({ path, size }) => [path, size])]),
    at,
    own,
    files: [...items.flatMap((item) => (item.fromPack ? [] : [plain(item.file_path)])), ...others.map(({ path }) => path)],
    there: new Set([...items.map((item) => plain(item.file_path)), ...all.flatMap(({ path, type }) => (type === 'file' || APPS_OWN.test(path) ? [path] : []))]),
    links: others.flatMap(({ path, type }) => (type === 'file' ? [] : [path])),
    shared: shared.map(({ name }) => name),
    unlinked: SHARED.flatMap((one, i) => (top.some(({ name, type }) => name === one.file && type === 'file') ? [{ one, isOn: !!on[i] }] : [])),
    hasLink: top.some(({ name, type }) => type !== 'file' && SHARED.some(({ file }) => file === name)),
  }
}

async function inTheWay(app: App, { id }: AppInstance, { unlinked, hasLink }: Seen): Promise<Seen['unlinked']> {
  if (!unlinked.length || (app.api().facts.os === 'windows' && !hasLink)) return []
  const { capabilities } = await app.call<{ capabilities: Array<{ option: string; supported: boolean }> }>('sharing', { instanceId: id })
  return unlinked.filter(({ one }) => capabilities.some(({ option, supported }) => supported && option === one.option))
}

const needsClick = (files: Shared[], isOn = false) => new Refusal('REFUSED', `The app cannot copy this instance: it shares ${files.map(({ name }) => name).join(', ')} between instances, and this one has a file of its own (${files.map(({ file }) => file).join(', ')}). Nothing was changed. The user can change that in the settings of the instance, under Syncing: switch ${files.map(({ click }) => `"${click}"`).join(', ')} ${isOn ? 'off and on again' : 'on'}.`)

const readAside = ({ store }: Pick<App, 'store'>): Aside | null => readStored<Aside>(store, MODULE, ASIDE)
const readCopies = ({ store }: Pick<App, 'store'>): Copy[] => {
  const all = readStored<Copy[]>(store, MODULE, COPIES)
  return Array.isArray(all) ? all : []
}

export const isCopyUnfinished = (store: Store): boolean => !!readAside({ store }) || readCopies({ store }).some(({ job }) => job)

async function writeBack(app: App): Promise<void> {
  const aside = readAside(app)
  if (!aside) return
  const { id, path, bytes } = aside
  if ((await readInstance(app, { id }).then(() => true, (e) => refusalOf(e).code !== 'NOT_FOUND')) && !(await list(app, id, '')).some(({ name }) => name === path)) {
    await app.change('writeFile', { instanceId: id, path, bytes, createOnly: true }, { until: Infinity })
  }
  keep(app.store, MODULE, ASIDE, null)
}

async function linkShared(app: App, { id }: AppInstance, files: Shared[], args: Args): Promise<void> {
  await writeBack(app)
  const readPlain = async () => {
    const top = await list(app, id, '')
    return files.filter(({ file }) => top.some(({ name, type }) => name === file && type === 'file'))
  }
  await app.change('linkShared', { instanceId: id }, args)
  for (const { file: path } of await readPlain()) {
    if (!path) continue
    const bytes = Array.from(await app.call<number[]>('file', { instanceId: id, path }))
    if (!keep(app.store, MODULE, ASIDE, { id, path, bytes } satisfies Aside)) {
      keep(app.store, MODULE, ASIDE, null)
      throw new Refusal('APP_ERROR', `"${path}" cannot be kept while the app links it anew, so nothing was changed.`)
    }
    try {
      await app.change('removeFile', { instanceId: id, path, recursive: false }, args)
      await app.change('linkShared', { instanceId: id }, { until: Infinity })
    } finally {
      await writeBack(app)
    }
  }
  const left = await readPlain()
  if (left.length) throw needsClick(left, true)
}

export function keepCopies(app: App): Copies {
  const going = new Map<string, Promise<void>>()
  const read = () => readCopies(app)
  const save = (id: string, copy: Copy | null) => {
    const all = [...read().filter((one) => one.id !== id), ...(copy ? [copy] : [])]
    return keep(app.store, MODULE, COPIES, all.length ? all : null)
  }

  const isReady = () => {
    try {
      return !!app.api()
    } catch {
      return false
    }
  }

  const isThere = (id: string) => readInstance(app, { id }).then((found) => found, () => null)

  const setMemory = (id: string, memory: number | null, kind: Kind): Promise<string | null> => app.alone(id, async () => {
    const now = await readInstance(app, { id })
    if (!memory || now.memory) return
    if (app.consent.isOff(kind)) throw new Refusal('REFUSED', 'The user has set this to "Never" since.')
    await app.change('edit', { instanceId: id, editInstance: { memory: { maximum: memory } } }, GOES_ON.copy)
  }).then(() => null, (e) => `It has the default memory of the app, not ${memory} MiB: ${refusalOf(e).message}`)

  const finish = async ({ id, source, job, memory, state: kept }: Copy, seen?: Seen): Promise<string | null> => {
    while (!isReady()) await sleep(app.win, LOOK_MS)
    const { state, why } = await untilDone(app, { job_id: job ?? '' }, Infinity, true)
    const made = await isThere(id)
    if (!made || (state === 'failed' && made.install_stage !== 'installed')) return kept && (why ?? 'The app did not finish it.')
    const withoutMemory = await setMemory(id, memory, kept ? 'instance' : 'new')
    const top = await list(app, id, '')
    const backups = top.some(({ name, type }) => name === BACKUPS && type === 'directory') ? await list(app, id, BACKUPS) : []
    const ours = [...top.map(({ name }) => name), ...backups.map(({ name }) => `${BACKUPS}/${name}`)].filter(ourFolderIn)
    for (const path of ours) await app.change('removeFile', { instanceId: id, path, recursive: true }, { until: Infinity }).catch(() => {})
    const original = seen || !source ? null : await isThere(source)
    const wanted = seen ?? (original && (await lookAt(app, original)))
    if (!wanted) return withoutMemory
    const { there } = await lookAt(app, made)
    const lacks = wanted.files.filter((path) => !there.has(path))
    return lacks.length ? `The copy is not complete, the app left out: ${listed(lacks)}.` : withoutMemory
  }

  const follow = (copy: Copy, seen?: Seen) => {
    const work = finish(copy, seen)
      .catch((e) => `It is not known whether the copy is complete: ${refusalOf(e).message}`)
      .then((why) => {
        going.delete(copy.id)
        save(copy.id, why || copy.state ? { ...copy, job: null, why } : null)
      })
    going.set(copy.id, work)
    if (copy.source) holdWhile(copy.source, work)
    return work
  }

  const bringBack = async () => {
    while (!isReady()) await sleep(app.win, LOOK_MS)
    while (readAside(app)) await app.alone(LINKING, () => writeBack(app)).catch(() => sleep(app.win, BRING_BACK_MS))
  }

  const ensureNoOwnFile = async (source: AppInstance, seen: Seen): Promise<Shared[]> => {
    const files = await inTheWay(app, source, seen)
    const own = files.filter(({ isOn }) => !isOn)
    if (own.length) throw needsClick(own.map(({ one }) => one))
    return files.map(({ one }) => one)
  }

  const make = async (source: AppInstance, name: string, memory: number | null, args: Args, seen: Seen, isKept: boolean) => {
    const files = await ensureNoOwnFile(source, seen)
    if (files.length) await app.alone(LINKING, () => linkShared(app, source, files, args)).finally(() => void bringBack())
    const copyWith = (icon: { path: null; config: null } | null) => app.change<Job>('copy', { request: { sourceInstanceId: source.id, name, icon } }, args)
    const job = await copyWith(null).catch((e) => {
      if (!/instance icon/i.test(refusalOf(e).message)) throw e
      return copyWith({ path: null, config: null })
    })
    const id = instanceOf(job)
    if (!id) {
      holdWhile(source.id, untilDone(app, job, Infinity, true))
      return { job, work: null, id }
    }
    const copy: Copy = { id, source: source.id, name, job: job.job_id, memory: memory ?? source.memory?.maximum ?? null, state: isKept ? seen.state : null, at: seen.at, why: null }
    if (isKept) for (const old of read()) if (old.source === source.id && old.state) save(old.id, null)
    save(id, copy)
    return { job, id, work: follow(copy, seen) }
  }

  const isAsCopied = async ({ state, own }: Seen, source: string, copy: Copy): Promise<boolean> => {
    if (state !== copy.state) return false
    const newer = own.filter(({ modified }) => !(modified < copy.at))
    if (newer.length > MOST_COMPARED || newer.some(({ size }) => (size ?? Infinity) > LARGEST_COMPARED)) return false
    const readBytes = (instanceId: string, path: string) => app.call<number[]>('file', { instanceId, path }).then(String, () => null)
    for (const { path } of newer) {
      const [now, before] = await Promise.all([readBytes(source, path), readBytes(copy.id, path)])
      if (now === null || now !== before) return false
    }
    return true
  }

  const noWayBack = (why: string) => new Refusal('APP_ERROR', `${why} So there would be no way back, and nothing was changed.`)

  const prepare = async (source: AppInstance): Promise<{ seen: Seen; copy: Copy | null }> => {
    const seen = await lookAt(app, source)
    if (seen.links.length) throw new Refusal('REFUSED', `Before this the app copies the whole instance, and it leaves out links to other places: ${listed(seen.links)}. So there would be no way back, and nothing was changed. Only the user can do this, in the app.`)
    const known = read().find((one) => one.source === source.id && one.state === seen.state && !one.job)
    const made = known && (await isThere(known.id))
    if (known && made?.install_stage === 'installed' && !made.last_played && (await isAsCopied(seen, source.id, known))) {
      const { there } = await lookAt(app, made)
      const lacks = seen.files.filter((path) => !there.has(path))
      if (!lacks.length) return { seen, copy: known }
      if (known.why) throw noWayBack(known.why)
    }
    await ensureNoOwnFile(source, seen)
    return { seen, copy: null }
  }

  if (readAside(app)) void bringBack()
  for (const copy of read()) if (copy.job) void follow(copy)

  return {
    begin: async (source, name, memory, args) => (await make(source, name, memory, args, await lookAt(app, source), false)).job,
    giveMemory(id, name, job, memory) {
      const made: Copy = { id, source: null, name, job: job.job_id, memory, state: null, at: 0, why: null }
      save(id, made)
      void follow(made)
    },
    isGoingOn: (id) => going.has(id),
    tellWhy(id) {
      const copy = read().find((one) => one.id === id)
      if (copy?.why && !copy.state) save(id, null)
      return copy?.why ?? null
    },
    async awaitCopyOf(source, args) {
      const copy = read().find((one) => one.source === source && going.has(one.id))
      const work = copy && going.get(copy.id)
      if (!work) return null
      await whileAwaited(app, args, work, LONGEST_WAIT_MS)
      return going.has(copy.id) ? copy.name : null
    },
    ensureCopyable: async (source) => (await prepare(source)).seen.shared,
    async saveBefore(source, args, isMade = false) {
      const { seen, copy } = await prepare(source)
      if (copy) {
        const why = await setMemory(copy.id, copy.memory, 'instance')
        if (why) throw noWayBack(`The copy ${quoted(copy.name)} is not complete. ${why}`)
        return { name: copy.name, isDone: true }
      }
      if (isMade) {
        const made = read().find((one) => one.source === source.id && one.state)
        if (made?.why) throw new Refusal('APP_ERROR', `The copy ${quoted(made.name)} did not work, so nothing was changed. ${made.why}`)
        throw new Refusal('NOT_READY', `${quoted(source.name)} was changed while the app copied it, so nothing was updated. Try again.`)
      }
      const names = new Set((await app.call<AppInstance[]>('instances')).map((one) => one.name.trim().toLowerCase()))
      const nameWith = (end: string) => `${cutName(source.name, LONGEST_NAME - end.length)}${end}`
      let name = nameWith(' (before update)')
      for (let i = 2; names.has(name.toLowerCase()); i++) name = nameWith(` (before update ${i})`)
      const { id, work } = await make(source, name, null, args, seen, true)
      if (!id || !work) throw new Refusal('APP_ERROR', 'The app did not say which copy it made, so nothing was changed.')
      if (args.until !== Infinity) return { name, isDone: false }
      await work
      return this.saveBefore(source, args, true)
    },
  }
}
