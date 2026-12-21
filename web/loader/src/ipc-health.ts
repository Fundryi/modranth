import type { LoaderStats } from './api.ts'

export interface IpcHealth {
  fallbackSeen(): boolean
  onFallback(fn: () => void): void
}

export const FALLBACK_WARNING = 'IPC custom protocol failed'

export function installWarnWatch(stats: LoaderStats): IpcHealth | null {
  const con = console
  const realWarn = con && con.warn
  if (typeof realWarn !== 'function') return null
  const listeners: Array<() => void> = []
  con.warn = function (this: unknown, first?: unknown) {
    try {
      if (typeof first === 'string' && first.indexOf(FALLBACK_WARNING) === 0 && !stats.fallbackWarningSeen) {
        stats.fallbackWarningSeen = true
        for (const fn of listeners) {
          try {
            fn()
          } catch {
            continue
          }
        }
      }
    } catch (e) {
      stats.errors.push('warn: ' + (e instanceof Error ? e.message : String(e)))
    }
    return realWarn.apply(con, arguments as unknown as unknown[])
  }
  return {
    fallbackSeen: () => stats.fallbackWarningSeen,
    onFallback(fn) {
      listeners.push(fn)
    },
  }
}
