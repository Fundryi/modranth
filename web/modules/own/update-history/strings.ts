import type { State } from './history.ts'

const projects = (count: number) => (count === 1 ? '1 project' : `${count} projects`)

const moment = (at: number): string => {
  const day = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const today = day(Date.now())
  const time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (day(at) === today) return `today at ${time}`
  if (day(at) === day(today - 1)) return `yesterday at ${time}`
  return `on ${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} at ${time}`
}

export const strings = {
  title: 'History of updates',
  history: 'History',
  historyWhy: 'See what was updated and undo it',
  moment,
  heading: (at: number) => moment(at).replace(/^./, (first) => first.toUpperCase()),
  happened: (count: number, back = false) => (back ? `${projects(count)} ${count === 1 ? 'is' : 'are'} back` : `${projects(count)} updated`),
  whatChanged: 'What changed',
  undo: 'Undo',
  undoFor: (title: string, version: string) => `Undo, put ${title} back to ${version}`,
  undoAll: 'Undo this update',
  close: 'Close',
  cancel: 'Cancel',
  states: {
    back: 'Already back',
    gone: 'No longer installed',
    twice: 'Installed twice',
    frozen: 'Frozen',
    fixed: 'Cannot be changed here',
  } satisfies Record<Exclude<State, 'can'>, string>,
  checking: 'Checking if the old versions still exist...',
  offline: 'Modrinth could not be reached. Try again later.',
  playing: 'The game is running. Close it first.',
  busy: 'The instance is being changed right now. Try again when that is done.',
  nothing: 'Nothing here can be undone. The list says why.',
  noneLeft: (names: string[]) => `The old version no longer exists on Modrinth: ${names.join(', ')}.`,
  ask: (count: number) => `Put ${projects(count)} back to their old versions?`,
  askOne: (title: string, version: string) => `Put ${title} back to ${version}?`,
  worlds: 'Worlds and settings stay as they are now. Make a backup of worlds you played since then.',
  staysOut: (names: string[]) => `No longer on Modrinth, stays as it is: ${names.join(', ')}.`,
  running: 'Undoing...',
  done: (count: number) => `${projects(count)} ${count === 1 ? 'is' : 'are'} back.`,
  partly: (done: number, all: number, names: string[]) => `${done} of ${all} are back, these are not: ${names.join(', ')}.`,
  failed: 'That did not work. No version came back.',
}
