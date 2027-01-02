import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { OPTIONS_QUEUE } from './files.ts'
import { CLOSES_IT, ensureInTime, isAwaited } from './guards.ts'
import { canStart, processes, readInstance, type AppInstance, type Process } from './instances.ts'
import { whileAwaited, withSpare } from './jobs.ts'
import { shorten, type AppFile } from './logs.ts'
import { readPlay, type Play } from './worlds.ts'
import { hiddenAlready, hideLog, learnLog } from './private.ts'
import { withoutServer } from './servers.ts'

interface Run {
  uuid: string | null
  by: unknown
  place: string
  at: string
  failed: { why: Refusal; log: boolean; after: number } | null
  closed: boolean
  isTold: boolean
}

const STARTING_MS = 60 * 1000
const LOOK_MS = 1000
const LONGEST_WAIT_S = 20
const LAST_LINE_LOOKS = 5
const FAILED_LINES = 12
const NEVER_BEGAN = ['SIGNED_OUT', 'CHANGED']
const LAST_LINE = /# Process exited with status: /
const RAW_LINES = /\s*Last output:\r?\n/

const placeOf = ({ world, server }: Args) => JSON.stringify([world || null, server || null])
const secondsNow = () => Math.floor(Date.now() / 1000)

export function gameHands(app: App): Record<string, Hand> {
  const runs = new Map<string, Run>()
  const lookedAt = new Map<string, number>()
  const addresses = new Map<string, string>()

  const keepAddress = (id: string, { args: { address } }: Play) => {
    if (typeof address === 'string') addresses.set(id, address.trim())
  }
  const withoutAddress = (id: string, text: string) => withoutServer(text, addresses.get(id) ?? '')

  const processesOf = async (id: string): Promise<Process[]> => (await processes(app)).filter((process) => process.instance_id === id)

  const look = async (id: string, from: number) => {
    const wait = (lookedAt.get(id) ?? 0) + LOOK_MS - Date.now()
    if (wait > 0) await sleep(app.win, wait)
    lookedAt.set(id, Date.now())
    const { cursor, output } = await app.call<{ cursor: number; output: string }>('launcherLog', { instanceId: id, cursor: from })
    const { text } = shorten(output)
    learnLog(app, output)
    return hiddenAlready({ from: cursor, lines: (await hideLog(app, id, withoutAddress(id, text))).split(/\r?\n/).filter((line) => line) }, 'lines')
  }

  const isLogSince = async (id: string, second: number): Promise<boolean> => {
    const files = await app.call<AppFile[]>('files', { instanceId: id, path: 'logs' }).catch(() => [])
    return files.some(({ name, modified }) => name === 'launcher_log.txt' && modified >= second)
  }

  const failure = async (id: string, e: unknown, since: number): Promise<NonNullable<Run['failed']>> => {
    const { code, message } = refusalOf(e)
    const [head = '', raw] = withoutAddress(id, message).split(RAW_LINES)
    const log = await isLogSince(id, since)
    const lines = raw !== undefined && log ? await look(id, 0).then(({ lines }) => lines.slice(-FAILED_LINES), () => []) : []
    return { why: new Refusal(code, [head, ...lines].join('\n')), log, after: secondsNow() + 1 }
  }

  const begin = async (id: string, play: Play, args: Args): Promise<{ run: Run; started: Promise<void> }> => {
    const run: Run = { uuid: null, by: args.by, place: placeOf(args), at: new Date().toISOString(), failed: null, closed: false, isTold: false }
    const since = secondsNow()
    let isSent = false
    let tell = (_: unknown) => {}
    const refused = new Promise<unknown>((resolve) => {
      tell = resolve
    })
    const started = app.change<Process | null>(play.command, play.args, withSpare(args), () => {
      runs.set(id, run)
      keepAddress(id, play)
      app.starting.add(id)
      isSent = true
      tell(null)
    }).then(
      (process) => {
        if (!process) {
          run.failed = { why: new Refusal('REFUSED', 'The app did not take this start: the user called it off, or this instance was starting already. Look first, and ask the user before you start it again.'), log: false, after: secondsNow() }
          return
        }
        run.uuid = process.uuid
        run.at = process.start_time
      },
      async (e) => {
        if (isSent) run.failed = await failure(id, e, since)
        else tell(e)
      },
    ).finally(() => isSent && app.starting.delete(id))
    const why = await refused
    if (why) throw why
    return { run, started }
  }

  const readReady = async (args: Args): Promise<AppInstance> => {
    const instance = await readInstance(app, args)
    const { id, name } = instance
    if ((await processesOf(id)).length) throw new Refusal('RUNNING', `${quoted(name)} is running already. ${CLOSES_IT}`)
    if (!canStart(instance)) throw new Refusal('NOT_READY', `${quoted(name)} cannot be started: it is being installed, or the app blocks it.`)
    return instance
  }

  const isOnItsWay = (id: string, args: Args): boolean => {
    if (!app.starting.has(id)) return false
    if (runs.get(id)?.place !== placeOf(args)) throw new Refusal('NOT_READY', `The game is starting already, but not into this world or server. Nothing else was started. Watch it with go_on=true. ${CLOSES_IT}`)
    return true
  }

  const tellFailure = (run: Run, why: Refusal, args: Args): Refusal => {
    if (run.isTold) return new Refusal('NOT_READY', `Nothing was started since the last try, which failed: ${why.message} Start it again without go_on.`)
    run.isTold = isAwaited(args)
    return why
  }

  return {
    async start(args) {
      const id = textOf(args, 'id')
      if (isOnItsWay(id, args)) return { started: true }
      const instance = await app.alone(id, async () => {
        if (isOnItsWay(id, args)) return null
        const ready = await readReady(args)
        await readPlay(app, ready, args)
        return ready
      })
      if (!instance) return { started: true }
      await app.consent.allow(['play'], instance, args)
      const begun = await app.alone(id, async () => {
        if (isOnItsWay(id, args)) return null
        return app.alone(OPTIONS_QUEUE, async () => {
          ensureInTime(args)
          const play = await readPlay(app, await readReady(args), args)
          return begin(id, play, args)
        })
      })
      if (!begun) return { started: true }
      const { run, started } = begun
      await whileAwaited(app, args, started, STARTING_MS)
      if (!run.failed) return { started: true }
      const { why, log } = run.failed
      if (NEVER_BEGAN.includes(why.code)) throw tellFailure(run, why, args)
      return { started: false, why: why.message, log }
    },
    async watch(args) {
      const { id } = await readInstance(app, args)
      const seconds = typeof args.wait === 'number' ? Math.min(Math.max(args.wait, 0), LONGEST_WAIT_S) : 0
      const from = args.from ?? 0
      if (typeof from !== 'number' || !Number.isSafeInteger(from) || from < 0) throw new Refusal('BAD_REQUEST', '"from" is the mark of the answer before, or 0.')
      const until = Date.now() + seconds * 1000
      for (;;) {
        const all = await processesOf(id)
        const own = all.find(({ uuid }) => uuid === runs.get(id)?.uuid)
        const process = own ?? all[0]
        const isStarting = app.starting.has(id)
        if (process && !own && !isStarting) runs.delete(id)
        const failed = runs.get(id)?.failed
        if (failed && (await isLogSince(id, failed.after))) runs.delete(id)
        const run = runs.get(id)
        const at = process?.start_time ?? run?.at ?? null
        if (!process && isStarting) {
          if (Date.now() >= until) return { state: 'starting', from, lines: [], at }
          await sleep(app.win, LOOK_MS)
          continue
        }
        if (!process && run?.failed && NEVER_BEGAN.includes(run.failed.why.code)) throw tellFailure(run, run.failed.why, args)
        if (!process && run?.failed) return { state: 'ended', from, lines: run.failed.why.message.split(/\r?\n/), at, log: run.failed.log }
        let seen = await look(id, from)
        if (!process) {
          const open = run ? !run.closed : from > 0
          for (let i = 0; i < LAST_LINE_LOOKS && open && !seen.lines.some((line) => LAST_LINE.test(line)); i++) seen = await look(id, from)
          if (run) run.closed = true
          return { state: 'ended', ...seen, at }
        }
        if (seen.lines.length || Date.now() >= until) return { state: 'running', ...seen, at, ...((!own || run?.by !== args.by) && { own: false }) }
      }
    },
    async stop(args) {
      const { id, name } = await readInstance(app, args)
      if (app.starting.has(id)) throw new Refusal('NOT_READY', `${quoted(name)} is still starting. Try again in a moment.`)
      const { uuid, by } = runs.get(id) ?? {}
      const isIn = (running: Process[]) => running.some((process) => process.uuid === uuid)
      const isOpen = async () => isIn(await processesOf(id))
      const running = uuid ? await processesOf(id) : []
      if (!uuid || (!isIn(running) && running.length)) throw new Refusal('REFUSED', `The game in ${quoted(name)} was not started by an AI, so it is not closed without the user. ${CLOSES_IT}`)
      if (!running.length) return { stopped: true }
      if (by !== args.by) throw new Refusal('REFUSED', `Another AI program started the game in ${quoted(name)}, so it is not closed without the user. ${CLOSES_IT}`)
      await app.consent.allow(['play'], { id, name }, args)
      return app.alone(id, async () => {
        if (await isOpen()) await app.change('kill', { uuid }, args)
        for (let i = 0; await isOpen(); i++) {
          if (i === LAST_LINE_LOOKS) throw new Refusal('APP_ERROR', `The game in ${quoted(name)} did not close.`)
          await sleep(app.win, LOOK_MS)
        }
        return { stopped: true }
      })
    },
    async closeGame(args) {
      const { id, name } = await readInstance(app, args)
      const folder = await app.call<string>('folder', { instanceId: id })
      for (let asked = ''; ;) {
        const all = await processesOf(id)
        const process = all.find(({ uuid }) => uuid === asked) ?? all[0]
        if (!process && app.starting.has(id)) throw new Refusal('NOT_READY', `${quoted(name)} is still starting. Try again in a moment.`)
        if (!process) return { closed: true }
        if (process.uuid === asked) return { folder, started: Math.floor(Date.parse(process.start_time) / 1000) }
        await app.consent.allowOnce({ action: 'closeGame', target: JSON.stringify([id, process.uuid]), name }, args)
        asked = process.uuid
      }
    },
  }
}
