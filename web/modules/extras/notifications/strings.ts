import { defineTexts, forIntl } from '../../../loader/src/texts.ts'

export const strings = defineTexts('notifications', {
  heading: 'Notifications',
  bell: '{count, plural, =0 {Notifications} other {Notifications, # unread}}',
  loading: 'Loading notifications',
  empty: 'No unread notifications',
  loadFailed: 'Your notifications could not be loaded.',
  refreshFailed: 'The list could not be refreshed.',
  tryAgain: 'Try again',
  showMore: 'Show {count} more',
  markRead: '{count, plural, =1 {Mark as read} other {Mark # as read}}',
  markAllRead: 'Mark all as read',
  markReadFailed: 'Could not mark as read.',
  markAllReadFailed: 'Could not mark all as read.',
  answerOnWebsite: 'Answer on website',
  projectUpdated: '{project} has been updated',
  newVersion: 'A new version is available.',
  newVersions: '{count, plural, one {# new version} other {# new versions}}',
  newVersionsNamed: '{count, plural, one {# new version} other {# new versions}}: {names}',
  newVersionsNamedAndMore: '{count, plural, one {# new version} other {# new versions}}: {names} and {rest} more',
  invited: 'You have been invited to join {target}',
  invitedBy: '{inviter} invited you to join {target}',
  role: 'Role: {role}',
  statusChanged: 'The status of {project} has changed',
  moderatorMessage: 'A moderator sent you a message about {project}',
  moderatorMessageReport: 'A moderator sent you a message about your report',
  readOnWebsite: 'Read it on modrinth.com.',
  reportAbout: 'Your report about {item}',
  serverInvite: 'You have been invited to the server {server}',
  instanceInvite: 'You have been invited to the shared instance {instance}',
  serverInviteAnswer: 'The app asks about this invite in its own message. You can also answer on modrinth.com.',
  instanceInviteAnswer: 'The app asks about this invite in its own message.',
  untitled: 'Notification',
  justNow: 'just now',
})

const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

export function timeAgo(date: string): string {
  const seconds = (Date.parse(date) - Date.now()) / 1000
  if (Number.isNaN(seconds)) return ''
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return new Intl.RelativeTimeFormat(forIntl(), { numeric: 'auto' }).format(Math.round(seconds / size), unit)
  return strings.justNow
}
