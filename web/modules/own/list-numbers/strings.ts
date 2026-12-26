import { defineTexts, forIntl } from '../../../loader/src/texts.ts'

export const strings = defineTexts('list-numbers', {
  size: 'Size',
  updates: '({count})',
  total: '{size} in total',
})

export const countText = (count: number): string => new Intl.NumberFormat(forIntl()).format(count)
