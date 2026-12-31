import { strings } from './strings.ts'

export const KEPT_STARTS = 5
const CLOSE = 0.35
const ENOUGH_CLOSE = 0.6
const MINUTES_FROM = 90
const FEW_SECONDS = 10
const LATE_SHARE = 0.25

export function expected(starts: readonly number[]): number | null {
  const sorted = [...starts].sort((a, b) => a - b)
  const middle = sorted.length / 2
  const median = ((sorted[Math.ceil(middle) - 1] ?? 0) + (sorted[Math.floor(middle)] ?? 0)) / 2
  const close = sorted.filter((seconds) => Math.abs(seconds - median) <= median * CLOSE)
  return median > 0 && close.length >= sorted.length * ENOUGH_CLOSE ? median : null
}

export function timeLeft(elapsed: number, whole: number | null): string | null {
  if (whole === null) return null
  const left = whole - elapsed
  if (left >= MINUTES_FROM) return strings.minutesLeft({ count: Math.round(left / 60) })
  if (left > FEW_SECONDS) return strings.secondsLeft({ count: Math.ceil(left / 10) * 10 })
  return -left <= Math.max(FEW_SECONDS, whole * LATE_SHARE) ? strings.fewSecondsLeft : null
}

export function duration(seconds: number): string {
  const all = Math.max(1, Math.round(seconds))
  return all < 60 ? strings.seconds({ seconds: all }) : strings.minutes({ minutes: Math.floor(all / 60), seconds: all % 60 })
}
