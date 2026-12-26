import { defineTexts, forIntl, listed } from '../../../loader/src/texts.ts'

const MOST_NAMES = 6

export const strings = defineTexts('libraries', {
  neededBy: 'Needed by {count, plural, one {# mod} other {# mods}}',
  neededByNames: 'Needed by {count, plural, one {# mod} other {# mods}}: {names}',
  neededByOff: '{count, plural, one {Needed by # mod, which is off: {names}} other {Needed by # mods, which are off: {names}}}',
  nameOff: '{name} (off)',
  moreNames: '{count} more',
  count: '{count, plural, one {# library} other {# libraries}}',
  leftOver: '{count, plural, one {{libraries} may be left over. None of your mods needs it.} other {{libraries} may be left over. None of your mods needs them.}}',
  show: '{count, plural, one {Show it} other {Show them}}',
  title: 'Libraries that may be left over',
  intro: 'No mod in this instance says that it needs these. Keep what you added on purpose.',
  unclearOne: 'Modrinth does not know what {file} needs. It may need a library from this list.',
  unclear: 'Modrinth does not know what these need: {files}. They may need a library from this list.',
  turnOffFirst: 'First turn them off. Delete once the game runs.',
  allOff: 'These are off. Start the game once. If all is well, delete them.',
  delete: 'Delete',
  ask: 'Delete {count, plural, one {# library} other {# libraries}} from this instance?',
  stillNeeded: 'Still needed by {mods}.',
  kilobytes: '{size} KB',
  megabytes: '{size} MB',
})

export const names = (all: string[]): string => (all.length > MOST_NAMES ? listed([...all.slice(0, MOST_NAMES), strings.moreNames({ count: all.length - MOST_NAMES })]) : listed(all))

export const unclearText = (files: string[]): string => (files.length === 1 ? strings.unclearOne({ file: files[0] ?? '' }) : strings.unclear({ files: names(files) }))

export const sizeText = (bytes: number): string =>
  bytes < 1e6 ? strings.kilobytes({ size: Math.max(1, Math.round(bytes / 1e3)) }) : strings.megabytes({ size: new Intl.NumberFormat(forIntl(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / 1e6) })
