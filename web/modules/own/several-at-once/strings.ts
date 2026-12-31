import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('several-at-once', {
  select: 'Select {project}',
  bar: 'Selected projects',
  selected: '{count, plural, one {# project selected} other {# projects selected}}',
  clear: 'Clear',
  install: 'Install {count, plural, one {# project} other {# projects}}',
  looking: 'Looking for the right versions ...',
  progress: 'Installing {project}, {now} of {all} ...',
  stop: 'Stop',
  stopping: 'Stopping after {project} ...',
  done: '{count, plural, one {# project} other {# projects}} installed.',
  alreadyThere: 'All of them are installed already.',
  notInstalled: 'Not installed: {projects}.',
  noVersion: '{project} (nothing for {version})',
  running: 'The game is running. Close it first, then install.',
  searching: 'The crash finder has turned off mods of this instance. End its search first, then install.',
  locked: 'Nothing can be installed into this instance right now.',
  noAnswer: 'Modrinth does not answer right now. Try again in a minute.',
  leftTitle: 'Not everything is installed in {instance}',
  leftDone: '{done} of {all} projects are installed.',
  leftRest: 'Still selected in Discover: {projects}.',
})
