import type { PublicApi } from './api.ts'
import { message } from './message.ts'

const BASE = 'https://api.modrinth.com'
const FRESH_MS = 5 * 60 * 1000
const MAX_ENTRIES = 60
const MAX_IDS = 100
const DEFAULT_PAUSE_S = 60
const MAX_PAUSE_S = 300

export interface RateLimit {
  paused(): boolean
  pause(seconds?: number): void
}

const OUTAGE_STATUS = [0, 401, 403, 404, 408, 429]

export class RequestError extends Error {
  readonly status: number
  constructor(status: number, text: string) {
    super(text)
    this.status = status
  }
}

export const isOutage = (e: unknown): boolean => e instanceof RequestError && (e.status >= 500 || OUTAGE_STATUS.includes(e.status))

export function createRateLimit(): RateLimit {
  let until = 0
  return {
    paused: () => Date.now() < until,
    pause(seconds = DEFAULT_PAUSE_S) {
      until = Math.max(until, Date.now() + Math.min(seconds, MAX_PAUSE_S) * 1000)
    },
  }
}

export function createPublicApi(limit: RateLimit): PublicApi {
  const entries = new Map<string, { at: number; answer: Promise<unknown> }>()

  const refused = (status: number, path: string) => new RequestError(status, `api.modrinth.com answered ${status} for ${path}`)
  const request = async (path: string): Promise<unknown> => {
    if (limit.paused()) throw refused(429, path)
    const response = await fetch(BASE + path, { credentials: 'omit' }).catch((e: unknown) => {
      throw new RequestError(0, message(e))
    })
    if (response.status === 429) limit.pause(['X-Ratelimit-Reset', 'Retry-After'].map((name) => Number(response.headers.get(name))).find((seconds) => seconds > 0))
    if (!response.ok) throw refused(response.status, path)
    return response.json().catch((e: unknown) => {
      if (e instanceof SyntaxError) throw e
      throw new RequestError(0, message(e))
    })
  }

  const get = <T>(path: string): Promise<T> => {
    if (!/^\/v[23]\//.test(path)) throw new Error(`unexpected api path ${path}`)
    const known = entries.get(path)
    if (known && Date.now() - known.at < FRESH_MS) return known.answer as Promise<T>
    const answer = request(path)
    entries.delete(path)
    entries.set(path, { at: Date.now(), answer })
    answer.catch(() => {
      if (entries.get(path)?.answer === answer) entries.delete(path)
    })
    const oldest = entries.keys().next()
    if (entries.size > MAX_ENTRIES && !oldest.done) entries.delete(oldest.value)
    return answer as Promise<T>
  }

  return {
    get,
    async getMany<T>(path: string, ids: readonly string[]): Promise<T[]> {
      const unique = [...new Set(ids)]
      const lists: T[][] = []
      for (let i = 0; i < unique.length; i += MAX_IDS) {
        const list = await get<T[]>(`${path}${path.includes('?') ? '&' : '?'}ids=${encodeURIComponent(JSON.stringify(unique.slice(i, i + MAX_IDS)))}`)
        if (!Array.isArray(list)) throw new Error('answer is not a list')
        lists.push(list)
      }
      return lists.flat()
    },
  }
}
