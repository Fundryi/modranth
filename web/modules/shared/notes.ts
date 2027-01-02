import { OPTION_EVENT } from '../../loader/src/api-impl.ts'
import { optionKey } from '../../loader/src/settings.ts'
import { withoutDisabled, type Item } from './content.ts'

export type Notes = Record<string, Record<string, string>>

export const MOD_NOTES = 'mod-notes'
export const NOTES = 'kept.notes'
export const LONGEST_NOTE = 200

export const noteKey = (item: Pick<Item, 'project' | 'file_name'>): string => item.project?.id ?? withoutDisabled(item.file_name)

export const cleanNote = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, LONGEST_NOTE)

export function withNote(all: Notes, instance: string, key: string, note: string): Notes {
  const { [key]: _, ...others } = all[instance] ?? {}
  return { ...all, [instance]: note ? { ...others, [key]: note } : others }
}

export function takeNotesAlong(from: string, to: string): void {
  const key = optionKey(MOD_NOTES, NOTES)
  const all = JSON.parse(localStorage.getItem(key) ?? '{}') as Notes
  const own = all[from]
  if (!own) return
  localStorage.setItem(key, JSON.stringify({ ...all, [to]: own }))
  window.dispatchEvent(new CustomEvent(OPTION_EVENT, { detail: { module: MOD_NOTES, option: NOTES } }))
}
