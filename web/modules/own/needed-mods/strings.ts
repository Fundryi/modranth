import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('needed-mods', {
  title: '{count, plural, one {# mod needs {name}} other {# mods need {name}}}',
  titleSeveral: '{count, plural, one {# mod needs what you turn off} other {# mods need what you turn off}}',
  intro: '{count, plural, one {If it stays on, the game may not start.} other {If they stay on, the game may not start.}}',
  needs: 'Needs {mods}',
  all: '{count, plural, =2 {Turn both off} other {Turn all # off}}',
  only: 'Only {name}',
  onlySeveral: '{count, plural, one {Leave it on} other {Leave them on}}',
})
