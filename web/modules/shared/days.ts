import { ENGLISH, forIntl, language, perLocale, type Values } from '../../loader/src/texts.ts'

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

export function moment(at: number): Values {
  const day = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const today = day(Date.now())
  return {
    day: day(at) === today ? 'today' : day(at) === day(today - 1) ? 'yesterday' : 'other',
    date: new Date(at).toLocaleDateString(forIntl(), { day: 'numeric', month: 'long' }),
    time: new Date(at).toLocaleTimeString(language() === ENGLISH ? [] : forIntl(), { hour: '2-digit', minute: '2-digit' }),
  }
}
