import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { canStart, processes, readInstance, type Process } from './instances.ts'
import { shorten } from './logs.ts'

interface Run {
  uuid: string | null
  at: string
  failed: Refusal | null
  closed: boolean
}

const STARTING_MS = 60 * 1000
const LOOK_MS = 1000
const LONGEST_WAIT_S = 20
const LAST_LINE_LOOKS = 5
const KNOWN_CHARS = 256 * 1024
const LAST_LINE = /# Process exited with status: /

export function gameHands(app: App): Record<string, Hand> {
  const runs = new Map<string, Run>()
  const known = new Map<string, string>()
  const lookedAt = new Map<string, number>()

  const processOf = async (id: string): Promise<Process | undefined> => (await processes(app)).find((process) => process.instance_id === id)

  const look = async (id: string, from: number) => {
    const wait = (lookedAt.get(id) ?? 0) + LOOK_MS - Date.now()
    if (wait > 0) await sleep(app.win, wait)
    lookedAt.set(id, Date.now())
    const { cursor, output } = await app.call<{ cursor: number; output: string }>('launcherLog', { instanceId: id, cursor: from })
    const { text } = shorten(output)
    const whole = ((from ? known.get(id) ?? '' : '') + text).slice(0, KNOWN_CHARS)
    known.set(id, whole)
    return { from: cursor, lines: redact(text, `${whole}\n${text}`).split(/\r?\n/).filter((line) => line) }
  }

  const begin = (id: string): { run: Run; started: Promise<void> } => {
    const run: Run = { uuid: null, at: new Date().toISOString(), failed: null, closed: false }
    runs.set(id, run)
    const started = app.call<Process>('run', { instanceId: id }).then(
      (process) => {
        run.uuid = process.uuid
        run.at = process.start_time
      },
      (e) => {
        run.failed = refusalOf(e)
      },
    )
    return { run, started }
  }

  const isStarting = (id: string) => {
    const run = runs.get(id)
    return !!run && !run.uuid && !run.failed
  }

  return {
    start: async (args) => app.alone(textOf(args, 'id'), async () => {
      const instance = await readInstance(app, args)
      const { id, name } = instance
      if (isStarting(id)) return { started: true }
      if (await processOf(id)) throw new Refusal('RUNNING', `"${name}" is running already.`)
      if (!canStart(instance)) throw new Refusal('NOT_READY', `"${name}" cannot be started: it is being installed, or the app blocks it.`)
      await app.consent.allow(instance)
      const { run, started } = begin(id)
      await Promise.race([started, sleep(app.win, STARTING_MS)])
      if (!run.failed) return { started: true }
      if (['SIGNED_OUT', 'CHANGED'].includes(run.failed.code)) throw run.failed
      return { started: false, why: run.failed.message }
    }),
    async watch(args) {
      const { id } = await readInstance(app, args)
      const seconds = typeof args.wait === 'number' ? Math.min(Math.max(args.wait, 0), LONGEST_WAIT_S) : 0
      const from = typeof args.from === 'number' && args.from > 0 ? Math.floor(args.from) : 0
      const until = Date.now() + seconds * 1000
      for (;;) {
        const process = await processOf(id)
        const run = runs.get(id)
        const at = process?.start_time ?? run?.at ?? null
        if (!process && isStarting(id)) {
          if (Date.now() >= until) return { state: 'starting', from, lines: [], at }
          await sleep(app.win, LOOK_MS)
          continue
        }
        if (!process && run?.failed) return { state: 'ended', from, lines: run.failed.message.split(/\r?\n/), at }
        let seen = await look(id, from)
        if (!process) {
          const open = run ? !run.closed : from > 0
          for (let i = 0; i < LAST_LINE_LOOKS && open && !seen.lines.some((line) => LAST_LINE.test(line)); i++) seen = await look(id, from)
          if (run) run.closed = true
          return { state: 'ended', ...seen, at }
        }
        if (seen.lines.length || Date.now() >= until) return { state: 'running', ...seen, at }
      }
    },
    async stop(args) {
      const { id, name } = await readInstance(app, args)
      if (isStarting(id)) throw new Refusal('NOT_READY', `"${name}" is still starting. Try again in a moment.`)
      const uuid = runs.get(id)?.uuid
      const process = await processOf(id)
      if (!uuid || (process && process.uuid !== uuid)) throw new Refusal('REFUSED', `The game in "${name}" was not started by an AI, so only the user can close it.`)
      if (!process) return { stopped: true }
      await app.consent.allow({ id, name })
      await app.call('kill', { instanceId: id })
      for (let i = 0; i < LAST_LINE_LOOKS && (await processOf(id)); i++) await sleep(app.win, LOOK_MS)
      if (await processOf(id)) throw new Refusal('APP_ERROR', `The game in "${name}" did not close.`)
      return { stopped: true }
    },
  }
}
