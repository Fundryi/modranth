import type { LoaderStats } from './api.ts'
import { message } from './message.ts'

interface IpcHealth {
  onFallback(fn: () => void): void
}

const FALLBACK_WARNING = 'IPC custom protocol failed'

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
      stats.errors.push('warn: ' + message(e))
    }
    return realWarn.apply(con, arguments as unknown as unknown[])
  }
  return {
    onFallback(fn) {
      listeners.push(fn)
    },
  }
}
