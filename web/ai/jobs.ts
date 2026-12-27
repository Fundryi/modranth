import { Refusal, type Args } from './api.ts'
import { sleep, type App } from './app.ts'
import { timeLeft } from './guards.ts'
import { hideText } from './private.ts'

export interface Job {
  job_id: string
  instance_id: string | null
  target?: { instance_id?: string | null }
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'interrupted' | 'canceled'
  paused?: boolean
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
