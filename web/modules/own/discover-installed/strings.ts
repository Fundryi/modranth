import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('discover-installed', {
  turnOnProject: 'Turn on {project}',
  turnOffProject: 'Turn off {project}',
  remove: 'Remove',
  removeProject: 'Remove {project}',
  sure: 'Really remove?',
  sureProject: 'Really remove {project}?',
  needed: '{count, plural, one {# mod needs it} other {# mods need it}}',
  removed: 'Removed',
  failed: 'That did not work',
})
