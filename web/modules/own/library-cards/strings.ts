import { defineTexts, forIntl } from '../../../loader/src/texts.ts'

export const strings = defineTexts('library-cards', {
  hours: '{count} h',
  minutes: '{count} min',
  played: '{time} · {when}',
})

const DAY_MS = 24 * 60 * 60 * 1000
const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365],
  ['month', 30],
  ['week', 7],
  ['day', 1],
]

export function playtime(seconds: number): string | null {
  if (!(seconds > 0)) return null
  return seconds < 3600 ? strings.minutes({ count: Math.max(1, Math.floor(seconds / 60)) }) : strings.hours({ count: Math.floor(seconds / 3600) })
}

export function lastPlayed(date: string, now = new Date()): string {
  const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const days = Math.max(0, Math.round((midnight(now) - midnight(new Date(date))) / DAY_MS))
  const [unit, length] = units.find(([, size]) => days >= size) ?? ['day', 1]
  const count = Math.floor(days / length)
  return new Intl.RelativeTimeFormat(forIntl(), { numeric: 'auto', style: count > 1 ? 'short' : 'long' }).format(-count, unit)
}
