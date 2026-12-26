import { defineTexts, forIntl } from '../../../loader/src/texts.ts'

export const strings = defineTexts('changelog-tab', {
  tab: 'Changelog',
  onlyFitting: 'Only versions that fit {instance}.',
  noneFits: 'No version fits {instance}.',
  allShown: 'All versions, also those that do not fit {instance}.',
  showAll: 'Show all versions',
  showFitting: 'Show only fitting ones',
  range: '{first} to {last}',
  noText: 'No changelog for this version.',
  noVersions: 'This project has no versions.',
  loading: 'Loading changelogs…',
  failed: 'The changelogs could not be loaded. Check your internet connection.',
  again: 'Try again',
  more: 'Show more',
})

export const day = (date: string): string => new Intl.DateTimeFormat(forIntl(), { dateStyle: 'long' }).format(new Date(date))
