import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { sleep, textOf, type App } from './app.ts'
import { ensureClosed, ensureInTime, timeLeft } from './guards.ts'
import { readInstance, type AppInstance } from './instances.ts'
import { hideText } from './private.ts'

export interface Job {
  job_id: string
  instance_id: string | null
  target?: { instance_id?: string | null }
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'interrupted' | 'canceled'
  paused?: boolean
  can_cancel?: boolean
  canceling?: boolean
  phase: string
  progress: { current: number; total: number } | null
  error: { message: string } | null
  rollback_error: { message: string } | null
  created: string
  finished?: string | null
}

export interface JobState {
  state: 'ready' | 'working' | 'failed'
  step?: string
  percent?: number
  why?: string
}

const LOOK_MS = 1000
const SPARE_MS = 1000
const CANCEL_WAIT_MS = 30 * 1000
const SHARED_FILES = 'The Modrinth App cannot copy this instance: it shares the hotbar or the server list between instances, and this one has a file of its own. The user can change that in the settings of the instance, under Syncing: switch on "Sync saved creative hotbars" and "Sync multiplayer servers".'

const begun = new Map<string, string>()

export const isActive = ({ status }: Job) => status === 'queued' || status === 'running'

export const instanceOf = (job: Job): string | null => job.instance_id ?? job.target?.instance_id ?? null

const readJobs = (app: App, includeFinished: boolean) => app.call<Job[]>('jobs', { includeFinished })

export const noteBegun = (id: string, job: Job): Job => {
  begun.set(id, job.job_id)
  return job
}

export const findJob = (app: App, jobId: string): Promise<Job | null> => app.call<Job>('job', { jobId }).catch((e) => {
  if (e instanceof Refusal && e.code === 'CHANGED') throw e
  return null
})

export const installingIds = async (app: App): Promise<Set<string>> => new Set((await readJobs(app, false)).filter(isActive).flatMap((job) => instanceOf(job) ?? []))

export function stateOf(job: Job): JobState {
  if (isActive(job)) {
    const { progress } = job
    const step = job.paused ? 'paused by the user' : job.phase.replaceAll('_', ' ')
    return { state: 'working', step, ...(progress?.total && { percent: Math.min(100, Math.round((progress.current / progress.total) * 100)) }) }
  }
  if (job.status === 'succeeded') return { state: 'ready' }
  if (job.status === 'canceled') return { state: 'failed', why: 'It was cancelled in the app.' }
  const why = [job.error, job.rollback_error].flatMap((error) => error?.message ?? []).join('\n')
  if (/overwrite a symbolic link/i.test(why)) return { state: 'failed', why: SHARED_FILES }
  return { state: 'failed', why: hideText(why) || 'The app gave no reason.' }
}

export async function newestJob(app: App, id: string): Promise<Job | undefined> {
  const own = begun.get(id)
  const [all, mine] = await Promise.all([readJobs(app, true), own ? findJob(app, own) : null])
  const others = all.filter((job) => instanceOf(job) === id && job.job_id !== own).reverse()
  return [...(mine ? [mine] : []), ...others].sort((a, b) => Date.parse(b.created) - Date.parse(a.created))[0]
}

export const withSpare = (args: Args): Args => (typeof args.until === 'number' ? { ...args, until: args.until - SPARE_MS } : args)

export async function whileAwaited<T>(app: App, args: Args, work: Promise<T>, most: number): Promise<{ result: T } | null> {
  const { signal } = args
  const left = timeLeft(withSpare(args), most)
  const until = Date.now() + left
  let end = () => {}
  const over = new Promise<null>((resolve, reject) => {
    const timer = left === Infinity ? null : app.win.setTimeout(() => resolve(null), left)
    const stop = () => signal instanceof AbortSignal && signal.aborted && reject(signal.reason)
    if (signal instanceof AbortSignal) signal.addEventListener('abort', stop)
    end = () => {
      if (timer !== null) app.win.clearTimeout(timer)
      if (signal instanceof AbortSignal) signal.removeEventListener('abort', stop)
    }
    stop()
  })
  try {
    const told = await Promise.race([work.then((result) => ({ result })), over])
    return Date.now() > until ? null : told
  } finally {
    end()
  }
}

