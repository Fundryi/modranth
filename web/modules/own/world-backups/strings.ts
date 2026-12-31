import { defineTexts, ENGLISH, forIntl, language, perLocale } from '../../../loader/src/texts.ts'
import { daysAgo } from '../../shared/days.ts'

export const strings = defineTexts('world-backups', {
  now: 'Back up now',
  show: 'Show backups',
  line: '{count, plural, one {# backup, {when}} other {# backups, last one {when}}}',
  count: '{count, plural, one {# backup} other {# backups}}',
  backingUp: 'Backing up...',
  bringingBack: 'Bringing a backup back...',
  failedLine: 'Backup did not work',
  title: 'Backups of {world}',
  gone: '{count, plural, one {# backup of a world that is gone} other {# backups of worlds that are gone}}',
  others: '{count, plural, one {# other backup} other {# other backups}}',
  showOthersOf: 'Show the other backups',
  othersTitle: 'Other backups',
  fits: 'It fits {worlds}.',
  perhapsHere: 'Perhaps of a world that is still here.',
  unreadableWorld: 'Its world is here, but the app cannot read it.',
  showGone: 'Show',
  showGoneOf: 'Show backups of worlds that are gone',
  goneTitle: 'Backups of worlds that are gone',
  noneLeft: 'No backups left here.',
  list: 'Backups',
  bringBack: 'Bring it back',
  bringBackOf: 'Bring back the backup: {when}',
  remove: 'Delete',
  removeOf: 'Delete the backup: {when}',
  ask: 'Delete this backup for good?',
  keep: 'Keep',
  looking: 'Looking for backups...',
  none: 'No backups yet.',
  unread: 'The backups could not be read.',
  again: 'Try again',
  comesBack: 'A backup comes back as a new world.',
  staysAsItIs: 'A backup comes back as a new world. {world} stays as it is.',
  fullCopy: 'A backup is a full copy of the world, in the folder "backups" of this instance.',
  otherWork: 'Another world is being copied. Wait until that is done.',
  checkingSpace: 'Checking the free space...',
  copying: 'Backing up {world}. This can take minutes for a big world.',
  checking: 'Checking the backup, {percent}',
  unpacking: 'Bringing it back, {percent}',
  made: 'The backup is done.',
  back: 'It is back as "{world}".',
  removed: 'The backup is deleted.',
  onDay: '{weekday}, {date}',
  ofWorld: '{world}, {when}',
  withTime: '{day}, {time}',
  sized: '{when}, {size}',
  dated: '{date}, {world}',
  inUse: 'This world is open in Minecraft. Close it there first.',
  spaceUnknown: 'The free space could not be checked, so no backup was made. Try again.',
  noSpace: 'Not enough free space: {needs} needed, {free} free. Nothing was changed.',
  missing: 'This backup is no longer there. Nothing was changed.',
  damaged: 'This backup is damaged ({file}). Nothing was changed.',
  noWorld: 'There is no single world in this backup. Nothing was changed.',
  unreadable: 'The world in this backup is damaged (level.dat). Nothing was changed.',
  unsafe: 'This backup holds something that does not belong in a world ({file}). Nothing was changed.',
  stopped: 'It stopped in the middle. No world was changed, try again.',
  unclear: 'It could not be found out if the world is back. Look at your worlds before you try again.',
  failed: 'That did not work: {why}. No world was changed.',
})

const size = (unit: string, digits: number) => perLocale((locale) => new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: digits }))
const megabytes = size('megabyte', 0)
const smallMegabytes = size('megabyte', 1)
const kilobytes = size('kilobyte', 0)
const gigabytes = size('gigabyte', 1)
const thisYear = perLocale((locale) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }))
const otherYear = perLocale((locale) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }))
const shortThisYear = perLocale((locale) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }))
const shortOtherYear = perLocale((locale) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }))
const weekdays = perLocale((locale) => new Intl.DateTimeFormat(locale, { weekday: 'long' }))
const percents = perLocale((locale) => new Intl.NumberFormat(locale, { style: 'percent' }))

export const percent = (part: number): string => percents().format(part)

export function sizeOf(bytes: number): string {
  if (bytes >= 999.5e6) return gigabytes().format(bytes / 1e9)
  if (bytes < 999.5e3) return kilobytes().format(Math.ceil(bytes / 1e3))
  return (bytes < 10e6 ? smallMegabytes() : megabytes()).format(bytes / 1e6)
}

const isThisYear = (at: number) => new Date(at).getFullYear() === new Date().getFullYear()
const dateOf = (at: number): string => (isThisYear(at) ? thisYear : otherYear)().format(at)
export const shortDateOf = (at: number): string => (isThisYear(at) ? shortThisYear : shortOtherYear)().format(at)

export const agoOf = (at: number): string => daysAgo(new Date(at).toISOString())

export function dayOf(at: number): string {
  const now = new Date()
  const midnight = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).getTime()
  if (at < midnight(-1) || at >= midnight(1)) return strings.onDay({ weekday: weekdays().format(at), date: dateOf(at) })
  const day = agoOf(at)
  return day.charAt(0).toLocaleUpperCase(forIntl()) + day.slice(1)
}

export const timeOf = (at: number): string => new Date(at).toLocaleTimeString(language() === ENGLISH ? [] : forIntl(), { hour: '2-digit', minute: '2-digit' })
