const NAME = /^(_?)(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)_(.+)\1\.zip$/i
const REPLACED = /[/\n\r\t\0\f`?*\\<>|":.]/g

export interface BackupName {
  world: string
  at: number
}

export function readBackupName(file: string): BackupName | null {
  const [, , ...parts] = NAME.exec(file) ?? []
  const world = parts.pop()
  if (!world) return null
  const [year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0] = parts.map(Number)
  return { world, at: new Date(year, month - 1, day, hour, minute, second).getTime() }
}

export const nameInBackups = (folder: string): string => folder.replace(REPLACED, '_').toLowerCase()
