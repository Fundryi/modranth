import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('find-by-mod', {
  off: '{mod}, off',
  state: 'off',
  more: '+{count}',
  looking: 'Looking for mods in your instances, {done} of {all} ...',
  unread: '{count, plural, one {The mods of # instance} other {The mods of # instances}} could not be read.',
})
