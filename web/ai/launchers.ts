import { addingNow } from '../modules/shared/add.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { NEW } from './consent.ts'
import { listInside, MOST_READ, ourFolderIn } from './files.ts'
import { keepGoing } from './going.ts'
import { goingOn } from './gate.ts'
import { ensureInTime, ensureNotInUse, holdWhile, isAwaited } from './guards.ts'
import { fileOf, readInstance, type AppInstance } from './instances.ts'
import { installingIds, instanceOf, isActive, newestJob, noteBegun, stateOf, withSpare, type Job } from './jobs.ts'
import type { AppFile } from './logs.ts'
import { hiddenAlready, holdsSecret } from './private.ts'

interface Candidate {
  path: string
  type: 'directory' | 'file'
  defaultSelected: boolean
}

interface LeftOut {
  file: string
  why: string
}

interface Contents {
  included: string[]
  excluded: string[]
  secret: string[]
  files: string[]
  leftOut: LeftOut[]
}

interface Exported {
  applied: boolean
  files: string[]
  leftOut: LeftOut[]
}

type Located = AppFile & { path: string }

const LAUNCHERS = ['MultiMC', 'PrismLauncher', 'ATLauncher', 'GDLauncher', 'Curseforge']
const NEEDED = ['kubejs', 'scripts', 'defaultconfigs']
const PACK_FILE = /\.mrpack$/i
const WHOLE_PATH = /^(?:[a-z]:[\\/]|\/)/i
const NO_TEXT = /\.(?:jar|zip|png|jpe?g|gif|webp|ico|ogg|mp3|wav|ttf|otf|mca|mcr)(?:\.disabled)?$/i
const READS_AT_ONCE = 8
const SECRET = 'It seems to hold a password or a key.'
const TOO_LARGE = `It is larger than ${MOST_READ / 1024 / 1024} MB, so it was not searched for passwords and keys.`
const UNREADABLE = 'It could not be read, so it was not searched for passwords and keys.'
const LINK = 'It is a link to another place, and the app never exports links.'
const NOT_THERE = 'It is not there, or the app never exports it.'

const pathsIn = (value: unknown): string[] => {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || !value.every((one) => typeof one === 'string' && one)) throw new Refusal('BAD_REQUEST', '"files" is a list of files and folders of the instance.')
  return [...new Set((value as string[]).map((one) => one.replaceAll('\\', '/').replace(/^(?:\.?\/)+|\/+$/g, '')))]
}

