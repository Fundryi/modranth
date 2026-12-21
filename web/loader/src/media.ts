import type { LoaderStats } from './api.ts'

export interface MediaShim {
  replace(query: string, replacement: string): () => void
  seen(query: string): boolean
}

export function normalizeQuery(query: string): string {
  return String(query).replace(/\s+/g, '').toLowerCase()
}

export function installMediaShim(win: Window, stats: LoaderStats): MediaShim | null {
  const realMatchMedia = win.matchMedia
  if (typeof realMatchMedia !== 'function') return null
  const replacements = new Map<string, string[]>()
  const requested = new Set<string>()
  win.matchMedia = function (query: string): MediaQueryList {
    let effective = query
    try {
      const normal = normalizeQuery(query)
      requested.add(normal)
      const list = replacements.get(normal)
      const replacement = list && list[0]
      const shimmed = replacement !== undefined
      if (shimmed) effective = replacement
      const key = String(query)
      const record = stats.mediaQueries[key] ?? (stats.mediaQueries[key] = { count: 0, shimmed })
      record.count++
    } catch (e) {
      effective = query
      stats.errors.push('matchMedia: ' + (e instanceof Error ? e.message : String(e)))
    }
    return realMatchMedia.call(win, effective)
  }
  return {
    replace(query, replacement) {
      const normal = normalizeQuery(query)
      const list = replacements.get(normal) ?? []
      list.push(replacement)
      replacements.set(normal, list)
      return () => {
        const index = list.indexOf(replacement)
        if (index >= 0) list.splice(index, 1)
      }
    },
    seen(query) {
      return requested.has(normalizeQuery(query))
    },
  }
}
