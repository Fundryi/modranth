import { defineTexts, perLocale } from '../../loader/src/texts.ts'

const strings = defineTexts('size', {
  kilobytes: '{size} KB',
  megabytes: '{size} MB',
})
const oneDigit = perLocale((locale) => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))

export const sizeText = (bytes: number): string =>
  bytes < 999_500 ? strings.kilobytes({ size: Math.max(1, Math.round(bytes / 1e3)) }) : strings.megabytes({ size: oneDigit().format(bytes / 1e6) })
