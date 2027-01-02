import { isOptions, isSame, linesOf, onlyAdds } from './lines.ts'

export interface Version {
  path: string
  mine: string
  at: number
  isYours: boolean
  alsoInPack: boolean
  waits: boolean
  was?: string | null
}

export interface Copy {
  files: Array<{ path: string; mine: string; old: string | null }>
  isWhole: boolean
}

export type Disk = Record<string, string | null>

export interface Entry {
  state: 'ready' | 'back' | 'leaving'
  at: number
  how: 'update' | 'repair' | 'several'
  version: string | null
  yours: number
  maybe: number
  back: number
  waits: boolean
  isPartial: boolean
  failed: string[]
  unsure: string[]
}

export const isLike = (path: string, a: string | null | undefined, b: string | null | undefined): boolean => a === b || (typeof a === 'string' && typeof b === 'string' && isSame(linesOf(path, a), linesOf(path, b)))

export const isTaken = ({ was }: Version): boolean => was !== undefined

export function judge({ files }: Copy, now: Disk, at: number): Version[] {
  return files.flatMap(({ path, mine, old }) => {
    const there = now[path]
    if (isLike(path, there, mine) || isLike(path, old, mine)) return []
    const waits = old !== null && typeof there === 'string' && onlyAdds(linesOf(path, old), linesOf(path, mine))
    return [{ path, mine, at, waits, isYours: old !== null && !waits, alsoInPack: old !== null && typeof there === 'string' && !isLike(path, old, there) }]
  })
}

export const merge = (older: Version[], newer: Version[]): Version[] => [...older.filter((file) => !newer.some(({ path, mine }) => path === file.path && isLike(path, mine, file.mine))), ...newer]

export const needed = (files: Version[], now: Disk): Version[] => files.filter((file) => isTaken(file) || !isLike(file.path, now[file.path], file.mine))

export function unwritten(files: Version[], now: Disk, unsure: string[] = []): Version[] {
  return files.map(({ was, ...file }) => {
    const { path, mine } = file
    const there = now[path]
    const isOpen = there !== undefined && !isLike(path, there, mine) && (unsure.includes(path) || isLike(path, there, was))
    return was === undefined || isOpen ? file : { ...file, was }
  })
}

export const hasPlayed = (played: number, since: number): boolean => played >= Math.floor(since / 1000) * 1000

export const onOffer = (files: Version[], now: Disk, played: number, isShared: boolean): Version[] =>
  needed(files, now).filter((file) => !isTaken(file) && !(file.waits && !hasPlayed(played, file.at)) && !(isShared && isOptions(file.path)))

export function entryOf(entry: Entry, files: Version[], now: Disk, played: number, isShared: boolean, failed: string[] = []): Entry {
  const paths = (some: Version[]) => new Set(some.map(({ path }) => path))
  const open = onOffer(files, now, played, isShared)
  const yours = paths(open.filter(({ isYours }) => isYours)).size
  const taken = files.filter(isTaken)
  const unsure = taken.filter(({ path }) => now[path] === undefined).map(({ path }) => path)
  const back = taken.length - unsure.length
  const waits = files.some((file) => file.waits && !isTaken(file) && !hasPlayed(played, file.at))
  return { ...entry, state: taken.length ? 'back' : 'ready', yours, maybe: paths(open).size - yours, back, waits, failed, unsure }
}
