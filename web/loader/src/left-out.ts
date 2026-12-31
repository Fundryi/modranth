import { isRecord } from './settings.ts'
import type { OffReason } from './status.ts'

const LEFT_OUT = 'modranth:leftOut'

export function readLeftOut(win: Window): Record<string, OffReason> {
  try {
    const value: unknown = JSON.parse(win.sessionStorage.getItem(LEFT_OUT) ?? 'null')
    return isRecord(value) ? (value as Record<string, OffReason>) : {}
  } catch {
    return {}
  }
}

export function keepLeftOut(win: Window, modules: Record<string, OffReason>): boolean {
  try {
    win.sessionStorage.setItem(LEFT_OUT, JSON.stringify(modules))
    return true
  } catch {
    return false
  }
}

export function forgetLeftOut(win: Window): void {
  try {
    win.sessionStorage.removeItem(LEFT_OUT)
  } catch {}
}
