import { defineTexts, ENGLISH, forIntl, language, type Values } from '../../../loader/src/texts.ts'
import type { State } from './history.ts'

export const strings = defineTexts('update-history', {
  title: 'History of updates',
  history: 'History',
  historyTip: 'History: see what was updated and undo it',
  when: '{day, select, today {Today at {time}} yesterday {Yesterday at {time}} other {On {date} at {time}}}',
  updated: '{count, plural, one {# project} other {# projects}} updated',
  areBack: '{count, plural, one {# project is back} other {# projects are back}}',
  happenedWhen: '{day, select, today {{happened}, today at {time}} yesterday {{happened}, yesterday at {time}} other {{happened}, on {date} at {time}}}',
  whatChanged: 'What changed',
  undo: 'Undo',
  undoProject: 'Undo, put {project} back to {version}',
  undoUpdate: 'Undo this update',
  undoUpdateWhen: '{day, select, today {Undo this update, today at {time}} yesterday {Undo this update, yesterday at {time}} other {Undo this update, on {date} at {time}}}',
  checking: 'Checking if the old versions still exist...',
  offline: 'Modrinth could not be reached. Try again later.',
  playing: 'The game is running. Close it first.',
  busy: 'The instance is being changed right now. Try again when that is done.',
  nothing: 'Nothing here can be undone. The list says why.',
  noneLeft: 'The old version no longer exists on Modrinth: {projects}.',
  ask: 'Put {count, plural, one {# project} other {# projects}} back to their old versions?',
  askOne: 'Put {project} back to {version}?',
  worlds: 'Worlds and settings stay as they are now. Make a backup of worlds you played since then.',
  staysOut: 'No longer on Modrinth, stays as it is: {projects}.',
  running: 'Undoing...',
  done: '{count, plural, one {# project is back.} other {# projects are back.}}',
  partly: '{done} of {all} are back, these are not: {projects}.',
  failed: 'That did not work. No version came back.',
})

export const states = defineTexts('update-history.state', {
  back: 'Already back',
  gone: 'No longer installed',
  twice: 'Installed twice',
  frozen: 'Frozen',
  fixed: 'Cannot be changed here',
} satisfies Record<Exclude<State, 'can'>, string>)

export function moment(at: number): Values {
  const day = (time: number) => new Date(time).setHours(0, 0, 0, 0)
  const today = day(Date.now())
  return {
    day: day(at) === today ? 'today' : day(at) === day(today - 1) ? 'yesterday' : 'other',
    date: new Date(at).toLocaleDateString(forIntl(), { day: 'numeric', month: 'long' }),
    time: new Date(at).toLocaleTimeString(language() === ENGLISH ? [] : forIntl(), { hour: '2-digit', minute: '2-digit' }),
  }
}
