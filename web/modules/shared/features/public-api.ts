const BASE = 'https://api.modrinth.com'
const FRESH_MS = 5 * 60 * 1000
const MAX_ENTRIES = 60

export class PublicApiError extends Error {
  readonly status: number
  constructor(status: number, path: string) {
    super(`api.modrinth.com answered ${status} for ${path}`)
    this.status = status
  }
}

export interface PublicApi {
  get<T>(path: string): Promise<T>
  getMany<T>(path: string, ids: readonly string[], chunk?: number): Promise<T[]>
}

export function createPublicApi(): PublicApi {
  const entries = new Map<string, { at: number; answer: Promise<unknown> }>()
  let pausedUntil = 0

  const request = async (path: string): Promise<unknown> => {
    if (Date.now() < pausedUntil) throw new PublicApiError(429, path)
    const response = await fetch(BASE + path, { credentials: 'omit' })
    if (response.status === 429) pausedUntil = Date.now() + Math.min(Number(response.headers.get('X-Ratelimit-Reset')) || 60, 300) * 1000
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
