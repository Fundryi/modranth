import type { PublicApi } from '../shared/features/public-api.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const PAGE_SIZE = 100
const SMOOTH_SIGMA = 0.8

export interface Activity {
  total: number
  daily: number[]
}

export async function fetchActivity(api: PublicApi, project: string, days: number): Promise<Activity> {
  const start = Date.now() - days * DAY_MS
  const daily = Array.from({ length: days }, () => 0)
  let total = 0
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await api.get<Array<{ date_published: string }>>(`/v2/project/${encodeURIComponent(project)}/version?include_changelog=false&limit=${PAGE_SIZE}${offset ? `&offset=${offset}` : ''}`)
    let reachedStart = false
    for (const version of page) {
      const day = Math.floor((Date.parse(version.date_published) - start) / DAY_MS)
      if (day < 0) reachedStart = true
      if (daily[day] === undefined) continue
      daily[day]++
      total++
    }
    if (reachedStart || page.length < PAGE_SIZE) return { total, daily }
  }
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
