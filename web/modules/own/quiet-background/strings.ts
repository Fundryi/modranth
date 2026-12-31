import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('quiet-background', {
  onlyWindows: 'Only the app on Windows writes these files again and again. Here there is nothing to stop.',
  notNeeded: 'Not needed on this computer: Windows lets the app make real links here, for example in Developer Mode, so it does not write the file again and again.',
  goesOn: 'The app still writes the file of at least one instance again and again. This happens when an instance is on another drive than the folder of the app. Nothing is broken.',
})
