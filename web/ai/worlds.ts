import { compareVersions } from '../loader/src/facts.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { isoOf, keep, MODULE, readStored, sleep, textOf, type App } from './app.ts'
import { refusalOf, type ChangingCommand } from './commands.ts'
import { list, listInside, showFiles } from './files.ts'
import { goingOn } from './gate.ts'
import { keepGoing } from './going.ts'
import { ensureClosed, ensureIdle, ensureInTime, ensureNotInUse, holdWhile } from './guards.ts'
import { whileAwaited } from './jobs.ts'
import { readInstance, runningIds, type AppInstance } from './instances.ts'
import { changeValue } from './kept.ts'
import type { AppFile } from './logs.ts'
import { hideText } from './private.ts'
import { withoutServer } from './servers.ts'

interface AppWorld {
  type: 'singleplayer' | 'server'
  name: string
  last_played?: string | null
  path?: string
  address?: string
}

export interface Play {
  command: ChangingCommand
  args: Record<string, unknown>
}

interface Seen {
  name: string
  lastPlayed: string | null
  bytes: number
  state: string
  lacks: string[]
}

interface Made {
  size: number
  file: string | null
}

interface Backup extends Pick<Seen, 'state' | 'lacks'> {
  work: Promise<Made>
  isOver: boolean
  isReadable: boolean
}

interface Unpacking {
  id: string
  folder: string
  file: string
}

interface Restored {
  applied: true
  world: string
  name: string
}

const BACKUP_WAIT_MS = 100 * 1000
const BACKUP_KNOWN_MS = 2 * 60 * 1000
const WORLD_SINCE = '1.20'
export const WORLD = 'world:'
const SAVES = 'saves'
const BACKUPS = 'backups'
const LEVEL = 'level.dat'
const LEVEL_BEFORE = 'level.dat_old'
const LOCK = 'session.lock'
const UNPACKING = 'kept.unpacking'
const OWN_FOLDER = `${BACKUPS}/.modranth-`
const BACKUP_NAME = /^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d_(.+)\.zip$/i
const ZIP = /\.zip$/i
const MEGABYTE = 1024 * 1024
const MOVES = 6
const MOVE_AGAIN_MS = 1000
const TIDY_AGAIN_MS = 5000

export function nameServers<T extends { name: string; address?: string }>(all: T[]): string[] {
  const names = all.map(({ name, address = '' }) => hideText(withoutServer(name, address)))
  return names.map((name, i) => {
    const before = names.slice(0, i).filter((other) => other === name).length
    return before ? `${name} (${before + 1})` : name
  })
}

export async function readWorlds(app: App, id: string) {
  const all = await app.call<AppWorld[]>('worlds', { instanceId: id })
  const servers = all.flatMap(({ type, name, address }) => (type === 'server' && address ? [{ name, address }] : []))
  const names = nameServers(servers)
  return {
    worlds: all.flatMap(({ type, name, path, last_played }) => (type === 'singleplayer' && path ? [{ name, folder: path, lastPlayed: last_played ?? null }] : [])),
    servers: servers.map(({ address }, i) => ({ name: names[i] ?? '', address })),
  }
}

export async function readPlay(app: App, instance: AppInstance, { world, server }: Args): Promise<Play> {
  const { id, game_version: minecraft } = instance
  ensureNotInUse(instance)
  if (world && server) throw new Refusal('BAD_REQUEST', 'Name a world or a server, not both.')
  if (!world && !server) return { command: 'run', args: { instanceId: id } }
  const { worlds, servers } = await readWorlds(app, id)
  if (world) {
    if (!worlds.some(({ folder }) => folder === world)) throw new Refusal('NOT_FOUND', `There is no world in the folder "${String(world)}".`)
    if (compareVersions(minecraft, WORLD_SINCE) < 0) throw new Refusal('REFUSED', `Minecraft ${minecraft} cannot be started into a world, only ${WORLD_SINCE} and newer. Start it without "world".`)
    return { command: 'runWorld', args: { instanceId: id, world } }
  }
  const found = servers.filter(({ name }) => name === server)
  if (found.length > 1) throw new Refusal('BAD_REQUEST', `There are ${found.length} servers with the name "${String(server)}".`)
  if (!found[0]) throw new Refusal('NOT_FOUND', `There is no server with the name "${String(server)}".`)
  return { command: 'runServer', args: { instanceId: id, address: found[0].address } }
}

const showWorlds = (app: App, id: string) => {
  for (const key of [['worlds', id], ['worlds', 'recent']]) app.api().refreshQuery(key)
  showFiles(app, id)
}

