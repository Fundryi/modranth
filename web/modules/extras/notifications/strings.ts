export const strings = {
  heading: 'Notifications',
  bell: (count: number) => (count ? `Notifications, ${count} unread` : 'Notifications'),
  loading: 'Loading notifications',
  empty: 'No unread notifications',
  loadFailed: 'Your notifications could not be loaded.',
  refreshFailed: 'The list could not be refreshed.',
  tryAgain: 'Try again',
  showMore: (count: number) => `Show ${count} more`,
  markRead: (count: number) => (count > 1 ? `Mark ${count} as read` : 'Mark as read'),
  markAllRead: 'Mark all as read',
  markReadFailed: 'Could not mark as read.',
  markAllReadFailed: 'Could not mark all as read.',
  answerOnWebsite: 'Answer on website',
  projectUpdated: (project: string) => `${project} has been updated`,
  newVersion: 'A new version is available.',
  newVersions: (count: number, names: string[]) => {
    if (!names.length) return `${count} new versions`
    const rest = count - names.length
    return `${count} new versions: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`
  },
  invitedTo: (inviter: string | null, target: string) => (inviter ? `${inviter} invited you to join ${target}` : `You have been invited to join ${target}`),
  role: (role: string) => `Role: ${role}`,
  statusChanged: (project: string) => `The status of ${project} has changed`,
  moderatorMessage: (project: string) => `A moderator sent you a message about ${project}`,
  moderatorMessageReport: 'A moderator sent you a message about your report',
  readOnWebsite: 'Read it on modrinth.com.',
  reportAbout: (item: string) => `Your report about ${item}`,
  serverInvite: (server: string) => `You have been invited to the server ${server}`,
  instanceInvite: (instance: string) => `You have been invited to the shared instance ${instance}`,
  serverInviteAnswer: 'The app asks about this invite in its own message. You can also answer on modrinth.com.',
  instanceInviteAnswer: 'The app asks about this invite in its own message.',
  untitled: 'Notification',
  noPlace: 'title bar has no place for the bell',
}

const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function timeAgo(date: string): string {
  const seconds = (Date.parse(date) - Date.now()) / 1000
  if (Number.isNaN(seconds)) return ''
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  return 'just now'
}
