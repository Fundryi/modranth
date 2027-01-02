import { defineTexts, perLocale } from '../../loader/src/texts.ts'

const strings = defineTexts('size', {
  kilobytes: '{size} KB',
  megabytes: '{size} MB',
})
const oneDigit = perLocale((locale) => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))

export const sizeText = (bytes: number): string =>
  bytes < 999_500 ? strings.kilobytes({ size: Math.max(1, Math.round(bytes / 1e3)) }) : strings.megabytes({ size: oneDigit().format(bytes / 1e6) })

const inUnit = (unit: string, digits: number) => perLocale((locale) => new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: digits }))
const megabytes = inUnit('megabyte', 0)
const smallMegabytes = inUnit('megabyte', 1)
const kilobytes = inUnit('kilobyte', 0)
const gigabytes = inUnit('gigabyte', 1)
const terabytes = inUnit('terabyte', 1)
const percents = perLocale((locale) => new Intl.NumberFormat(locale, { style: 'percent' }))

export const percent = (part: number): string => percents().format(part)

export function sizeOf(bytes: number): string {
  if (bytes >= 999.95e9) return terabytes().format(bytes / 1e12)
  if (bytes >= 999.5e6) return gigabytes().format(bytes / 1e9)
  if (bytes < 999.5e3) return kilobytes().format(Math.ceil(bytes / 1e3))
  return (bytes < 10e6 ? smallMegabytes() : megabytes()).format(bytes / 1e6)
}
