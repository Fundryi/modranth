import type { PublicApi } from '../../../loader/src/api.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const PAGE_SIZE = 100
const MAX_PAGES = 5
const SMOOTH_SIGMA = 0.8

export const TOO_MANY = `more than ${MAX_PAGES * PAGE_SIZE} releases, no chart drawn`

export interface Activity {
  total: number
  daily: number[]
}

export async function fetchActivity(api: PublicApi, project: string, days: number, alive: () => boolean): Promise<Activity | null> {
  const start = Date.now() - days * DAY_MS
  const daily = Array.from({ length: days }, () => 0)
  let total = 0
  for (let number = 0; number < MAX_PAGES; number++) {
    const page = await api.get<Array<{ date_published: string }>>(`/v2/project/${encodeURIComponent(project)}/version?include_changelog=false&limit=${PAGE_SIZE}${number ? `&offset=${number * PAGE_SIZE}` : ''}`)
    if (!alive()) return null
    let reachedStart = false
    for (const version of page) {
      const day = Math.floor((Date.parse(version.date_published) - start) / DAY_MS)
      if (Number.isNaN(day)) throw new Error('release without a date')
      if (day < 0) reachedStart = true
      if (daily[day] === undefined) continue
      daily[day]++
      total++
    }
    if (reachedStart || page.length < PAGE_SIZE) return { total, daily }
  }
  throw new Error(TOO_MANY)
}

function smooth(values: number[]): number[] {
  const radius = Math.ceil(SMOOTH_SIGMA * 3)
  return values.map((_, i) => {
    let sum = 0
    let weight = 0
    for (let k = -radius; k <= radius; k++) {
      const value = values[i + k]
      if (value === undefined) continue
      const share = Math.exp(-(k * k) / (2 * SMOOTH_SIGMA * SMOOTH_SIGMA))
      sum += value * share
      weight += share
    }
    return sum / weight
  })
}

export function linePath(daily: number[], width: number, height: number): string {
  const values = smooth(daily)
  const top = Math.max(...values)
  return values.map((value, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * width).toFixed(2)} ${(height - (value / top) * height).toFixed(2)}`).join('')
}
