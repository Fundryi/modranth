import { strings } from './strings.ts'

export const KEPT_STARTS = 2
const ALIKE = 1.3
const MINUTES_FROM = 90
const FEW_SECONDS = 10

export function expected([one = 0, other = 0]: readonly number[]): number | null {
  const shorter = Math.min(one, other)
  return shorter > 0 && Math.max(one, other) <= shorter * ALIKE ? (one + other) / 2 : null
}

export function timeLeft(elapsed: number, whole: number | null): string | null {
  if (whole === null) return null
  const left = whole - elapsed
  if (left >= MINUTES_FROM) return strings.minutesLeft({ count: Math.round(left / 60) })
  if (left > FEW_SECONDS) return strings.secondsLeft({ count: Math.round(left / 10) * 10 })
  return left > -FEW_SECONDS ? strings.fewSecondsLeft : null
}

export function duration(seconds: number): string {
  const all = Math.max(1, Math.round(seconds))
  return all < 60 ? strings.seconds({ seconds: all }) : strings.minutes({ minutes: Math.floor(all / 60), seconds: all % 60 })
}
