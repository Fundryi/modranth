import { RequestError } from '../loader/src/public-api.ts'
import { fittingVersions } from '../modules/shared/add.ts'
import { loadVersions, type Version } from '../modules/shared/content.ts'
import { quoted, Refusal, type Args } from './api.ts'
import type { App } from './app.ts'
import { refusalOf } from './commands.ts'
import { list, listInside, PACK, showFiles, type PackFile } from './files.ts'
import { goingOn, wayBack } from './gate.ts'
import { keepGoing, type Going } from './going.ts'
import { ensureInTime, holdWhile } from './guards.ts'
import { fileOf, type AppInstance, type Listed } from './instances.ts'
import { sharedWith, syncedOf } from './sharing.ts'
import { changeValue, mark, markBytes, markOf, noteFor, stateOfValue, valuesOf, writeValues } from './kept.ts'
import type { AppFile } from './logs.ts'
import { MOST_PACK, packPath, readPackMark } from './packs.ts'
import { readWorlds } from './worlds.ts'

interface Found {
  file: string
  path: string
  name: string
  isFolder: boolean
  on: boolean
  size: number
  modified: number
}

export interface PackState {
  on: boolean
  mark: string
}

export interface PackChange {
  world: string
  file: string
  next: PackState | null
  pack?: PackFile
}

export const DATA_PACK = 'datapack:'
const PLACE = /^saves\/([^/]+)\/datapacks\/([^/]+)$/
const OFF = '.disabled'
const META = 'pack.mcmeta'
const ZIP = /\.zip$/i
const BACKUPS = 'backups'
const KEPT = `${BACKUPS}/.modranth-packs`
const LEVEL = 'level.dat'
const MEGABYTE = 1024 * 1024
const DATAPACK = 'datapack'
const ORDER = 'The game takes it for a new pack: it comes last in the order of the packs.'

export const worldOf = (file: string): string | null => PLACE.exec(fileOf(file))?.[1] ?? null
export const isInWorld = (file: string): boolean => worldOf(file) !== null

const hasFolder = async (app: App, id: string, folder: string, name: string) => (await list(app, id, folder)).some((one) => one.name === name && one.type === 'directory')

async function listPacks(app: App, id: string, world: string): Promise<Found[]> {
  const folder = `saves/${world}/datapacks`
  if (!(await hasFolder(app, id, '', 'saves')) || !(await hasFolder(app, id, 'saves', world)) || !(await hasFolder(app, id, `saves/${world}`, 'datapacks'))) return []
  const read = async ({ name, type, size = 0, modified }: AppFile): Promise<Found | null> => {
    const path = `${folder}/${name}`
    if (type === 'file' && ZIP.test(fileOf(name))) return { file: fileOf(path), path, name: fileOf(name), isFolder: false, on: fileOf(name) === name, size: size ?? 0, modified }
    if (type !== 'directory') return null
    const inside = new Set((await list(app, id, path)).map((one) => one.name))
    return inside.has(META) || inside.has(META + OFF) ? { file: path, path, name, isFolder: true, on: inside.has(META), size: 0, modified } : null
  }
  const all = await Promise.all((await list(app, id, folder)).map(read))
  return all.filter((one) => one !== null).sort((a, b) => Number(b.on) - Number(a.on) || a.file.localeCompare(b.file))
}

async function findPack(app: App, id: string, file: string): Promise<Found | null> {
  const world = worldOf(file)
  return world === null ? null : ((await listPacks(app, id, world)).find((one) => one.file === file) ?? null)
}

const readBytes = (app: App, id: string, path: string) => app.call<number[]>('file', { instanceId: id, path })

async function stateIn(app: App, id: string, found: Found): Promise<PackState> {
  if (found.isFolder) {
    const files = (await listInside(app, id, [found.path], true)).map(({ path, size, modified }) => [path.slice(found.path.length), size, modified] as const)
    return { on: found.on, mark: mark(files.map(([path, ...rest]) => [path === `/${META}${OFF}` ? `/${META}` : path, ...rest]).sort()) }
  }
  return { on: found.on, mark: found.size > MOST_PACK ? `${found.size}@${found.modified}` : markBytes(await readBytes(app, id, found.path)) }
}

