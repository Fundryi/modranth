import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('downloads-filter', {
  tip: 'Filter by downloads',
  any: 'Any',
  atLeast: '{count}+',
  million: '1 million+',
  off: 'Downloads: any',
  on: 'Downloads: {least}',
  hides: 'Hides everything below {count} downloads, good new projects too',
  failed: 'Modrinth gave no answer to the filter by downloads.',
  again: 'Try again',
  showAny: 'Show any',
})