const megabytes = (bytes: number) => Math.round((bytes / MEGABYTE) * 10) / 10

const readBackups = async (app: App, id: string): Promise<AppFile[]> =>
  (await list(app, id, '')).some(({ name, type }) => name === BACKUPS && type === 'directory') ? (await list(app, id, BACKUPS)).filter(({ name, type }) => type === 'file' && ZIP.test(name)) : []

const worldIn = (backup: string) => BACKUP_NAME.exec(backup)?.[1] ?? backup.replace(ZIP, '')

const freeName = (wanted: string, taken: string[]): string => {
  const names = new Set(taken.map((name) => name.toLowerCase()))
  let free = wanted
  for (let i = 1; names.has(free.toLowerCase()); i++) free = `${wanted} (restored${i > 1 ? ` ${i}` : ''})`
  return free
}

export const readWorldName = async (app: App, id: string, world: string): Promise<string | null> => (await readWorlds(app, id)).worlds.find(({ folder }) => folder === world)?.name ?? null

export async function changeWorldName(app: App, instance: AppInstance, world: string, name: string, args: Args): Promise<void> {
  const { id } = instance
  const look = () => readWorldName(app, id, world)
  const now = await look()
  if (now === null) throw new Refusal('NOT_FOUND', `There is no world in the folder "${world}".`)
  const bytes = Array.from(await app.call<number[]>('file', { instanceId: id, path: `${SAVES}/${world}/${LEVEL}` }))
  await app.change('writeFile', { instanceId: id, path: `${SAVES}/${world}/${LEVEL_BEFORE}`, bytes, createOnly: false }, args)
  await changeValue(app, instance, WORLD + world, now, name, (note) => app.change('renameWorld', { instance: id, world, newName: name }, args, note), look)
  showWorlds(app, id)
  if ((await look()) !== name) throw new Refusal('APP_ERROR', 'The app did not rename the world.')
}

async function fitsMemory(app: App, bytes: number): Promise<boolean> {
  const kilobytes = await app.call<number>('computerMemory').catch(() => 0)
  return !kilobytes || bytes <= (kilobytes * 1024) / 2
}

function keepUnpacking(app: App) {
  let isTidying = false
  const read = (): Unpacking[] => {
    const all = readStored<Unpacking[]>(app.store, MODULE, UNPACKING)
    return Array.isArray(all) ? all : []
  }
  const save = (all: Unpacking[]) => keep(app.store, MODULE, UNPACKING, all.length ? all : null)
  const forget = (one: Unpacking) => save(read().filter(({ folder }) => folder !== one.folder))
  const anyway = { until: Infinity }

  const returnBackup = async ({ id, folder, file }: Unpacking) => {
    if (!(await list(app, id, folder)).some(({ name }) => name === file)) return
    const there = (await list(app, id, BACKUPS)).map(({ name }) => name)
    await app.change('moveFile', { instanceId: id, source: `${folder}/${file}`, destination: `${BACKUPS}/${freeName(file.replace(ZIP, ''), there.map((name) => name.replace(ZIP, '')))}.zip` }, anyway)
  }

  const tidy = async (one: Unpacking) => {
    const { id, folder, file } = one
    if (!folder.startsWith(OWN_FOLDER)) return forget(one)
    const instance = await readInstance(app, { id }).catch((e) => {
      if (refusalOf(e).code === 'NOT_FOUND') return null
      throw e
    })
    if (!instance) return forget(one)
    const isThere = (await list(app, id, '')).some(({ name }) => name === BACKUPS) && (await list(app, id, BACKUPS)).some(({ name }) => `${BACKUPS}/${name}` === folder)
    if (isThere) {
      await returnBackup(one)
      if ((await list(app, id, folder)).some(({ name }) => name === file)) throw new Refusal('APP_ERROR', 'The backup is not back in its place yet.')
      await app.change('removeFile', { instanceId: id, path: folder, recursive: true }, anyway)
      showWorlds(app, id)
    }
    return forget(one)
  }

  const isReady = () => {
    try {
      return !!app.api()
    } catch {
      return false
    }
  }

  const tidyAll = async () => {
    if (isTidying) return
    isTidying = true
    while (read().length) {
      if (isReady()) {
        for (const one of read()) {
          await app.alone(one.id, async () => {
            if (read().some(({ folder }) => folder === one.folder)) await tidy(one)
          }).catch(() => {})
        }
      }
      if (read().length) await sleep(app.win, TIDY_AGAIN_MS)
    }
    isTidying = false
  }

  void tidyAll()

  return {
    returnBackup,
    isUsing: (id: string, file: string) => read().some((one) => one.id === id && one.file === file),
    begin(id: string, file: string): Unpacking {
      const one = { id, folder: `${OWN_FOLDER}${Date.now().toString(36)}`, file }
      if (!save([...read(), one])) throw new Refusal('APP_ERROR', 'It cannot be saved that the backup is being unpacked, so nothing was done.')
      return one
    },
    end: (one: Unpacking) => tidy(one).catch(() => void tidyAll()),
  }
}

