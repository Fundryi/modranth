export const strings = {
  since: (count: number) => `${count} versions since yours`,
  older: (count: number) => (count === 1 ? 'and 1 older one' : `and ${count} older ones`),
  noText: 'No changelog for this version.',
}

const DAY_MS = 24 * 60 * 60 * 1000
const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365],
  ['month', 30],
  ['week', 7],
]
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function daysAgo(date: string, now = new Date()): string {
  const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const days = Math.max(0, Math.round((midnight(now) - midnight(new Date(date))) / DAY_MS))
  const [unit, length] = units.find(([, size]) => days >= size) ?? ['day', 1]
  return relative.format(-Math.floor(days / length), unit)
}
