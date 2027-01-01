import type { ReadyApi } from '../../loader/src/api.ts'

export interface Told {
  over?: boolean
  beat?: number
  trouble?: string
  about?: string
  [detail: string]: unknown
}

export type JobsApi = Pick<ReadyApi, 'jobs' | 'onDispose' | 'after'>

export class NoProgram extends Error {}

const LOOK_MS = 80
const LOOKS = 100

export const newToken = (): string => crypto.randomUUID().replaceAll('-', '')

export async function follow<T extends Told>(api: JobsApi, token: string, every: number, looks: number, onChange: (told: T) => void = () => {}, end = Infinity): Promise<T | null> {
  let last = ''
  let isOff = false
  const forget = api.onDispose(() => {
    isOff = true
  })
  for (let silent = 0; silent < looks; silent++) {
    const told = ((await api.jobs?.look(token)) ?? null) as T | null
    if (isOff) return new Promise(() => {})
    if (told?.over) {
      forget()
      api.jobs?.end(token)
      return told
    }
    const now = JSON.stringify(told)
    if (now !== last) {
      last = now
      silent = 0
      if (told) onChange(told)
    }
    if (performance.now() >= end) break
    await new Promise<void>((resolve) => void api.after(every, resolve))
  }
  forget()
  return null
}

export async function askProgram<T extends Told>(api: JobsApi, what: string, instance: string, question: Record<string, unknown>, longest = Infinity): Promise<T> {
  if (!api.jobs) throw new NoProgram('the page cannot reach the program of Modranth in this start of the app')
  const token = newToken()
  let isBegun = false
  const forget = api.onDispose(() => api.jobs?.end(token))
  api.jobs.start(token, { do: what, instance, ...question })
  const told = await follow<T>(api, token, LOOK_MS, LOOKS, () => {
    isBegun = true
  }, performance.now() + longest)
  forget()
  if (!told) {
    api.jobs.end(token)
    throw new NoProgram(isBegun ? 'the program of Modranth did not finish' : 'the program of Modranth did not answer')
  }
  if (told.trouble === 'not-started') throw new NoProgram(`the program of Modranth did not start (${told.about})`)
  if (told.trouble) throw new Error(`the program of Modranth says ${told.trouble}`)
  return told
}
