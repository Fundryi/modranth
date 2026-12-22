import type { PublicApi } from './api.ts'

const BASE = 'https://api.modrinth.com'
const FRESH_MS = 5 * 60 * 1000
const MAX_ENTRIES = 60
const DEFAULT_PAUSE_S = 60
const MAX_PAUSE_S = 300

export interface RateLimit {
  paused(): boolean
  pause(seconds?: number): void
}

export class PublicApiError extends Error {
  readonly status: number
  constructor(status: number, path: string) {
    super(`api.modrinth.com answered ${status} for ${path}`)
    this.status = status
  }
}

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

  const request = async (path: string): Promise<unknown> => {
    if (limit.paused()) throw new PublicApiError(429, path)
    const response = await fetch(BASE + path, { credentials: 'omit' })
    if (response.status === 429) limit.pause(['X-Ratelimit-Reset', 'Retry-After'].map((name) => Number(response.headers.get(name))).find((seconds) => seconds > 0))
    if (!response.ok) throw new PublicApiError(response.status, path)
    return response.json()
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
    async getMany<T>(path: string, ids: readonly string[], chunk = 100): Promise<T[]> {
      const unique = [...new Set(ids)]
      const lists: T[][] = []
      for (let i = 0; i < unique.length; i += chunk) lists.push(await get<T[]>(`${path}?ids=${encodeURIComponent(JSON.stringify(unique.slice(i, i + chunk)))}`))
      return lists.flat()
    },
  }
}
