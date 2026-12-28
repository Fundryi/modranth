import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { keep, MODULE, readStored, sleep, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { decodeFile, FILE, foldName, KEPT_FOLDER, list, listInside, MOST_KEPT, NOT_PLAIN, OUR_FOLDERS, settleFiles, showFiles } from './files.ts'
import { fullPath } from './folders.ts'
import { goingOn, wayBack } from './gate.ts'
import { keepGoing } from './going.ts'
import { ensureFree, ensureInTime } from './guards.ts'
import { readInstance, type AppInstance } from './instances.ts'
import { changeValue, markBytes, noteFor, OPTIONS_NOTE, stateOfValue, valuesOf, writeValues, type Value, type Values } from './kept.ts'
import type { AppFile } from './logs.ts'
import { OPTIONS } from './options.ts'
import { realFile } from './private.ts'
import { strings } from './ui/strings.ts'

interface Unpacked {
  path: string
  size: number
  modified: number
  mark?: string
}

interface Plan {
  folders: string[]
  whole: string[]
  files: Unpacked[]
  old: string[]
  before: Record<string, Value>
}

interface Move {
  place: string
  source: string
}

interface Ticket {
  id: string
  folder: string
  zip: string
  about: string
}

interface Placing {
  id: string
  folder: string
}

export const UNZIP = 'unzip:'
export const FOLDER = 'folder:'
const THERE = 'there'
const PLACING = 'kept.placing'
const UNPACKING = `${OUR_FOLDERS}unpack-`
const LIST = 'list.json'
const SAVES = 'saves'
const MODS = 'mods'
const PLACED_WITHIN_MS = 10 * 60 * 1000
const TIDY_AGAIN_MS = 5000
const AT_ONCE = 8
const MOST_NAMED = 10
const TEXT = /\.(?:toml|json[5c]?|hjson|properties|cfg|conf|ini|txt|ya?ml|xml|snbt|mcmeta|mcfunction|config|fm|lang|csv|md|js|ts|zs|groovy)(?:\.(?:bak|old|off|disabled))?$/i
const MODS_ELSEWHERE = 'Mods are not unpacked, because the app keeps its own list of them. Add them with manage_mods, a file from this computer with path.'

const join = (...parts: string[]) => parts.filter(Boolean).join('/')
const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))
const lastOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const isInside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`)
const named = (all: string[]) => all.slice(0, MOST_NAMED).join(', ') + (all.length > MOST_NAMED ? ` and ${all.length - MOST_NAMED} more` : '')
const textsIn = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [])
const countIn = (value: unknown): number => (typeof value === 'number' && value > 0 ? Math.floor(value) : 0)
const keptIn = (key: string) => `${KEPT_FOLDER}/${key.slice(UNZIP.length).split(':')[0]}`

async function find(app: App, id: string, path: string): Promise<AppFile | null> {
  let found: AppFile | null = null
  const parts = path.split('/')
  for (const [i, name] of parts.entries()) {
    if (found && found.type !== 'directory') return null
    found = (await list(app, id, parts.slice(0, i).join('/'))).find((one) => one.name === name) ?? null
    if (!found) return null
  }
  return found
}

const textOfBytes = (bytes: number[]) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(bytes))
const markText = (text: string) => markBytes(new TextEncoder().encode(text))

function keyOf(app: App, values: Values, path: string): string {
  const key = path === OPTIONS ? OPTIONS_NOTE : FILE + path
  if (values[key] || app.api().facts.os === 'linux') return key
  return Object.keys(values).find((one) => one.startsWith(FILE) && foldName(one) === foldName(key)) ?? key
}

async function readNow(app: App, id: string, path: string): Promise<string | null> {
  const found = await find(app, id, path)
  return found?.type === 'file' && (found.size ?? 0) <= MOST_KEPT ? decodeFile(app, id, path) : null
}

const isFolder = async (app: App, id: string, path: string) => !path || (await find(app, id, path))?.type === 'directory'

async function readTarget(app: App, id: string, given: unknown): Promise<string> {
  const asked = (typeof given === 'string' ? given : '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  const path = realFile(app, id, asked)
  if (path && NOT_PLAIN.test(path)) throw new Refusal('BAD_REQUEST', `"${asked}" is not a folder in the instance.`)
  const [top = ''] = path.split('/')
  if (foldName(top) === MODS) throw new Refusal('REFUSED', MODS_ELSEWHERE)
  if (top.startsWith(OUR_FOLDERS)) throw new Refusal('REFUSED', `"${asked}" is a folder in which Modranth keeps things.`)
  return path
}

async function makeFolders(app: App, id: string, path: string, args: Args, note?: () => void): Promise<string[]> {
  const made: string[] = []
  const parts = path.split('/').filter(Boolean)
  for (const [i] of parts.entries()) {
    const folder = parts.slice(0, i + 1).join('/')
    const found = await find(app, id, folder)
    if (found?.type === 'directory') continue
    if (found) throw new Refusal('REFUSED', `"${folder}" is there already and is not a folder.`)
    await app.change('makeFolder', { instanceId: id, path: folder }, args, made.length ? undefined : note)
    made.push(folder)
  }
  return made
}

const remove = (app: App, id: string, path: string, recursive: boolean, args: Args) => app.change('removeFile', { instanceId: id, path, recursive }, args)

async function removeEmpty(app: App, id: string, folder: string, args: Args): Promise<boolean> {
  if (!(await isFolder(app, id, folder))) return true
  if ((await list(app, id, folder)).length) return false
  await remove(app, id, folder, false, args)
  return true
}

function showAll(app: App, id: string): void {
  for (const key of [['worlds', id], ['worlds', 'recent'], ['instances', 'content', id]]) app.api().refreshQuery(key)
  showFiles(app, id)
}

async function takeBack(app: App, instance: AppInstance, key: string, args: Args): Promise<string[]> {
  const { id } = instance
  const kept = keptIn(key)
  const plan = JSON.parse(new TextDecoder().decode(new Uint8Array(await app.call<number[]>('file', { instanceId: id, path: `${kept}/${LIST}` })))) as Plan
  const ours = new Map(plan.files.map((file) => [file.path, file]))
  const values = valuesOf(app, id)
  const gone = new Set<string>()
  const stays: string[] = []
  const comesFromHere = (file: Unpacked | undefined, { was }: Value): boolean => (file ? typeof was === 'string' && markText(was) === file.mark : was === null)
  const isOurs = async (path: string, seen: Pick<AppFile, 'size' | 'modified'>): Promise<boolean> => {
    const file = ours.get(path)
    const key = keyOf(app, values, path)
    const value = values[key]
    if (!value && !file) return false
    if (file && seen.size === file.size && seen.modified === file.modified) return true
    if ((seen.size ?? 0) > MOST_KEPT) return false
    const bytes = await app.call<number[]>('file', { instanceId: id, path })
    if (value && comesFromHere(file, value) && stateOfValue(key, value, textOfBytes(bytes)) !== 'users') return !!gone.add(key)
    return !!file?.mark && markBytes(bytes) === file.mark
  }
  for (const file of plan.files) {
    const key = keyOf(app, values, file.path)
    const value = values[key]
    if (value && comesFromHere(file, value) && !(await find(app, id, file.path)) && stateOfValue(key, value, null) !== 'users') gone.add(key)
  }
  for (const path of plan.whole) {
    const found = await find(app, id, path)
    if (!found) continue
    if (found.type !== 'directory') {
      const isUntouched = plan.old.includes(path) && !(await find(app, id, `${kept}/${plan.old.indexOf(path)}`))
      if (isUntouched) continue
      if (await isOurs(path, found)) await remove(app, id, path, false, args)
      else stays.push(path)
      continue
    }
    const inside = await listInside(app, id, [path], true)
    const strange: string[] = []
    const own: string[] = []
    for (const file of inside) (await isOurs(file.path, file) ? own : strange).push(file.path)
    if (!strange.length) {
      await remove(app, id, path, true, args)
      continue
    }
    stays.push(...strange)
    for (const file of own) await remove(app, id, file, false, args)
    const folders = new Set(own.flatMap((file) => {
      const all: string[] = []
      for (let folder = parentOf(file); isInside(folder, path); folder = parentOf(folder)) all.push(folder)
      return all
    }))
    for (const folder of [...folders].sort((a, b) => b.length - a.length)) await removeEmpty(app, id, folder, args)
  }
  for (const [i, path] of plan.old.entries()) {
    if ((await find(app, id, `${kept}/${i}`)) && !(await find(app, id, path))) await app.change('moveFile', { instanceId: id, source: `${kept}/${i}`, destination: path }, args)
  }
  for (const folder of [...plan.folders].reverse()) await removeEmpty(app, id, folder, args)
  const left = Object.fromEntries(Object.entries(valuesOf(app, id)).filter(([one]) => !gone.has(one)))
  for (const [path, value] of Object.entries(plan.before)) {
    const one = keyOf(app, left, path)
    if (!left[one] && stateOfValue(one, value, await readNow(app, id, path)) === 'ours') left[one] = value
  }
  writeValues(app, instance, left)
  await remove(app, id, kept, true, args)
  await removeEmpty(app, id, KEPT_FOLDER, args)
  return stays
}

export const readUnpacked = async (app: App, id: string, key: string): Promise<string | null> => ((await find(app, id, `${keptIn(key)}/${LIST}`)) ? THERE : null)

export async function undoUnpacked(app: App, instance: AppInstance, key: string, args: Args): Promise<void> {
  let stays: string[] = []
  await changeValue<string | null>(app, instance, key, THERE, null, async (note) => {
    noteFor(args, note)
    stays = await takeBack(app, instance, key, args)
  }, () => readUnpacked(app, instance.id, key))
  showAll(app, instance.id)
  if (stays.length) throw new Refusal('REFUSED', `It is put back, except for what was changed since or came later, and stays as it is: ${named(stays)}.`)
}

const folderIn = (key: string): { path: string; before: number } => {
  const [, before = '0', ...path] = key.split(':')
  return { path: path.join(':'), before: Number(before) }
}

export const readFolder = async (app: App, id: string, key: string): Promise<string | null> => ((await isFolder(app, id, folderIn(key).path)) ? THERE : null)

export async function undoFolder(app: App, instance: AppInstance, key: string, args: Args): Promise<void> {
  const { path, before } = folderIn(key)
  if ((await list(app, instance.id, path)).length) throw new Refusal('REFUSED', 'Something is in this folder now, so it stays.')
  await changeValue<string | null>(app, instance, key, THERE, null, async (note) => {
    noteFor(args, note)
    const parts = path.split('/')
    for (let i = parts.length; i > before; i--) if (!(await removeEmpty(app, instance.id, parts.slice(0, i).join('/'), args))) break
  }, () => readFolder(app, instance.id, key))
  showFiles(app, instance.id)
}

export const nameOfUnpacked = (key: string): string => (key.startsWith(UNZIP) ? `Unpacked ${key.slice(UNZIP.length).split(':').slice(1).join(':')}` : `Folder ${folderIn(key).path}`)

function keepPlacing(app: App) {
  const inUse = new Set<string>()
  const read = (): Placing[] => {
    const all = readStored<Placing[]>(app.store, MODULE, PLACING)
    return Array.isArray(all) ? all : []
  }
  const save = (all: Placing[]) => keep(app.store, MODULE, PLACING, all.length ? all : null)
  const forget = ({ folder }: Placing) => save(read().filter((one) => one.folder !== folder))
  const tidy = async (one: Placing) => {
    if (one.folder.startsWith(UNPACKING)) {
      const top = await list(app, one.id, '').catch(async (e) => {
        if (await readInstance(app, { id: one.id }).then(() => true, (why) => refusalOf(why).code !== 'NOT_FOUND')) throw e
        return []
      })
      if (top.some(({ name }) => name === one.folder)) await remove(app, one.id, one.folder, true, { until: Infinity })
    }
    forget(one)
  }
  const isReady = () => {
    try {
      return !!app.api()
    } catch {
      return false
    }
  }
  let isTidying = false
  const tidyAll = async () => {
    if (isTidying) return
    isTidying = true
    const left = () => read().filter(({ folder }) => !inUse.has(folder))
    while (left().length) {
      if (isReady()) for (const one of left()) await app.alone(one.id, () => tidy(one)).catch(() => {})
      if (left().length) await sleep(app.win, TIDY_AGAIN_MS)
    }
    isTidying = false
  }
  void tidyAll()
  return {
    begin(id: string): Placing {
      const one = { id, folder: `${UNPACKING}${Date.now().toString(36)}` }
      inUse.add(one.folder)
      if (!save([...read(), one])) throw new Refusal('APP_ERROR', 'It cannot be saved that something is being unpacked, so nothing was done.')
      return one
    },
    end(folder: string): void {
      inUse.delete(folder)
      void tidyAll()
    },
  }
}

export function unpackHands(app: App): Record<string, Hand> {
  const placing = keepPlacing(app)
  const tickets = new Map<string, Ticket>()
  const going = keepGoing<{ applied: true }>(app)

  const planMoves = async (id: string, from: string, to: string): Promise<{ moves: Move[]; old: string[] }> => {
    const { os } = app.api().facts
    const isSame = (a: string, b: string) => (os === 'linux' ? a === b : foldName(a) === foldName(b))
    const moves: Move[] = []
    const old: string[] = []
    const walk = async (inside: string, target: string, isThere: boolean): Promise<void> => {
      const there = isThere ? await list(app, id, target) : []
      for (const { name, type } of await list(app, id, join(from, inside))) {
        const same = there.find((one) => isSame(one.name, name))
        const place = join(target, same?.name ?? name)
        const [top = '', world, ...rest] = place.split('/')
        if (foldName(top) === MODS) throw new Refusal('REFUSED', `The zip brings a folder ${MODS}. ${MODS_ELSEWHERE} Nothing was unpacked.`)
        if (foldName(top) === SAVES && world && !rest.length && same) throw new Refusal('EXISTS', `There is a world in the folder "${world}" already, and a zip never goes over a world. Nothing was unpacked.`)
        const move = { place, source: join(from, inside, name) }
        if (!same) moves.push(move)
        else if (type === 'directory' && same.type === 'directory') await walk(join(inside, name), place, true)
        else if (type === 'file' && same.type === 'file') {
          old.push(place)
          moves.push(move)
        } else throw new Refusal('REFUSED', `"${place}" is there already and is something else than in the zip. Nothing was unpacked.`)
      }
    }
    await walk('', to, await isFolder(app, id, to))
    return { moves, old }
  }

  const readFiles = async (id: string, from: string, moves: Move[]): Promise<Unpacked[]> => {
    const inside = await listInside(app, id, [from], true)
    if (inside.some(({ type }) => type !== 'file')) throw new Refusal('REFUSED', 'The zip brings links to other places. Nothing was unpacked.')
    const bySource = new Map(moves.map((move) => [move.source, move]))
    const files = inside.map(({ path, size, modified }): Unpacked & { source: string } => {
      for (let part = path; part; part = parentOf(part)) {
        const move = bySource.get(part)
        if (move) return { path: move.place + path.slice(part.length), size: size ?? 0, modified, source: path }
      }
      throw new Refusal('APP_ERROR', `It is not known where "${lastOf(path)}" belongs. Nothing was unpacked.`)
    })
    const marked = files.filter(({ path, size }) => TEXT.test(path) && size <= MOST_KEPT)
    for (let i = 0; i < marked.length; i += AT_ONCE) {
      await Promise.all(marked.slice(i, i + AT_ONCE).map(async (file) => {
        file.mark = markBytes(await app.call<number[]>('file', { instanceId: id, path: file.source }))
      }))
    }
    return files.map(({ source: _, ...file }) => file)
  }

  const dropLost = async (id: string) => {
    if (!(await isFolder(app, id, KEPT_FOLDER))) return
    const known = new Set(Object.keys(valuesOf(app, id)).filter((key) => key.startsWith(UNZIP)).map(keptIn))
    for (const { name } of await list(app, id, KEPT_FOLDER)) if (!known.has(`${KEPT_FOLDER}/${name}`)) await remove(app, id, `${KEPT_FOLDER}/${name}`, true, { until: Infinity })
  }

  const unpack = async ({ id, folder, zip }: Ticket, name: string, to: string, request: Args): Promise<{ applied: true }> => {
    const args = goingOn(request)
    try {
      const instance = await readInstance(app, { id })
      await ensureFree(app, instance)
      const placed = `${folder}/${zip}`
      if (!(await find(app, id, placed))) throw new Refusal('NOT_FOUND', 'The zip is not in its place, so nothing was unpacked. Call again.')
      await app.change('unpackFile', { instanceId: id, filePath: placed, overrideConflicts: false, dryRun: false }, args)
      await remove(app, id, placed, false, args)
      const { moves, old } = await planMoves(id, folder, to)
      const files = await readFiles(id, folder, moves)
      const parts = to.split('/').filter(Boolean)
      const folders: string[] = []
      for (const [i] of parts.entries()) {
        const path = parts.slice(0, i + 1).join('/')
        if (!(await isFolder(app, id, path))) folders.push(path)
      }
      await dropLost(id)
      const key = `${UNZIP}${Date.now().toString(36)}:${name}`
      const kept = keptIn(key)
      await settleFiles(app, instance)
      const values = valuesOf(app, id)
      const before: Plan['before'] = {}
      const passed = new Set<string>()
      for (const { path } of files) {
        const one = keyOf(app, values, path)
        const value = values[one]
        if (!value || stateOfValue(one, value, await readNow(app, id, path)) !== 'ours') continue
        before[path] = value
        passed.add(one)
      }
      const plan: Plan = { before, folders, whole: moves.map(({ place }) => place), files, old }
      try {
        await makeFolders(app, id, kept, args)
        await changeValue<string | null>(app, instance, key, null, THERE, (note) => app.change('writeFile', { instanceId: id, path: `${kept}/${LIST}`, bytes: Array.from(new TextEncoder().encode(JSON.stringify(plan))), createOnly: true }, args, note), () => readUnpacked(app, id, key))
      } catch (e) {
        await dropLost(id).then(() => removeEmpty(app, id, KEPT_FOLDER, wayBack(args))).catch(() => {})
        throw e
      }
      if (passed.size) writeValues(app, instance, Object.fromEntries(Object.entries(valuesOf(app, id)).filter(([one]) => !passed.has(one))))
      try {
        await makeFolders(app, id, to, args)
        for (const [i, path] of old.entries()) await app.change('moveFile', { instanceId: id, source: path, destination: `${kept}/${i}` }, args)
        for (const { place, source } of moves) await app.change('moveFile', { instanceId: id, source, destination: place }, args)
      } catch (e) {
        const { code, message } = refusalOf(e)
        const isBack = await undoUnpacked(app, instance, key, wayBack(args)).then(() => true, () => false)
        throw new Refusal(code, isBack ? `The app could not unpack it: ${message} Everything is as it was before.` : `The app could not unpack all of it: ${message} "Put back" takes away what is there and brings the old files back.`)
      }
      return { applied: true }
    } finally {
      placing.end(folder)
      showAll(app, id)
    }
  }

  return {
    async unzip(args) {
      const id = textOf(args, 'id')
      const zip = textOf(args, 'zip')
      const to = await readTarget(app, id, args.to)
      const [files, megabytes, overwritten] = [countIn(args.files), countIn(args.megabytes), countIn(args.overwritten)]
      const [top, overwrites, programs] = [textsIn(args.top), textsIn(args.overwrites), textsIn(args.programs)]
      const about = JSON.stringify([id, zip, to, files, megabytes, top])
      const where = to || 'the folder of the instance'
      const stillGoing = `The app still unpacks ${quoted(zip)}. Call again, it goes on.`

      app.consent.ensureMay(['unpack'], args)
      const { placed } = args
      const ticket = typeof placed === 'string' ? tickets.get(placed) : undefined
      if (typeof placed === 'string') {
        if (ticket?.about !== about) throw new Refusal('NOT_READY', 'It is not known any more what this zip is for, so nothing was unpacked. Call again.')
        ensureInTime(args)
        tickets.delete(placed)
        going.begin(about, about, () => app.alone(id, () => unpack(ticket, zip, to, args)))
        return going.join(about, args, stillGoing)
      }
      if (args.apply === true && going.find(about)) return going.join(about, args, stillGoing)

      const look = async () => {
        const instance = await readInstance(app, args)
        if (args.apply === true) await ensureFree(app, instance)
        const [first = '', world] = to.split('/')
        if (!to && top.some((name) => foldName(name) === MODS)) throw new Refusal('REFUSED', `The zip brings a folder ${MODS}. ${MODS_ELSEWHERE}`)
        if (foldName(first) === SAVES) {
          const worlds = (await isFolder(app, id, first)) ? (await list(app, id, first)).map(({ name }) => name) : []
          const taken = [...(world ? [world] : top)].find((name) => worlds.some((one) => foldName(one) === foldName(name)))
          if (taken) throw new Refusal('EXISTS', `There is a world in the folder "${taken}" already, and a zip never goes over a world.${world ? ' Name a new folder in saves.' : ''}`)
        }
        const there = to ? await find(app, id, to) : null
        if (there && there.type !== 'directory') throw new Refusal('REFUSED', `"${to}" is there already and is not a folder.`)
        return instance
      }
      const instance = await look()
      const notes = [
        ...(overwritten ? [`${overwritten} of the files are there already and are replaced. "Put back" brings the old ones back.`] : []),
        ...(programs.length ? [`Programs and scripts are inside: ${named(programs)}.`] : []),
      ]
      if (args.apply !== true) return { applied: false, ...(notes.length && { notes }) }
      await app.consent.allowOnce({
        action: 'unpack',
        target: about,
        name: instance.name,
        lines: [
          strings.unpackInto({ zip, folder: where }),
          strings.unpackFiles({ files, megabytes }),
          ...(overwritten ? [strings.unpackReplaces({ count: overwritten, names: named(overwrites) })] : []),
          ...(programs.length ? [strings.unpackPrograms({ names: named(programs) })] : []),
        ],
      }, args)
      return app.alone(id, async () => {
        ensureInTime(args)
        await look()
        const { folder } = placing.begin(id)
        try {
          await app.change('makeFolder', { instanceId: id, path: folder }, args)
          const name = `${folder.slice(1)}.zip`
          const toPlace = await fullPath(app, id, `${folder}/${name}`)
          tickets.set(toPlace, { id, folder, zip: name, about })
          app.win.setTimeout(() => {
            if (tickets.delete(toPlace)) placing.end(folder)
          }, PLACED_WITHIN_MS)
          return { applied: false, toPlace, keeps: true }
        } catch (e) {
          placing.end(folder)
          throw e
        }
      })
    },
    async makeFolder(args) {
      const id = textOf(args, 'id')
      const asked = textOf(args, 'folder')
      const path = await readTarget(app, id, asked)
      if (!path) throw new Refusal('BAD_REQUEST', 'Name the new folder.')
      const instance = await readInstance(app, args)
      app.consent.ensureMay(['unpack'], args)
      if (await isFolder(app, id, path)) return { made: false }
      await app.consent.allowOnce({ action: 'unpack', target: JSON.stringify([id, path]), name: instance.name, lines: [strings.newFolder({ folder: path })] }, args)
      return app.alone(id, async () => {
        ensureInTime(args)
        if (await isFolder(app, id, path)) return { made: false }
        const parts = path.split('/')
        let before = 0
        while (await isFolder(app, id, parts.slice(0, before + 1).join('/'))) before++
        const key = `${FOLDER}${before}:${path}`
        await changeValue<string | null>(app, instance, key, null, THERE, (note) => makeFolders(app, id, path, args, note), () => readFolder(app, id, key))
        showFiles(app, id)
        return { made: true }
      })
    },
  }
}
