import { defineTexts, perLocale } from '../../../loader/src/texts.ts'

export const strings = defineTexts('instance-bin', {
  keep: 'Keep it in the recycle bin',
  keepAll: 'Keep them in the recycle bin',
  counting: 'Looking at the worlds...',
  holds: '{worlds, plural, =0 {No worlds} one {# world} other {# worlds}}, {size} in all',
  linked: 'Its folder is a link to another place. Only the link is deleted, the files stay there.',
  linkedSome: 'The folder of {names} is a link to another place. Only the link is deleted, the files stay there.',
  unfinished: 'The app is still making it, so there is nothing to keep.',
  unfinishedSome: 'Still being made, so not kept: {names}.',
  cannot: 'It cannot go to the recycle bin.',
  canUndo: 'You can undo this',
  goesThere: '{count, plural, one {The instance goes to the recycle bin with everything in it. You can put it back for 14 days.} other {The {count} instances go to the recycle bin with everything in them. You can put them back for 14 days.}}',
  deleted: '{count, plural, one {{name} is in the recycle bin} other {# instances are in the recycle bin}}',
  until: 'You can put {count, plural, one {it} other {them}} back until {date}.',
  untilSized: 'You can put {count, plural, one {it} other {them}} back until {date}. {count, plural, one {It takes} other {They take}} up {size} until then.',
  undo: 'Undo',
  title: 'Recycle bin',
  inBin: '{count, plural, one {# deleted instance in the recycle bin} other {# deleted instances in the recycle bin}}',
  show: 'Show',
  showOf: 'Show the recycle bin',
  list: 'Deleted instances',
  looking: 'Looking into the recycle bin...',
  none: 'The recycle bin is empty.',
  unread: 'The recycle bin could not be read.',
  again: 'Try again',
  dates: 'Deleted {when}, kept until {date}',
  putBack: 'Put back',
  putBackOf: 'Put back {name}',
  remove: 'Delete for good',
  removeOf: 'Delete {name} for good',
  ask: '{worlds, plural, =0 {Delete it for good?} one {Delete it for good, with its world?} other {Delete it for good, with its # worlds?}}',
  askUncounted: 'Delete it for good, with its worlds?',
  empty: 'Empty recycle bin',
  askAll: '{count, plural, one {Delete this instance for good, with its worlds?} other {Delete all # instances for good, with their worlds?}}',
  removeAll: 'Delete all for good',
  cancel: 'Keep',
  making: 'Making {name} again...',
  moving: 'Putting its files back...',
  finishing: 'Reading its mods and settings...',
  removing: 'Deleting...',
  removed: 'It is deleted for good.',
  back: '{name} is back',
  backText: 'With its worlds, mods and settings. Its playtime starts at zero.',
  backCopy: 'With its worlds, mods and settings, as your own copy. It is no longer shared, and its playtime starts at zero.',
  backOwnMods: 'Its mods show as your own now, because its modpack came from a file.',
  backUnshared: 'Not everything it shared with other instances is shared again, see its settings.',
  open: 'Open',
  notBack: '{name} could not be put back',
  stillThere: '{why} It is still in the recycle bin.',
  nothingDeleted: '{why} Nothing was deleted. To delete it without the recycle bin, clear the box in that window.',
  held: '“{name}” in its folder is open in another program. Close it and try again.',
  noRoom: 'It could not be moved ({why}).',
  noAnswer: 'The recycle bin did not work: {why}. If the instance looks empty now, restart the app.',
  busy: 'It is in use right now. Try again in a moment.',
  gone: 'It is no longer in the recycle bin.',
  notMade: 'The app could not make the instance again ({why}).',
  taken: 'There is already a “{name}” in its new folder.',
  stillEmpty: '{why} The new instance is still empty. Put it back again to fill it.',
})

const unit = (name: string, digits: number) => perLocale((locale) => new Intl.NumberFormat(locale, { style: 'unit', unit: name, maximumFractionDigits: digits }))
const gigabytes = unit('gigabyte', 1)
const megabytes = unit('megabyte', 0)
const thisYear = perLocale((locale) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }))
const otherYear = perLocale((locale) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }))

export const sizeOf = (bytes: number): string => (bytes >= 999.5e6 ? gigabytes().format(bytes / 1e9) : megabytes().format(Math.max(1, bytes / 1e6)))

const KEPT_MS = 14 * 24 * 60 * 60 * 1000

export function lastDayOf(at: number): string {
  const end = at + KEPT_MS
  return (new Date(end).getFullYear() === new Date().getFullYear() ? thisYear : otherYear)().format(end)
}