export function launcherHands(app: App): Record<string, Hand> {
  const exporting = keepGoing<Exported>(app)
  const searched = new Map<string, string | null>()
  const imports = new Map<string, string>()

  const problemOf = async (id: string, { path, size, modified }: Located): Promise<string | null> => {
    if (NO_TEXT.test(path)) return null
    if ((size ?? 0) > MOST_READ) return TOO_LARGE
    const key = JSON.stringify([id, path, size, modified])
    const known = searched.get(key)
    if (known !== undefined) return known
    const bytes = await app.call<number[]>('file', { instanceId: id, path }).catch(() => null)
    if (!bytes) return UNREADABLE
    const problem = holdsSecret(path, new Uint8Array(bytes)) ? SECRET : null
    searched.set(key, problem)
    return problem
  }

  const candidatesIn = (id: string, parent: string | null) => app.call<Candidate[]>('exportable', { instanceId: id, parent })

  const lookInto = async ({ id }: AppInstance, asked: string[], args: Args): Promise<Contents> => {
    await app.call('readFolder', { instanceId: id })
    const folders = (await candidatesIn(id, null)).flatMap(({ path, type, defaultSelected }) => (type === 'directory' && (defaultSelected || NEEDED.includes(path)) ? [path] : []))
    const leftOut: LeftOut[] = []
    const named = new Set<string>()
    for (const file of asked) {
      const at = file.lastIndexOf('/')
      const found = (await candidatesIn(id, at < 0 ? null : file.slice(0, at)).catch(() => [])).find(({ path }) => path === file || path === fileOf(file))
      if (!found || ourFolderIn(file)) leftOut.push({ file, why: NOT_THERE })
      else if (found.type === 'file') named.add(found.path)
      else if (!folders.includes(found.path)) folders.push(found.path)
    }
    const outer = folders.filter((folder) => !folders.some((other) => folder.startsWith(`${other}/`)))
    const inside = await listInside(app, id, outer, true)
    const files: Located[] = inside.filter(({ path }) => !ourFolderIn(path))
    const isInside = new Set(files.map(({ path }) => path))
    for (const path of named) {
      if (isInside.has(path)) continue
      const at = path.lastIndexOf('/')
      const all = await app.call<AppFile[]>('files', { instanceId: id, path: at < 0 ? '' : path.slice(0, at) })
      files.push(...all.map((file) => ({ ...file, path: at < 0 ? file.name : `${path.slice(0, at)}/${file.name}` })).filter((file) => file.path === path))
    }
    const excluded = [...new Set(inside.flatMap(({ path }) => ourFolderIn(path) ?? []))]
    const secret: string[] = []
    for (let i = 0; i < files.length; i += READS_AT_ONCE) {
      if (!isAwaited(withSpare(args))) throw new Refusal('NOT_READY', 'The files are still being searched for passwords and keys. Call again, it goes on.')
      const some = files.slice(i, i + READS_AT_ONCE)
      const problems = await Promise.all(some.map((file) => (file.type === 'file' ? problemOf(id, file) : LINK)))
      for (const [at, { path }] of some.entries()) {
        const why = problems[at]
        if (!why) continue
        if (why !== LINK && named.has(path)) secret.push(path)
        else {
          excluded.push(path)
          leftOut.push({ file: path, why })
        }
      }
    }
    return { included: [...outer, ...named], excluded, secret, files: [...outer.map((folder) => `${folder}/`), ...[...named].filter((path) => !excluded.includes(path))].sort(), leftOut }
  }

  const ensureStill = async (instance: AppInstance) => {
    ensureNotInUse(instance)
    if (addingNow(instance.id) || (await installingIds(app)).has(instance.id)) throw new Refusal('NOT_READY', `${quoted(instance.name)} is being installed or changed right now. Try again when that is done.`)
  }

  const instancesIn = (launcher: string, path: string) => app.call<string[]>('importable', { launcherType: launcher, basePath: path })

  const readLauncher = (args: Args): string => {
    const launcher = textOf(args, 'launcher')
    if (!LAUNCHERS.includes(launcher)) throw new Refusal('BAD_REQUEST', `"launcher" is one of ${LAUNCHERS.join(', ')}.`)
    return launcher
  }

  return {
    async exportPack(args) {
      const path = textOf(args, 'path')
      if (!WHOLE_PATH.test(path) || !PACK_FILE.test(path)) throw new Refusal('BAD_REQUEST', '"path" is the whole path of the new file and ends in .mrpack.')
      const name = textOf(args, 'name').trim()
      const version = textOf(args, 'version').trim()
      const asked = pathsIn(args.files)
      const id = textOf(args, 'id')
      const instance = await readInstance(app, args)
      if (args.apply !== true) {
        const { files, leftOut, secret } = await lookInto(instance, asked, args)
        app.consent.ensureMay(secret.length ? ['export', 'exportSecrets'] : ['export'], args)
        return { applied: false, files, leftOut }
      }
      const about = JSON.stringify([id, name, version, asked])
      const stillGoing = 'The app still writes the file. Call again, it goes on.'
      const writesAnother = () => new Refusal('NOT_READY', 'The app still writes another modpack into this file. Name another path.')
      const known = exporting.find(path)
      if (known?.about === about && !(known.end && 'result' in known.end)) return exporting.join(path, args, stillGoing)
      if (known && !known.end) throw writesAnother()
      await ensureStill(instance)
      const { secret: shown } = await lookInto(instance, asked, args)
      await app.consent.allow(['export'], instance, args, shown.length ? { action: 'exportSecrets', target: `${id}\n${path}`, name: instance.name, lines: shown } : null)
      const other = exporting.find(path)
      if (other && !other.end && other.about !== about) throw writesAnother()
      if (!other || other.end) {
        exporting.begin(path, about, () => app.alone(id, async () => {
          ensureInTime(args)
          const now = await readInstance(app, args)
          await ensureStill(now)
          const goes = goingOn(args)
          const { included, excluded, secret, files, leftOut } = await lookInto(now, asked, goes)
          const unseen = secret.filter((file) => !shown.includes(file))
          let isSent = false
          const work: Promise<unknown> = app.change('exportPack', { instanceId: id, exportLocation: path, includedOverrides: included.filter((file) => !unseen.includes(file)), excludedOverrides: [...excluded, ...unseen], versionId: version, description: null, name }, goes, () => {
            isSent = true
            holdWhile(id, work)
          })
          await work.catch((e) => {
            if (!isSent) throw e
            const { code, message } = e as Refusal
            throw new Refusal(code, `The app could not export it: ${message} If there is a new file at this path now, it is not complete, and the user has to delete it.`)
          })
          return { applied: true, files: files.filter((file) => !unseen.includes(file)), leftOut: [...leftOut, ...unseen.map((file) => ({ file, why: SECRET }))] }
        }))
      }
      return exporting.join(path, args, stillGoing)
    },
    async exportState(args) {
      const path = textOf(args, 'path')
      const known = exporting.find(path)
      if (!known || (JSON.parse(known.about) as unknown[])[0] !== textOf(args, 'id')) return { state: 'none' }
      if (!known.end) return { state: 'working' }
      const done = exporting.take(path)
      return done ? { state: 'ready', ...done } : { state: 'none' }
    },
    async importable(args) {
      if (args.path !== undefined && args.path !== null) {
        const [launcher, path] = [readLauncher(args), textOf(args, 'path')]
        return { launchers: [hiddenAlready({ launcher, path, instances: await instancesIn(launcher, path) }, 'path')] }
      }
      const wanted = args.launcher === undefined || args.launcher === null ? LAUNCHERS : [readLauncher(args)]
      const found = await Promise.all(wanted.map(async (launcher) => {
        const path = await app.call<string | null>('launcherFolder', { launcherType: launcher })
        const instances = path ? await instancesIn(launcher, path).catch(() => null) : null
        return path && instances ? [hiddenAlready({ launcher, path, instances }, 'path')] : []
      }))
      return { launchers: found.flat() }
    },
    async importInstance(args) {
      const [launcher, path, instance] = [readLauncher(args), textOf(args, 'path'), textOf(args, 'instance')]
      const key = JSON.stringify([launcher, path, instance])
      const going = async () => {
        const id = imports.get(key)
        const job = id && (await newestJob(app, id))
        return id && job && isActive(job) ? { id, name: instance, ...stateOf(job) } : null
      }
      const look = async () => {
        if (!(await instancesIn(launcher, path)).includes(instance)) throw new Refusal('NOT_FOUND', `There is no instance "${instance}" to import from ${launcher}.`)
      }
      const before = await going()
      if (before) return before
      await look()
      await app.consent.allow(['new'], { id: NEW, name: 'new instances' }, args)
      return app.alone(NEW, async () => {
        ensureInTime(args)
        const other = await going()
        if (other) return other
        await look()
        const job = await app.change<Job>('importInstance', { launcherType: launcher, basePath: path, instanceFolder: instance }, args)
        const id = instanceOf(job)
        if (!id) throw new Refusal('APP_ERROR', 'The app did not say which instance it made. Look for it in the list.')
        imports.set(key, id)
        noteBegun(id, job)
        return { id, name: instance, ...stateOf(job) }
      })
    },
  }
}
