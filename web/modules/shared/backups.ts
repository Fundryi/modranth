const NAME = /^(_?)(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)_(.+)\.zip$/i
const RESERVED = /^(.+)_(?: \(\d+\))?$/
const COUNTED = /^(.*) \((\d*)\)$/
const HIGHEST_COUNT = 2 ** 31 - 1
const LONGEST_NAME = 255
const REPLACED = /[/\n\r\t\0\f`?*\\<>|":.]/g

export interface BackupName {
  world: string
  at: number
}

export function readBackupName(file: string): BackupName | null {
  const [, isReserved, ...parts] = NAME.exec(file) ?? []
  const name = parts.pop()
  const world = isReserved ? RESERVED.exec(name ?? '')?.[1] : name
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = parts.map(Number)
  const date = new Date(year, month - 1, day, hour, minute, second)
  const isDate = date.getMonth() === month - 1 && date.getDate() === day && hour < 24 && minute < 60 && second < 60
  return world && isDate ? { world, at: date.getTime() } : null
}

function split(name: string): [base: string, count: number] {
  const [, base = name, digits] = COUNTED.exec(name) ?? []
  const count = Number(digits ?? 0)
  return [base, count > HIGHEST_COUNT ? 0 : count]
}

export function groups<T>(all: readonly T[], keyOf: (one: T) => string): Map<string, T[]> {
  const found = new Map<string, T[]>()
  for (const one of all) {
    const group = found.get(keyOf(one))
    if (group) group.push(one)
    else found.set(keyOf(one), [one])
  }
  return found
}

export const isCut = (file: string): boolean => new TextEncoder().encode(file).length >= LONGEST_NAME - 3

export function ownersOf(files: readonly string[], folders: readonly string[]): Map<string, string[]> {
  const keyOf = (folder: string) => split(folder.replace(REPLACED, '_')).join('\n')
  const exact = groups(folders, keyOf)
  const loose = groups(folders, (folder) => keyOf(folder).toLowerCase())
  const there = new Set(files)
  const find = (file: string): string[] => {
    const world = readBackupName(file)?.world
    if (!world) return []
    const [base, count] = file.startsWith('_') ? [world, 0] : split(world)
    const key = `${base}\n${count}`
    const named = exact.get(key) ?? loose.get(key.toLowerCase()) ?? []
    const before = file.replace(/ \(\d+\)(?=\.\w+$)/, count > 1 ? ` (${count - 1})` : '')
    return count && there.has(before) ? [...new Set([...named, ...find(before)])] : named
  }
  return new Map(files.map((file) => [file, find(file)]))
}

export function folderNamed(name: string, folders: readonly string[]): string | null {
  if (folders.includes(name)) return name
  const alike = folders.filter((folder) => folder.toLowerCase() === name.toLowerCase())
  return alike.length === 1 ? (alike[0] ?? null) : null
}