export async function readDataPack(app: App, id: string, file: string): Promise<PackState | null> {
  const found = await findPack(app, id, file)
  return found && stateIn(app, id, found)
}

export function readSwitchedOff(level: Uint8Array): string[] {
  const view = new DataView(level.buffer, level.byteOffset, level.byteLength)
  const decoder = new TextDecoder()
  let at = 0
  const skip = (length: number) => {
    if (length < 0 || at + length > level.length) throw new RangeError('The file ends too early.')
    at += length
    return null
  }
  const number = () => {
    skip(4)
    return view.getInt32(at - 4)
  }
  const text = () => {
    skip(2)
    const length = view.getUint16(at - 2)
    skip(length)
    return decoder.decode(level.subarray(at - length, at))
  }
  const type = () => {
    skip(1)
    return view.getUint8(at - 1)
  }
  const read = (kind: number): unknown => {
    switch (kind) {
      case 1: return skip(1)
      case 2: return skip(2)
      case 3: case 5: return skip(4)
      case 4: case 6: return skip(8)
      case 7: return skip(number())
      case 8: return text()
      case 9: {
        const inner = type()
        const length = number()
        if (length > level.length) throw new RangeError('The list is too long.')
        return Array.from({ length: Math.max(length, 0) }, () => read(inner))
      }
      case 10: {
        const all: Record<string, unknown> = {}
        for (let inner = type(); inner; inner = type()) {
          const name = text()
          all[name] = read(inner)
        }
        return all
      }
      case 11: return skip(4 * number())
      case 12: return skip(8 * number())
      default: throw new RangeError('This is no level.dat.')
    }
  }
  const kind = type()
  text()
  const root = read(kind) as { Data?: { DataPacks?: { Disabled?: unknown } } }
  const off = root.Data?.DataPacks?.Disabled
  return Array.isArray(off) ? off.filter((one) => typeof one === 'string') : []
}

async function readOffInWorld(app: App, id: string, world: string): Promise<Set<string> | null> {
  try {
    const packed = new Uint8Array(await readBytes(app, id, `saves/${world}/${LEVEL}`))
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Set(readSwitchedOff(new Uint8Array(await new Response(stream).arrayBuffer())))
  } catch {
    return null
  }
}

export async function describePacks(app: App, id: string) {
  const { worlds } = await readWorlds(app, id)
  const all = await Promise.all(worlds.map(async ({ folder: world }) => {
    const packs = await listPacks(app, id, world)
    const off = packs.length ? await readOffInWorld(app, id, world) : null
    return packs.map(({ file, name, on, isFolder }) => ({
      file,
      name: name.replace(ZIP, ''),
      type: DATAPACK,
      world,
      enabled: on && !off?.has(`file/${name}`),
      ...(isFolder && { folder: true }),
      ...(on && off?.has(`file/${name}`) && { offInWorld: true }),
      ...(!off && { onlyFiles: true }),
    }))
  }))
  return all.flat()
}

const NOTHING_KNOWN = { project: null, slug: null, version: null, versionId: null, author: null, update: null, frozen: false, side: null }

export async function withPacks<T extends object>(app: App, instance: AppInstance, items: Listed[], mods: T[]) {
  const packs = await describePacks(app, instance.id).catch(() => [])
  const shown = await Promise.all(items.map(async (item, i) => ({ ...mods[i], ...(syncedOf(item) && { shared_with: await sharedWith(app, instance, item) }) }) as T & { shared_with?: string[] }))
  return [...shown, ...packs.map((pack) => ({ ...NOTHING_KNOWN, ...pack }))]
}

export async function worldSize(app: App, id: string, world: string): Promise<number> {
  const files = await listInside(app, id, [`saves/${world}`])
  return Math.round((files.reduce((sum, { size }) => sum + (size ?? 0), 0) / MEGABYTE) * 10) / 10
}

