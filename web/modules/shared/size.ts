import { defineTexts, forIntl } from '../../loader/src/texts.ts'

const strings = defineTexts('size', {
  kilobytes: '{size} KB',
  megabytes: '{size} MB',
})

export const sizeText = (bytes: number): string =>
  bytes < 999_500 ? strings.kilobytes({ size: Math.max(1, Math.round(bytes / 1e3)) }) : strings.megabytes({ size: new Intl.NumberFormat(forIntl(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / 1e6) })
