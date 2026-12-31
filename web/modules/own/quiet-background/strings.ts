import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('quiet-background', {
  onlyWindows: 'Only the app on Windows writes these files again and again. Here there is nothing to stop.',
  notNeeded: 'Not needed on this computer: Windows lets the app make real links here, for example in Developer Mode, so it does not write the file again and again.',
  notShared: 'Not needed at the moment: the app does this only while it shares the command history between your instances, and that is off in its settings.',
  goesOn: 'The app has been working on the files of your instances without a break for a while. If nothing is being installed, this cannot stop it here, for example because an instance is on another drive than the folder of the app.',
})
