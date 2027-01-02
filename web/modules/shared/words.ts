import { defineTexts } from '../../loader/src/texts.ts'

export const words = defineTexts('common', {
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  disabled: 'Disabled',
  turnOff: 'Turn off',
  turnOn: 'Turn on',
  searching: '“Find a crash” is still searching in this instance. End it first.',
  playing: 'The game is running. Close it first.',
  changing: 'This instance is being changed right now. Try again when that is done.',
  offline: 'There is no internet connection right now. Try again when it is back.',
  tooMany: 'Modrinth asks for a pause. Try again in {count, plural, one {# minute} other {# minutes}}.',
  down: 'Modrinth does not answer right now. Try again in {count, plural, one {# minute} other {# minutes}}.',
  unfinished: 'The app has not finished installing or updating this instance. Its downloads show how it stands.',
  clash: "Doesn't work with {mods}",
  clashHere: "Doesn't work with {mods}, which you have",
  clashBoth: "Doesn't work with {mods}, which you have, or with {others}",
  unclear: 'It is not clear if the game is running, so nothing was changed.',
})
