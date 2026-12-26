import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('version-check', {
  onlyFor: 'Only for {version}',
  upTo: 'Up to {version}',
  from: 'From {version}',
  notFor: 'Not for {version}',
  misfit: 'Not for this instance',
  onlyForLoaders: 'Only for {loaders}',
  supportsVersions: 'This version supports Minecraft {versions}. The instance runs {runs}.',
  supportsRange: 'This version supports Minecraft {first} to {last}. The instance runs {runs}.',
  supportsLoaders: 'This version supports {loaders}. The instance runs {runs}.',
  updateSupports: 'Supports {version}',
  onlyForNow: 'The version you have now: only for {version}. The new one supports {runs}.',
  upToNow: 'The version you have now: up to {version}. The new one supports {runs}.',
  fromNow: 'The version you have now: from {version}. The new one supports {runs}.',
  notForNow: 'The version you have now: not for {version}. The new one supports {runs}.',
  onlyForLoadersNow: 'The version you have now: only for {loaders}. The new one supports {runs}.',
  disabledWhy: 'Stays disabled after the update. Click to turn it on.',
  turnsOn: 'Turns on',
  turnsOnWhy: 'Is turned on after the update. Click to keep it disabled.',
  turnOnAll: '{count, plural, one {Turn on the disabled project after the update} other {Turn on the # disabled projects after the update}}',
})