export async function untilDone(app: App, { job_id: id }: Pick<Job, 'job_id'>, ms: number, evenPaused = false): Promise<JobState> {
  const until = Date.now() + ms
  for (;;) {
    const now = await findJob(app, id)
    const seen: JobState = now ? stateOf(now) : { state: 'failed', why: 'The app does not know this work any more.' }
    if (seen.state !== 'working' || Date.now() >= until || (now?.paused && !evenPaused)) return seen
    await sleep(app.win, LOOK_MS)
  }
}

const orNull = (e: unknown): null => {
  if (e instanceof Refusal && e.code === 'NOT_FOUND') return null
  throw e
}

export function jobHands(app: App): Record<string, Hand> {
  const names = new Map<string, string>()

  const whatIsLeft = async (id: string, job: Job): Promise<{ left: string; state: JobState['state'] }> => {
    if (isActive(job)) return { left: 'The app is still taking back what it had done. The same call again tells what is left.', state: 'working' }
    const instance = await readInstance(app, { id }).catch(orNull)
    if (job.status === 'succeeded') return { left: 'The installation was done before it could be cancelled, so everything is there.', state: 'ready' }
    if (!instance) return { left: `The app has deleted the new instance ${quoted(names.get(id) ?? id)} again, so nothing of it is left. Files it had loaded can stay in its cache.`, state: 'failed' }
    if (job.rollback_error) return { left: `The app could not take back everything: ${stateOf(job).why} manage_instance do=retry goes on with the installation.`, state: 'failed' }
    if (instance.install_stage === 'installed') return { left: 'The app has taken back what it had begun, so the instance is as it was before this installation.', state: 'ready' }
    return { left: 'The instance and its files are still there, but it is not installed completely and cannot start. manage_instance do=repair installs it.', state: 'failed' }
  }

  return {
    async cancelJob(args) {
      const id = textOf(args, 'id')
      const job = await newestJob(app, id)
      if (job?.status === 'canceled') return whatIsLeft(id, job)
      const instance: AppInstance = await readInstance(app, args)
      names.set(id, instance.name)
      if (!job || !isActive(job)) throw new Refusal('NOT_FOUND', `Nothing is being installed in ${quoted(instance.name)}, so there is nothing to cancel.`)
      if (!job.canceling) {
        if (job.can_cancel === false) throw new Refusal('NOT_READY', `The installation of ${quoted(instance.name)} is almost done, and the app does not cancel it any more. Wait until it is ready.`)
        await app.consent.allow(['instance'], instance, args)
        ensureInTime(args)
        const now = await findJob(app, job.job_id)
        if (now && isActive(now)) await app.change('cancelJob', { jobId: job.job_id }, args)
      }
      await untilDone(app, job, timeLeft(withSpare(args), CANCEL_WAIT_MS), true)
      return whatIsLeft(id, (await findJob(app, job.job_id)) ?? job)
    },
    async retryJob(args) {
      const instance = await readInstance(app, args)
      const { id, name } = instance
      const look = async (): Promise<Job> => {
        const job = await newestJob(app, id)
        if (!job) throw new Refusal('NOT_FOUND', `The app knows no installation of ${quoted(name)} any more. manage_instance do=repair installs it again.`)
        if (job.status === 'canceled') throw new Refusal('REFUSED', `The installation of ${quoted(name)} was cancelled, and the app cannot go on with a cancelled one. manage_instance do=repair installs it again.`)
        if (job.status === 'succeeded') throw new Refusal('REFUSED', `The last installation of ${quoted(name)} worked, so there is nothing to try again.`)
        return job
      }
      const goesOn = (job: Job) => ({ left: 'The app goes on with the installation, from what it has loaded already.', state: stateOf(job).state })
      const failed = await look()
      if (isActive(failed)) return goesOn(failed)
      await ensureClosed(app, instance)
      await app.consent.allow(['instance'], instance, args)
      return app.alone(id, async () => {
        ensureInTime(args)
        const job = await look()
        if (isActive(job)) return goesOn(job)
        await ensureClosed(app, instance)
        return goesOn(noteBegun(id, await app.change<Job>('retryJob', { jobId: job.job_id }, args)))
      })
    },
  }
}
