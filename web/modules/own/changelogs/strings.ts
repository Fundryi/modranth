import { defineTexts, forIntl } from '../../../loader/src/texts.ts'

export const strings = defineTexts('changelogs', {
  since: '{count, plural, one {# version} other {# versions}} since yours',
  older: '{count, plural, one {and # older one} other {and # older ones}}',
  noText: 'No changelog for this version.',
})

const DAY_MS = 24 * 60 * 60 * 1000
const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365],
  ['month', 30],
  ['week', 7],
]

export function daysAgo(date: string, now = new Date()): string {
  const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const days = Math.max(0, Math.round((midnight(now) - midnight(new Date(date))) / DAY_MS))
  const [unit, length] = units.find(([, size]) => days >= size) ?? ['day', 1]
  return new Intl.RelativeTimeFormat(forIntl(), { numeric: 'auto' }).format(-Math.floor(days / length), unit)
}
