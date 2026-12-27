import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Hand } from './api.ts'
import { isoOf, textOf, type App } from './app.ts'
import { inspect, readInstance } from './instances.ts'
import { withoutJoined } from './servers.ts'

type Kind = 'launcher' | 'game' | 'crash' | 'java'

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
}

const START_CHARS = 1024 * 1024
const END_CHARS = 3 * START_CHARS
const JAVA_REPORT = /^hs_err_pid\d+\.log$/

const kindOf = (folder: string, name: string): Kind | null => {
  if (!folder) return JAVA_REPORT.test(name) ? 'java' : null
  if (folder === 'crash-reports') return name.endsWith('.txt') ? 'crash' : null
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
  const folders = ['logs', 'crash-reports'].filter((name) => top.some((file) => file.name === name && file.type === 'directory'))
  const all = await Promise.all(folders.map(async (folder) => ({ folder, files: await list(folder) })))
  return [{ folder: '', files: top }, ...all]
    .flatMap(({ folder, files }) => files.flatMap((file) => {
      const kind = file.type === 'file' ? kindOf(folder, file.name) : null
      return kind ? [{ kind, name: file.name, modified: file.modified }] : []
    }))
    .sort((a, b) => b.modified - a.modified || b.name.localeCompare(a.name))
    .map(({ kind, name, modified }) => ({ kind, name, at: isoOf(modified) }))
}

async function readLog(app: App, id: string, { kind, name, at }: LogFile) {
  const whole = kind === 'java'
    ? new TextDecoder().decode(new Uint8Array(await app.call<number[]>('file', { instanceId: id, path: name })))
    : await app.call<string>('log', { instanceId: id, logType: kind === 'crash' ? 'CrashReport' : 'InfoLog', filename: name })
  const { text, cut } = shorten(whole)
  return { kind, name, at, text: redact(withoutJoined(text, whole), whole), cut }
}

export const logHands = (app: App): Record<string, Hand> => ({
  async logs(args) {
    const { id } = await readInstance(app, args)
    return { files: await listLogs(app, id) }
  },
  async log(args) {
    const { id } = await readInstance(app, args)
    const kind = textOf(args, 'kind')
    const name = textOf(args, 'name')
    const file = (await listLogs(app, id)).find((one) => one.kind === kind && one.name === name)
    if (!file) throw new Refusal('NOT_FOUND', `There is no file "${name}" of the kind "${kind}" in this instance.`)
    return readLog(app, id, file)
  },
  async evidence(args) {
    const about = await inspect(app, args)
    const files = await listLogs(app, about.instance.id)
    const newest = [
      files.find(({ kind }) => kind === 'launcher'),
      files.find(({ kind, name }) => kind === 'game' && name === 'latest.log'),
      files.find(({ kind }) => kind === 'crash'),
      files.find(({ kind }) => kind === 'java'),
    ]
    const folder = await app.call<string>('folder', { instanceId: about.instance.id }).catch(() => null)
    return { ...about, folder, files: await Promise.all(newest.flatMap((file) => (file ? [readLog(app, about.instance.id, file)] : []))) }
  },
})
