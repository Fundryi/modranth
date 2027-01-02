import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('offline-accounts', {
  add: 'Add offline account',
  offline: 'Offline',
  needsReal: 'Sign in with an account that owns Minecraft first. Then you can add offline accounts next to it.',
  name: 'Name',
  rule: '3 to 16 characters: letters (a to z), digits and _',
  taken: 'This name is already in your list.',
  where: 'For single player, LAN and servers that do not check accounts.',
  single: 'In single player you keep your inventory. Advancements, statistics and pets stay with the account you used before.',
  server: 'On servers and in LAN worlds you are a different player.',
  confirm: 'Add',
  adding: 'Adding...',
  added: '{name} is in your list now. Choose it there when you want to play with it.',
  busy: 'The app is saving something right now. Try again in a moment.',
  unknown: 'Modranth does not know how this version of the app keeps its accounts, so nothing was added.',
  failed: 'The name could not be added. Try again.',
  gone: '{name} is no longer signed in',
  goneWhy: 'The app now plays with the offline account {offline}. Sign in again to play as {name}.',
})
