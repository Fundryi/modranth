import { OPTION_EVENT } from '../loader/src/api-impl.ts'
import { cleanNote, LONGEST_NOTE, MOD_NOTES, noteKey, NOTES, withNote, type Notes } from '../modules/shared/notes.ts'
import { Refusal, type Args } from './api.ts'
import { keep, readStored, type App } from './app.ts'
import { ensureInTime } from './guards.ts'
import type { AppInstance, Listed } from './instances.ts'
import { changeValue, noteFor } from './kept.ts'
import { REPLACED } from './secrets.ts'

export const NOTE = 'note:'

const readNotes = (app: App): Notes => readStored<Notes>(app.store, MOD_NOTES, NOTES) ?? {}

export const noteOf = (app: App, id: string, item: Pick<Listed, 'project' | 'file_name'>): string | null => readNotes(app)[id]?.[noteKey(item)] ?? null

export function readNote(text: unknown): string | null {
  if (typeof text !== 'string') throw new Refusal('BAD_REQUEST', '"text" is the note, or empty to remove it.')
  if (REPLACED.test(text)) throw new Refusal('REFUSED', 'This holds something private that was replaced before you saw it. Write the note without it.')
  const note = cleanNote(text)
  if (note.length < text.trim().replace(/\s+/g, ' ').length) throw new Refusal('BAD_REQUEST', `A note has at most ${LONGEST_NOTE} characters.`)
  return note || null
}

export const readNoteValue = (app: App, id: string, key: string): string | null => readNotes(app)[id]?.[key.slice(NOTE.length)] ?? null

export const changeNoteValue = (app: App, instance: AppInstance, key: string, now: string | null, next: string | null, args: Args): Promise<void> =>
  changeValue(app, instance, key, now, next, async (note) => {
    ensureInTime(args)
    if (args.until !== Infinity) app.consent.ensureStillMay(args)
    noteFor(args, note)
    if (!keep(app.store, MOD_NOTES, NOTES, withNote(readNotes(app), instance.id, key.slice(NOTE.length), next ?? ''))) throw new Refusal('APP_ERROR', 'The note could not be saved.')
    app.win.dispatchEvent(new CustomEvent(OPTION_EVENT, { detail: { module: MOD_NOTES, option: NOTES } }))
  }, async () => readNoteValue(app, instance.id, key))

export const changeNote = (app: App, instance: AppInstance, item: Pick<Listed, 'project' | 'file_name'>, next: string | null, args: Args): Promise<void> =>
  changeNoteValue(app, instance, NOTE + noteKey(item), noteOf(app, instance.id, item), next, args)
