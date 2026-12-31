import type { LoaderStats } from './api.ts'
import { message } from './message.ts'

interface IpcHealth {
  onFallback(fn: () => void): void
  uninstall(): void
}

const FALLBACK_WARNING = 'IPC custom protocol failed'

export function installWarnWatch(stats: LoaderStats): IpcHealth | null {
  const con = console
  const realWarn = con && con.warn
  if (typeof realWarn !== 'function') return null
  const listeners: Array<() => void> = []
  let isOff = false
  const wrapped = function (this: unknown, first?: unknown) {
    try {
      if (!isOff && typeof first === 'string' && first.indexOf(FALLBACK_WARNING) === 0 && !stats.fallbackWarningSeen) {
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
  con.warn = wrapped
  return {
    onFallback(fn) {
      listeners.push(fn)
    },
    uninstall() {
      isOff = true
      if (con.warn === wrapped) con.warn = realWarn
    },
  }
}
