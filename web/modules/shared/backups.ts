const NAME = /^(_?)(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)_(.+)\.zip$/i
const RESERVED = /^(.+)_(?: \(\d+\))?$/
const COUNTED = /^(.*) \((\d*)\)$/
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
  const [, base = name, count] = COUNTED.exec(name) ?? []
  return [base, Number(count ?? 0)]
}

export function ownersOf(files: readonly string[], folders: readonly string[]): Map<string, string> {
  const exact = new Map<string, string | null>()
  const loose = new Map<string, string | null>()
  for (const folder of folders) {
    const key = split(folder.replace(REPLACED, '_')).join('\n')
    exact.set(key, exact.has(key) ? null : folder)
    loose.set(key.toLowerCase(), loose.has(key.toLowerCase()) ? null : folder)
  }
  const there = new Set(files)
  const find = (file: string): string | null | undefined => {
    const world = readBackupName(file)?.world
    if (!world) return null
    const [base, count] = file.startsWith('_') ? [world, 0] : split(world)
    const key = `${base}\n${count}`
    const owner = exact.get(key) ?? loose.get(key.toLowerCase())
    if (owner !== undefined || !count) return owner
    const before = file.replace(/ \(\d+\)(?=\.\w+$)/, count > 1 ? ` (${count - 1})` : '')
    return there.has(before) ? find(before) : undefined
  }
  return new Map(files.flatMap((file) => {
    const owner = find(file)
    return owner ? [[file, owner]] : []
  }))
}
