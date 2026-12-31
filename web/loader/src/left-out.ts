import { isRecord } from './settings.ts'
import type { OffReason } from './status.ts'

const LEFT_OUT = 'modranth:leftOut'

export type LeftOut = Record<string, OffReason | 'tried again'>

export function readLeftOut(win: Window): LeftOut | null {
  try {
    const value: unknown = JSON.parse(win.sessionStorage.getItem(LEFT_OUT) ?? 'null')
    return isRecord(value) ? (value as LeftOut) : null
  } catch {
    return null
  }
}

export function keepLeftOut(win: Window, modules: LeftOut): boolean {
  try {
    const text = JSON.stringify(modules)
    win.sessionStorage.setItem(LEFT_OUT, text)
    return win.sessionStorage.getItem(LEFT_OUT) === text
  } catch {
    return false
  }
}

export function isReloaded(win: Window): boolean {
  const [entry] = win.performance.getEntriesByType?.('navigation') ?? []
  return (entry as PerformanceNavigationTiming | undefined)?.type === 'reload'
}
