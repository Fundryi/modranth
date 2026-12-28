import { Refusal, type Args, type Hand } from './api.ts'
import { isoOf, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { ensureClosed, ensureInTime } from './guards.ts'
import { inspect, readInstance } from './instances.ts'
import { hiddenAlready, hideLog, learnLog } from './private.ts'

type Kind = 'launcher' | 'game' | 'crash' | 'java' | 'disconnect'

export interface AppFile {
  name: string
  type: string
  modified: number
  size?: number | null
}

interface LogFile {
  kind: Kind
  name: string
  at: string | null
  modified: number
}

const START_CHARS = 1024 * 1024
const END_CHARS = 3 * START_CHARS
const MOST_SEARCHED = 32 * START_CHARS
const MOST_LINES = 80
const AROUND = 3
const SAME_RUN_S = 120
const LATEST = 'latest.log'
const DEBUG = 'debug.log'
const JAVA_REPORT = /^hs_err_pid\d+\.log$/
const LOST_CONNECTION = /^disconnect-[\w.-]+\.txt$/
const DAY_S = 24 * 60 * 60
const MEGABYTE = 1024 * 1024
const OF_THE_LAST_START = /^(?:latest.*|debug\.log|launcher_log\.txt)$/i
const PACKET_REPORT = '---- Minecraft Network Protocol Error Report ----'

const kindOf = (folder: string, name: string): Kind | null => {
  if (!folder) return JAVA_REPORT.test(name) ? 'java' : null
  if (folder === 'crash-reports') return name.endsWith('.txt') ? 'crash' : null
  if (folder === 'debug') return LOST_CONNECTION.test(name) ? 'disconnect' : null
  return name === 'launcher_log.txt' ? 'launcher' : /\.log(\.gz)?$/.test(name) ? 'game' : null
}

export function shorten(text: string): { text: string; cut: boolean } {
  if (text.length <= START_CHARS + END_CHARS) return { text, cut: false }
  const head = text.slice(0, text.lastIndexOf('\n', START_CHARS) + 1 || START_CHARS)
  const from = text.length - END_CHARS
  const line = text.indexOf('\n', from) + 1
  return { text: `${head.trimEnd()}\n${text.slice(line && line < text.length ? line : from)}`, cut: true }
}

async function listLogs(app: App, id: string): Promise<LogFile[]> {
  const list = (path: string) => app.call<AppFile[]>('files', { instanceId: id, path })
  const top = await list('')
  const folders = ['logs', 'crash-reports', 'debug'].filter((name) => top.some((file) => file.name === name && file.type === 'directory'))
  const all = await Promise.all(folders.map(async (folder) => ({ folder, files: await list(folder) })))
  return [{ folder: '', files: top }, ...all]
    .flatMap(({ folder, files }) => files.flatMap((file) => {
      const kind = file.type === 'file' ? kindOf(folder, file.name) : null
      return kind ? [{ kind, name: file.name, modified: file.modified }] : []
    }))
    .sort((a, b) => b.modified - a.modified || b.name.localeCompare(a.name))
    .map((file) => ({ ...file, at: isoOf(file.modified) }))
}

const shown = ({ kind, name, at }: LogFile) => ({ kind, name, at })

async function readWhole(app: App, id: string, { kind, name }: LogFile): Promise<string> {
  const folder = kind === 'java' ? '' : kind === 'disconnect' ? 'debug/' : null
  if (folder === null) return app.call<string>('log', { instanceId: id, logType: kind === 'crash' ? 'CrashReport' : 'InfoLog', filename: name })
  const text = new TextDecoder().decode(new Uint8Array(await app.call<number[]>('file', { instanceId: id, path: folder + name })))
  if (kind === 'disconnect' && !text.startsWith(PACKET_REPORT)) throw new Refusal('REFUSED', `"${name}" is not a report of Minecraft about a lost connection.`)
  return text
}

async function readLog(app: App, id: string, file: LogFile, whole: string) {
  const { text, cut } = shorten(whole)
  return hiddenAlready({ ...shown(file), text: await hideLog(app, id, text), cut }, 'text')
}

async function readPart(app: App, id: string, file: LogFile, whole: string, search: string, from: number) {
  const end = whole.length > MOST_SEARCHED ? whole.lastIndexOf('\n', MOST_SEARCHED) + 1 || MOST_SEARCHED : whole.length
  const all = (await hideLog(app, id, whole.slice(0, end))).replace(/\r?\n$/, '').split(/\r?\n/)
  const wanted = search.toLowerCase()
  const first = from ? from - 1 : 0
  if (first >= all.length) throw new Refusal('BAD_REQUEST', `${end < whole.length ? 'Of this file, only' : 'The file has only'} ${all.length} lines${end < whole.length ? ' can be read' : ''}.`)
  const hits = wanted ? all.flatMap((line, i) => (i >= first && line.toLowerCase().includes(wanted) ? [i] : [])) : []
  const picked: number[] = []
  let next = wanted ? null : first + MOST_LINES < all.length ? first + MOST_LINES + 1 : null
  if (!wanted) picked.push(...Array.from({ length: Math.min(MOST_LINES, all.length - first) }, (_, i) => first + i))
  for (const hit of hits) {
    const start = Math.max((picked.at(-1) ?? -1) + 1, hit - AROUND, first)
    const stop = Math.min(all.length, hit + AROUND + 1)
    if (picked.length + Math.max(stop - start, 0) > MOST_LINES) {
      next = hit + 1
      break
    }
    for (let i = start; i < stop; i++) picked.push(i)
  }
  return hiddenAlready({ ...shown(file), hits: wanted ? hits.length : null, linesInFile: all.length, next, lines: picked.map((i) => ({ line: i + 1, text: all[i] ?? '' })), cut: end < whole.length }, 'lines')
}

const debugOf = (files: LogFile[], latest: LogFile | undefined) =>
  files.find(({ kind, name, modified }) => latest?.name === LATEST && kind === 'game' && name === DEBUG && modified >= latest.modified - SAME_RUN_S)?.name

const OLD_LOGS = [{ logType: 'InfoLog', folder: 'logs' }, { logType: 'CrashReport', folder: 'crash-reports' }]

async function listOld(app: App, id: string, before: number) {
  const [known, top] = await Promise.all([
    app.call<Array<{ log_type: string; filename: string }>>('logFiles', { instanceId: id, clearContents: true }),
    app.call<AppFile[]>('files', { instanceId: id, path: '' }),
  ])
  const all = await Promise.all(OLD_LOGS.map(async ({ logType, folder }) => {
    if (!top.some(({ name, type }) => name === folder && type === 'directory')) return []
    const names = new Set(known.flatMap(({ log_type: type, filename }) => (type === logType && !/[\\/:]|^\.*$/.test(filename) ? [filename] : [])))
    const files = (await app.call<AppFile[]>('files', { instanceId: id, path: folder })).filter(({ name, type }) => type === 'file' && names.has(name)).sort((a, b) => b.modified - a.modified)
    const kept = logType === 'CrashReport' ? files.slice(1) : files.filter(({ name }) => !OF_THE_LAST_START.test(name))
    return kept.filter(({ modified }) => modified < before).map(({ name, modified, size }) => ({ logType, filename: name, modified, size: size ?? 0 }))
  }))
  return all.flat()
}

function readFrom({ from }: Args): number {
  if (from === undefined || from === null) return 0
  if (typeof from !== 'number' || !Number.isSafeInteger(from) || from < 1) throw new Refusal('BAD_REQUEST', '"from" is the number of a line.')
  return from
}

export const logHands = (app: App): Record<string, Hand> => ({
  async logs(args) {
    const { id } = await readInstance(app, args)
    return { files: (await listLogs(app, id)).map(shown) }
  },
  async log(args) {
    const { id } = await readInstance(app, args)
    const kind = textOf(args, 'kind')
    const name = textOf(args, 'name')
    const search = typeof args.search === 'string' ? args.search.trim() : ''
    const from = readFrom(args)
    const files = await listLogs(app, id)
    const file = files.find((one) => one.kind === kind && one.name === name)
    if (!file) throw new Refusal('NOT_FOUND', `There is no file "${name}" of the kind "${kind}" in this instance.`)
    const whole = await readWhole(app, id, file)
    learnLog(app, whole)
    if (!search && !from) return readLog(app, id, file, whole)
    const part = await readPart(app, id, file, whole, search, from)
    const debug = part.hits === 0 ? debugOf(files, file) : undefined
    return debug ? hiddenAlready({ ...part, lookIn: debug }, 'lines') : part
  },
  async oldLogs(args) {
    const instance = await readInstance(app, args)
    const { id } = instance
    const days = args.days ?? 7
    if (typeof days !== 'number' || !Number.isFinite(days) || days < 0) throw new Refusal('BAD_REQUEST', '"days" is a number, 0 or more.')
    const look = () => listOld(app, id, Date.now() / 1000 - days * DAY_S)
    const sum = (files: Awaited<ReturnType<typeof look>>) => ({
      files: files.length,
      megabytes: Math.round((files.reduce((all, { size }) => all + size, 0) / MEGABYTE) * 10) / 10,
      oldest: files.length ? isoOf(Math.min(...files.map(({ modified }) => modified))) : null,
    })
    const found = await look()
    app.consent.ensureMay(['files'], args)
    if (args.apply !== true) return { applied: false, ...sum(found), notes: ['They are deleted for good, "Put back" does not bring them back. The logs of the last start and the newest crash report stay.'] }
    if (!found.length) return { applied: true, ...sum(found) }
    await ensureClosed(app, instance)
    await app.consent.allow(['files'], instance, args)
    return app.alone(id, async () => {
      const gone: typeof found = []
      const stays: string[] = []
      try {
        for (const file of await look()) {
          ensureInTime(args)
          await app.change('deleteLog', { instanceId: id, logType: file.logType, filename: file.filename }, args).then(() => gone.push(file), (e) => {
            if (refusalOf(e).code !== 'APP_ERROR') throw e
            stays.push(file.filename)
          })
        }
      } finally {
        for (const what of ['logs', 'files']) app.api().refreshQuery(['instances', 'summary', id, what])
      }
      return { applied: true, ...sum(gone), ...(stays.length && { notes: [`The computer did not let the app delete ${stays.length} of them, for example ${stays[0]}.`] }) }
    })
  },
  async names({ names }) {
    return { names }
  },
  async evidence(args) {
    const about = await inspect(app, args)
    const { id } = about.instance
    const files = await listLogs(app, id)
    const latest = files.find(({ kind, name }) => kind === 'game' && name === LATEST)
    const newest = [
      files.find(({ kind }) => kind === 'launcher'),
      latest,
      files.find(({ kind }) => kind === 'crash'),
      files.find(({ kind }) => kind === 'java'),
    ].flatMap((file) => file ?? [])
    const folder = await app.call<string>('folder', { instanceId: id }).catch(() => null)
    const wholes = await Promise.all(newest.map((file) => readWhole(app, id, file)))
    for (const whole of wholes) learnLog(app, whole)
    const debug = debugOf(files, latest)
    return { ...about, folder, ...(debug && { debugLog: debug }), files: await Promise.all(newest.map((file, i) => readLog(app, id, file, wholes[i] ?? ''))) }
  },
})