export interface PlannedPack {
  name: string
  from: string | null
  to: string | null
  file: string
  parts: PackChange[]
  because?: string
  warnings: string[]
}

export interface PackWish {
  do: string
  file: string
  version?: string
}

const pickZip = (version: Version): PackFile | undefined => (version.files as PackFile[] | undefined)?.find(({ filename }) => ZIP.test(filename))

async function findVersion(app: App, id: string, { path }: Found): Promise<Version | null> {
  const { subtle } = app.win.crypto as { subtle?: SubtleCrypto }
  if (!subtle) return null
  const hash = [...new Uint8Array(await subtle.digest('SHA-512', new Uint8Array(await readBytes(app, id, path))))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return app.api().publicApi.get<Version>(`/v2/version_file/${hash}?algorithm=sha512`).catch((e) => {
    if (e instanceof RequestError && e.status === 404) return null
    throw e
  })
}

export async function planPack(app: App, instance: AppInstance, wish: PackWish, listNewest: (project: string) => Promise<string>): Promise<PlannedPack | string> {
  const { id, game_version: minecraft } = instance
  const file = fileOf(wish.file)
  const world = worldOf(file) ?? ''
  const found = await findPack(app, id, file)
  if (!found) return 'This data pack is not in the world.'
  const offInWorld = (await readOffInWorld(app, id, world))?.has(`file/${found.name}`) ?? false
  const now = await stateIn(app, id, found)
  const plan = { name: found.name.replace(ZIP, ''), from: null, to: null, file, warnings: [] as string[] }
  if (wish.do === 'on' || wish.do === 'off') {
    const on = wish.do === 'on'
    const command = `/datapack enable "file/${found.name}"`
    if (found.on === on) return on && offInWorld ? `The world itself has it switched off, and only the game can change that: ${command}` : `It is turned ${wish.do} already.`
    if (on && offInWorld) plan.warnings.push(`The world itself has it switched off too. In the game it needs: ${command}`)
    return { ...plan, ...(on && !offInWorld && { because: ORDER }), parts: [{ world, file, next: { ...now, on } }] }
  }
  if (wish.do === 'remove') {
    return { ...plan, because: 'It is kept in the instance until its removal can no longer be put back.', warnings: ['Blocks, items and places in the world that come from it can be lost.'], parts: [{ world, file, next: null }] }
  }
  if (wish.do !== 'update') return 'A data pack of a world can be added, updated, turned on and off, and removed.'
  if (found.isFolder) return 'It is an unpacked folder, so nobody can say which version it is. Add the project from Modrinth and remove this one.'
  if (found.size > MOST_PACK) return 'It is too large to be updated by an AI.'
  const version = await findVersion(app, id, found)
  if (!version) return 'This file is not from Modrinth, so there is no newer version to get.'
  const next = wish.version ? (await loadVersions(app.api(), [wish.version])).get(wish.version) : (await fittingVersions(app.api(), [{ project: version.project_id, type: DATAPACK }], { gameVersion: minecraft, loader: instance.loader })).get(version.project_id)
  if (wish.version && next?.project_id !== version.project_id) return `It has no version with the id "${wish.version}".`
  if (!next) return `It has no version for Minecraft ${minecraft}. ${await listNewest(version.project_id)}`
  if (next.id === version.id || (!wish.version && next.date_published <= version.date_published)) return wish.version ? 'It has this version already.' : `There is no newer version for Minecraft ${minecraft}.`
  const pack = pickZip(next)
  const path = pack && packPath(world, pack)
  if (!path) return 'Its file cannot be put into a world by an AI.'
  if (path !== file && (await findPack(app, id, path))) return `It is there already, as ${path}.`
  if (!next.game_versions.includes(minecraft)) plan.warnings.push(`Version ${next.version_number} is made for Minecraft ${next.game_versions.slice(-5).join(', ')}, not for ${minecraft}. The game may refuse to open the world with it.`)
  if (path !== file && offInWorld) plan.warnings.push('The world itself has the old one switched off, and the new one will be on.')
  const on = { on: found.on, mark: '' }
  return { ...plan, from: version.version_number, to: next.version_number, ...(path !== file && { because: ORDER }), parts: [{ world, file: path, next: on, pack }, ...(path === file ? [] : [{ world, file, next: null }])] }
}

const holdOf = (file: string, { mark: seen }: Pick<PackState, 'mark'>) => `${KEPT}/${mark([file, seen])}`

async function ensureFolder(app: App, id: string, path: string, args: Args): Promise<void> {
  const parts = path.split('/')
  for (const [i, name] of parts.entries()) {
    if (!(await hasFolder(app, id, parts.slice(0, i).join('/'), name))) await app.change('makeFolder', { instanceId: id, path: parts.slice(0, i + 1).join('/') }, args)
  }
}

async function findHeld(app: App, id: string, file: string, state: PackState): Promise<AppFile | null> {
  const hold = holdOf(file, state)
  if (!(await hasFolder(app, id, '', BACKUPS)) || !(await hasFolder(app, id, BACKUPS, KEPT.slice(BACKUPS.length + 1))) || !(await hasFolder(app, id, KEPT, hold.slice(KEPT.length + 1)))) return null
  return (await list(app, id, hold))[0] ?? null
}

export async function changeDataPack(app: App, instance: AppInstance, file: string, next: PackState | null, args: Args, bytes?: Uint8Array): Promise<void> {
  const { id } = instance
  await takeOver(app, instance, file)
  const look = () => readDataPack(app, id, file)
  const now = await look()

  const step = async (to: PackState | null, command: 'moveFile' | 'removeFile' | 'writeFile', sent: Record<string, unknown>, request: Args) =>
    changeValue(app, instance, DATA_PACK + file, await look(), to, (note) => app.change(command, { instanceId: id, ...sent }, request, () => noteFor(args, note)), look)

  const takeOut = async (state: PackState, request: Args) => {
    const found = await findPack(app, id, file)
    if (!found) return
    const hold = holdOf(file, state)
    await ensureFolder(app, id, hold, request)
    if (await findHeld(app, id, file, state)) await step(null, 'removeFile', { path: found.path, recursive: found.isFolder }, request)
    else await step(null, 'moveFile', { source: found.path, destination: `${hold}/${found.path.split('/').at(-1)}` }, request)
  }

  const bringBack = async (state: PackState, request: Args) => {
    const held = await findHeld(app, id, file, state)
    if (!held) throw new Refusal('REFUSED', `The old file of ${quoted(file)} is not there any more. It is in the backup of the world, in the folder ${BACKUPS}.`)
    const source = `${holdOf(file, state)}/${held.name}`
    const isFolder = held.type === 'directory'
    const on = isFolder ? (await list(app, id, source)).some(({ name }) => name === META) : state.on
    await ensureFolder(app, id, file.split('/').slice(0, -1).join('/'), request)
    await step({ ...state, on }, 'moveFile', { source, destination: isFolder || on ? file : file + OFF }, request)
  }

  const turn = async (state: PackState, request: Args) => {
    const found = await findPack(app, id, file)
    if (!found || found.on === state.on) return
    const place = found.isFolder ? `${found.path}/${META}` : file
    await step(state, 'moveFile', { source: state.on ? place + OFF : place, destination: state.on ? place : place + OFF }, request)
  }

  const isOther = !!now && now.mark !== next?.mark
  try {
    if (isOther) await takeOut(now, args)
    if (!next) return
    if (bytes) await step(next, 'writeFile', { path: next.on ? file : file + OFF, bytes: Array.from(bytes), createOnly: true }, args)
    else if (isOther || !now) await bringBack(next, args)
    await turn(next, args)
  } catch (e) {
    if (!isOther || !next || (await look().catch(() => now)) !== null) throw e
    try {
      const back = wayBack(args)
      await bringBack(now, back)
      await turn(now, back)
    } catch {
      const { code, message } = refusalOf(e)
      throw new Refusal(code === 'LOST' ? 'NOT_READY' : code, `${message} The world is without the data pack ${quoted(file)} now. Its file is kept: with the game closed, manage_mods put_back=true last=true brings it back. Tell the user.`)
    }
    throw e
  } finally {
    showFiles(app, id)
  }
}

async function takeOver(app: App, instance: AppInstance, file: string): Promise<void> {
  const { [PACK + file]: old, ...others } = valuesOf(app, instance.id)
  if (!old || stateOfValue(PACK + file, old, await readPackMark(app, instance.id, file)) !== 'ours') return
  const key = DATA_PACK + file
  writeValues(app, instance, { ...others, [key]: { was: null, now: markOf(key, await readDataPack(app, instance.id, file)) } })
}

export async function tidyPacks(app: App, instance: AppInstance, wanted: Array<[key: string, was: unknown]>, args: Args): Promise<void> {
  const { id } = instance
  if (!(await hasFolder(app, id, '', BACKUPS)) || !(await hasFolder(app, id, BACKUPS, KEPT.slice(BACKUPS.length + 1)))) return
  const holds = new Set(wanted.flatMap(([key, was]) => (key.startsWith(DATA_PACK) && was ? [holdOf(key.slice(DATA_PACK.length), was as PackState)] : [])))
  const there = (await list(app, id, KEPT)).map(({ name }) => `${KEPT}/${name}`)
  const left = there.filter((one) => holds.has(one))
  for (const path of left.length ? there.filter((one) => !holds.has(one)) : [KEPT]) await app.change('removeFile', { instanceId: id, path, recursive: true }, args)
}

const saving = new WeakMap<Window, Going<true>>()

async function signOf(app: App, id: string, world: string): Promise<string> {
  const files = async (path: string) => (await list(app, id, path)).flatMap(({ name, size, modified, type }) => (name === 'session.lock' || type === 'directory' ? [] : [[name, size, modified]])).sort()
  return JSON.stringify([await files(`saves/${world}`), (await listPacks(app, id, world)).map(({ path, size, modified, on }) => [path, size, modified, on])])
}

const listBackups = async (app: App, id: string) => ((await hasFolder(app, id, '', BACKUPS)) ? (await list(app, id, BACKUPS)).filter(({ type }) => type === 'file') : [])

export async function saveWorlds(app: App, instance: AppInstance, worlds: string[], args: Args): Promise<() => Promise<void>> {
  const { id } = instance
  const all = [...new Set(worlds)].sort()
  if (!all.length) return async () => {}
  const key = JSON.stringify([id, all])
  const sign = async () => JSON.stringify(await Promise.all(all.map((world) => signOf(app, id, world))))
  const goes = args.until === Infinity ? args : goingOn(args)
  const going = saving.get(app.win) ?? keepGoing<true>(app)
  saving.set(app.win, going)
  const state = await sign()
  const known = going.find(key)
  if (known?.end && (known.about !== state || 'why' in known.end)) going.take(key)
  if (!going.find(key)) {
    ensureInTime(args)
    going.begin(key, state, async () => {
      for (const world of all) {
        const before = (await listBackups(app, id)).map(({ name }) => name)
        const work = app.change<number>('backupWorld', { instance: id, world }, goes, () => holdWhile(id, work))
        const size = await work.catch((e) => {
          const { code, message } = refusalOf(e)
          throw code === 'APP_ERROR' ? new Refusal(code, `The world "${world}" could not be backed up, so it was not changed. ${message}`) : e
        })
        const isThere = (await listBackups(app, id)).some((one) => !before.includes(one.name) && one.size === size)
        if (!isThere) throw new Refusal('APP_ERROR', `The backup of the world "${world}" is not in the folder ${BACKUPS}, so the world was not changed.`)
      }
      showFiles(app, id)
      return true
    })
  }
  await going.join(key, args, `The app is still making the backup of ${all.map(quoted).join(', ')}. Nothing was changed yet. Call again, it goes on.`)
  return async () => {
    if ((await sign()) !== state) throw new Refusal('NOT_READY', 'The world was changed after its backup was made, so nothing was done. Call again for a new backup.')
  }
}
