import type { Item } from './content.ts'

export type Notes = Record<string, Record<string, string>>

export const MOD_NOTES = 'mod-notes'
export const NOTES = 'kept.notes'
export const LONGEST_NOTE = 200

const fileOf = (path: string) => path.replace(/\.disabled$/, '')

export const noteKey = (item: Pick<Item, 'project' | 'file_name'>): string => item.project?.id ?? fileOf(item.file_name)

export const cleanNote = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, LONGEST_NOTE)

export function withNote(all: Notes, instance: string, key: string, note: string): Notes {
  const { [key]: _, ...others } = all[instance] ?? {}
  return { ...all, [instance]: note ? { ...others, [key]: note } : others }
}
