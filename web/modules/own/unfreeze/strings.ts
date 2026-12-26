import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('unfreeze', {
  frozen: 'Frozen',
  clickToUnfreeze: 'Frozen. Click to unfreeze',
  unfreeze: 'Unfreeze {title}',
  leftOut: '{count, plural, one {# frozen project is left out} other {# frozen projects are left out}}',
})
