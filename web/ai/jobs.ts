import { redact } from '../modules/shared/redact.ts'
import { sleep, type App } from './app.ts'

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
}

export interface JobState {
  state: 'ready' | 'working' | 'failed'
  step?: string
  percent?: number
  why?: string
}

const LOOK_MS = 1000
const SHARED_FILES = 'The Modrinth App cannot copy this instance: it shares the hotbar or the server list between instances, and this one still has its own file. Make a new instance and add the mods there.'

const isActive = ({ status }: Job) => status === 'queued' || status === 'running'

export const instanceOf = (job: Job): string | null => job.instance_id ?? job.target?.instance_id ?? null

const readJobs = (app: App, includeFinished: boolean) => app.call<Job[]>('jobs', { includeFinished })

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
  return { state: 'failed', why: redact(why, why) || 'The app gave no reason.' }
}

export async function newestJob(app: App, id: string, madeBy?: string): Promise<Job | undefined> {
  return (await readJobs(app, true)).filter((job) => instanceOf(job) === id || job.job_id === madeBy).sort((a, b) => Date.parse(b.created) - Date.parse(a.created))[0]
}

export async function untilDone(app: App, job: Job, ms: number): Promise<JobState> {
  const until = Date.now() + ms
  for (;;) {
    const now = (await readJobs(app, true)).find((one) => one.job_id === job.job_id)
    const seen: JobState = now ? stateOf(now) : { state: 'failed', why: 'The app does not know this work any more.' }
    if (seen.state !== 'working' || Date.now() >= until) return seen
    await sleep(app.win, LOOK_MS)
  }
}
