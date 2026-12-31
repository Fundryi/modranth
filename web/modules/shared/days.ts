import { perLocale } from '../../loader/src/texts.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365],
  ['month', 30],
  ['week', 7],
]
const long = perLocale((locale) => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }))
const short = perLocale((locale) => new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' }))

export function daysAgo(date: string, isShort = false): string {
  const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const days = Math.max(0, Math.round((midnight(new Date()) - midnight(new Date(date))) / DAY_MS))
  if (Number.isNaN(days)) return ''
  const [unit, length] = units.find(([, size]) => days >= size) ?? ['day', 1]
  const count = Math.floor(days / length)
  return (isShort && count > 1 ? short : long)().format(-count, unit)
}
