import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('library-cards', {
  hours: '{count} h',
  minutes: '{count} min',
  played: '{time} · {when}',
})

export function playtime(seconds: number): string | null {
  if (!(seconds > 0)) return null
  return seconds < 3600 ? strings.minutes({ count: Math.max(1, Math.floor(seconds / 60)) }) : strings.hours({ count: Math.floor(seconds / 3600) })
}
