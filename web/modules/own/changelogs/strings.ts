import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('changelogs', {
  since: '{count, plural, one {# version} other {# versions}} since yours',
  older: '{count, plural, one {and # older one} other {and # older ones}}',
  noText: 'No changelog for this version.',
})