async function moveWhenFree(app: App, id: string, source: string, destination: string, args: Args): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      return await app.change('moveFile', { instanceId: id, source, destination }, args)
    } catch (e) {
      if (i === MOVES || refusalOf(e).code !== 'APP_ERROR') throw e
      await sleep(app.win, MOVE_AGAIN_MS)
    }
  }
}

export function worldHands(app: App): Record<string, Hand> {
  const backups = new Map<string, Backup>()
  const deleted = new Map<string, { applied: true; name: string; backup: string }>()
  const unpacking = keepUnpacking(app)
  const restoring = keepGoing<Restored>(app)

  const forget = (key: string, backup: Backup) => {
    if (backups.get(key) === backup) backups.delete(key)
  }

  const begin = (id: string, world: string, key: string, { state, lacks }: Seen, before: string[], args: Args): Backup => {
    let isSent = false
    const work = app.change<number>('backupWorld', { instance: id, world }, args, () => {
      isSent = true
      holdWhile(id, work)
    }).then(async (size) => {
      showFiles(app, id)
      const made = await readBackups(app, id).catch(() => [])
      return { size, file: made.find((file) => !before.includes(file.name) && file.size === size)?.name ?? null }
    })
    const backup = { work, state, lacks, isOver: false, isReadable: false }
    const later = () => {
      backup.isOver = true
      app.win.setTimeout(() => forget(key, backup), BACKUP_KNOWN_MS)
    }
    backups.set(key, backup)
    work.then(later, () => (isSent ? later() : forget(key, backup)))
    return backup
  }

  const lookAt = async ({ id, last_played: started }: AppInstance, world: string): Promise<Seen> => {
    const found = (await readWorlds(app, id)).worlds.find(({ folder }) => folder === world)
    if (!found) throw new Refusal('NOT_FOUND', `There is no world in the folder "${world}".`)
    const files = (await listInside(app, id, [`${SAVES}/${world}`], true)).filter(({ name }) => name !== LOCK)
    return {
      name: found.name,
      lastPlayed: found.lastPlayed,
      bytes: files.reduce((sum, { size }) => sum + (size ?? 0), 0),
      state: JSON.stringify([started, found.lastPlayed, files.map(({ path, size, modified }) => [path, size, modified]).sort()]),
      lacks: files.flatMap(({ path, type }) => (type === 'file' ? [] : [path])),
    }
  }

  const save = async (args: Args): Promise<{ key: string; backup: Backup; made: Made }> => {
    const id = textOf(args, 'id')
    const world = textOf(args, 'world')
    const key = JSON.stringify([id, world])
    const finish = async (backup: Backup) => {
      const told = await whileAwaited(app, args, backup.work.then((made) => ({ made }), (e: unknown) => ({ e })), BACKUP_WAIT_MS)
      if (!told) throw new Refusal('NOT_READY', `The app is still making the backup of "${world}". Call again, it goes on.`)
      if ('made' in told.result) return { key, backup, made: told.result.made }
      forget(key, backup)
      throw told.result.e
    }
    const isStill = async (backup: Backup) => !app.starting.has(id) && !(await runningIds(app)).has(id) && (await lookAt(await readInstance(app, args), world)).state === backup.state
    const known = backups.get(key)
    if (known) {
      await app.consent.allow(['worlds'], await readInstance(app, args), args)
      const answer = await finish(known)
      if (await isStill(known)) return answer
      forget(key, known)
    }
    const look = async () => {
      const instance = await readInstance(app, args)
      const seen = await lookAt(instance, world)
      await ensureClosed(app, instance)
      return { instance, seen }
    }
    await app.consent.allow(['worlds'], backups.has(key) ? await readInstance(app, args) : (await app.alone(id, look)).instance, args)
    const backup = await app.alone(id, async () => {
      const other = backups.get(key)
      if (other && (!other.isOver || (await isStill(other)))) return other
      ensureInTime(args)
      const { seen } = await look()
      return begin(id, world, key, seen, (await readBackups(app, id)).map(({ name }) => name), args)
    })
    return finish(backup)
  }

  const ensureWhole = (world: string, { lacks }: Pick<Seen, 'lacks'>) => {
    if (lacks.length) throw new Refusal('REFUSED', `The world "${world}" holds links to other places (${lacks.slice(0, 3).join(', ')}), and a backup leaves them out. So it was not deleted. The user can delete it in the app, on the page of the instance.`)
  }

  const ensureBackedUp = async (id: string, world: string, backup: Backup, { size, file }: Made, args: Args): Promise<string> => {
    const isThere = file !== null && (await readBackups(app, id)).some((one) => one.name === file && one.size === size)
    if (!isThere) throw new Refusal('APP_ERROR', `The backup of "${world}" is not in the folder backups, so the world was not deleted.`)
    if (!backup.isReadable && (await fitsMemory(app, size))) {
      await app.change('unpackFile', { instanceId: id, filePath: `${BACKUPS}/${file}`, overrideConflicts: false, dryRun: true }, args).catch((e) => {
        const { code, message } = refusalOf(e)
        throw code === 'APP_ERROR' ? new Refusal(code, `The app cannot read the backup it made of "${world}", so the world was not deleted. ${message}`) : e
      })
      backup.isReadable = true
    }
    return file
  }

  const findBackup = async (args: Args) => {
    const instance = await readInstance(app, args)
    const { id } = instance
    const file = textOf(args, 'backup')
    const found = (await readBackups(app, id)).find(({ name }) => name === file)
    if (!found && unpacking.isUsing(id, file)) throw new Refusal('NOT_READY', `The backup "${file}" is being put back into its place after unpacking. That needs the game closed. Try again in a moment.`)
    if (!found) throw new Refusal('NOT_FOUND', `There is no backup "${file}". manage_world do=list shows all.`)
    return { instance, file, size: found.size ?? 0 }
  }

  const readTaken = async (id: string): Promise<string[] | null> => ((await list(app, id, '')).some(({ name }) => name === SAVES) ? (await list(app, id, SAVES)).map(({ name }) => name) : null)

  const plainName = (name: string) => name.replace(/[. ]+$/, '') || 'World'

  const unpack = async (id: string, file: string, request: Args): Promise<Restored> => {
    const mine = unpacking.begin(id, file)
    const { folder } = mine
    const args = goingOn(request)
    try {
      await app.change('makeFolder', { instanceId: id, path: folder }, args)
      await app.change('moveFile', { instanceId: id, source: `${BACKUPS}/${file}`, destination: `${folder}/${file}` }, args)
      await app.change('unpackFile', { instanceId: id, filePath: `${folder}/${file}`, overrideConflicts: false, dryRun: false }, args)
      await unpacking.returnBackup(mine)
      const inside = await list(app, id, folder)
      const isWorld = async (path: string) => (await list(app, id, path)).some(({ name, type }) => name === LEVEL && type === 'file')
      const worlds: string[] = []
      for (const { name, type } of inside) if (type === 'directory' && (await isWorld(`${folder}/${name}`))) worlds.push(name)
      const isBare = inside.some(({ name, type }) => name === LEVEL && type === 'file')
      if (!isBare && worlds.length !== 1) throw new Refusal('REFUSED', `The backup "${file}" holds ${worlds.length} worlds the app can find, not one, so nothing was restored. The user can unpack it by hand, from the folder ${BACKUPS} into the folder ${SAVES} of the instance.`)
      const taken = await readTaken(id)
      if (!taken) await app.change('makeFolder', { instanceId: id, path: SAVES }, args)
      const world = freeName(plainName(isBare ? worldIn(file) : (worlds[0] ?? '')), taken ?? [])
      await moveWhenFree(app, id, isBare ? folder : `${folder}/${worlds[0]}`, `${SAVES}/${world}`, args)
      const all = (await readWorlds(app, id)).worlds
      const made = all.find((one) => one.folder === world)
      if (!made) throw new Refusal('APP_ERROR', `The backup was unpacked into ${SAVES}/${world}, but the app cannot read it as a world. The other worlds and the backup are as they were.`)
      const name = freeName(made.name, all.filter((one) => one !== made).map((one) => one.name))
      const isRenamed = name !== made.name && (await app.change('renameWorld', { instance: id, world, newName: name }, args).then(() => true, () => false))
      return { applied: true, world, name: isRenamed ? name : made.name }
    } finally {
      await unpacking.end(mine)
      showWorlds(app, id)
    }
  }

  return {
    async worlds(args) {
      const { id } = await readInstance(app, args)
      const { worlds, servers } = await readWorlds(app, id)
      const saved = (await readBackups(app, id)).sort((a, b) => b.modified - a.modified || b.name.localeCompare(a.name))
      return {
        worlds,
        servers: servers.map(({ name }) => ({ name })),
        backups: saved.map(({ name, size, modified }) => ({ file: name, world: worldIn(name), at: isoOf(modified), megabytes: megabytes(size ?? 0) })),
      }
    },
    async backupWorld(args) {
      const { key, backup, made } = await save(args)
      forget(key, backup)
      return { made: true, size: made.size, ...(backup.lacks.length && { lacks: backup.lacks }) }
    },
    async deleteWorld(args) {
      const id = textOf(args, 'id')
      const world = textOf(args, 'world')
      const isApplied = args.apply === true
      const instance = await readInstance(app, args)
      const before = isApplied ? deleted.get(JSON.stringify([id, world])) : undefined
      if (before && !(await readTaken(id))?.includes(world)) return before
      const seen = await lookAt(instance, world)
      ensureWhole(world, seen)
      app.consent.ensureMay(['worlds'], args)
      if (!isApplied) return { applied: false, name: seen.name, lastPlayed: seen.lastPlayed, megabytes: megabytes(seen.bytes) }
      const { key, backup, made } = await save(args)
      return app.alone(id, async () => {
        ensureInTime(args)
        const again = await readInstance(app, args)
        await ensureIdle(app, again)
        const now = await lookAt(again, world)
        ensureWhole(world, now)
        if (now.state !== backup.state) {
          forget(key, backup)
          throw new Refusal('NOT_READY', `The world "${world}" was changed after its backup was made, so it was not deleted. Call again for a new backup.`)
        }
        const file = await ensureBackedUp(id, world, backup, made, args)
        try {
          await app.change('deleteWorld', { instance: id, world }, args)
        } catch (e) {
          const { code, message } = refusalOf(e)
          throw code === 'APP_ERROR' ? new Refusal(code, `The app could not delete the whole world "${world}", so parts of it may be gone. All of it is in the backup "${file}". ${message}`) : e
        } finally {
          showWorlds(app, id)
        }
        forget(key, backup)
        const done = { applied: true as const, name: now.name, backup: file }
        deleted.set(key, done)
        return done
      })
    },
    async renameWorld(args) {
      const id = textOf(args, 'id')
      const world = textOf(args, 'world')
      const name = textOf(args, 'name').trim()
      if (!name || /\p{Cc}/u.test(name)) throw new Refusal('BAD_REQUEST', '"name" is one line that is not empty.')
      const look = async () => {
        const instance = await readInstance(app, args)
        const from = await readWorldName(app, id, world)
        if (from === null) throw new Refusal('NOT_FOUND', `There is no world in the folder "${world}".`)
        await ensureIdle(app, instance)
        return { instance, from }
      }
      const { instance, from } = await app.alone(id, look)
      if (from === name) return { renamed: true, from }
      await app.consent.allow(['worlds'], instance, args)
      return app.alone(id, async () => {
        ensureInTime(args)
        const now = await look()
        await changeWorldName(app, now.instance, world, name, args)
        return { renamed: true, from: now.from }
      })
    },
    async restoreWorld(args) {
      const id = textOf(args, 'id')
      const key = JSON.stringify([id, textOf(args, 'backup')])
      const stillGoing = `The app is still unpacking the backup ${quoted(textOf(args, 'backup'))}. Call again, it goes on.`
      if (args.apply !== true) {
        const { file, size } = await findBackup(args)
        app.consent.ensureMay(['worlds'], args)
        const world = freeName(plainName(worldIn(file)), (await readTaken(id)) ?? [])
        return { applied: false, world, ...(!(await fitsMemory(app, size)) && { notes: [`This backup has ${megabytes(size)} MB, more than half of the memory of this computer, and the app loads it whole. The app may get slow or crash. Nothing is lost then, because the backup stays.`] }) }
      }
      if (!restoring.find(key)) {
        const { instance } = await findBackup(args)
        await ensureIdle(app, instance)
        await app.consent.allow(['worlds'], instance, args)
        if (!restoring.find(key)) {
          restoring.begin(key, '', () => app.alone(id, async () => {
            ensureInTime(args)
            const now = await findBackup(args)
            await ensureIdle(app, now.instance)
            ensureInTime(args)
            return unpack(id, now.file, args)
          }))
        }
      }
      return restoring.join(key, args, stillGoing)
    },
  }
}
