import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('quiet-background', {
  notNeeded: 'This PC does not have the problem. Windows lets the app use real links here, for example because Developer Mode is on. If that changes, this starts by itself.',
  notShared: 'The app writes these files only while it shares the command history between your instances, and that is off in its settings. If you switch it on there, this starts by itself.',
  goesOn: 'The app has been working on the files of your instances without a break for a while. If nothing is being installed, this cannot stop it here, for example because an instance is on another drive than the folder of the app.',
})
