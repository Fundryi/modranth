export interface PackList {
  entries: string[]
  start: number
  end: number
  guessed: boolean
}

const FIRST = 'resourcePacks'
const SECOND = 'incompatibleResourcePacks'
const BASE = 'vanilla'
const FOLDER = 'file/'
const WITHOUT_LIST = /^(?:[a-z]|1\.[0-6](?!\d)|1[0-3]w)/i
const WITHOUT_FOLDER = /^1\.(?:[7-9]|1[0-2])(?!\d)/

export const hasPackList = (gameVersion: string): boolean => !WITHOUT_LIST.test(gameVersion)

export const toBinary = (bytes: Uint8Array): string => {
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return text
}
export const fromBinary = (text: string): Uint8Array => Uint8Array.from(text, (letter) => letter.charCodeAt(0))

export const escapeRest = (text: string): string => text.replace(/[^\x20-\x7e]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`)

const isForeign = (text: string) => /[^\x20-\x7e]/.test(text)

export function decode(raw: string): { text: string; guessed: boolean } {
  const bytes = fromBinary(raw)
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), guessed: false }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), guessed: true }
  }
}

function readList(file: string, key: string): PackList | null {
  if (/^(?:\xff\xfe|\xfe\xff)/.test(file)) throw new Error('options.txt has an encoding that is not known')
  const found = [...file.matchAll(new RegExp(`(^|\\n)${key}:([^\\r\\n]*)`, 'g'))].at(-1)
  if (!found) return null
  const raw = found[2] ?? ''
  const end = found.index + found[0].length
  const { text, guessed } = decode(raw)
  const entries: unknown = JSON.parse(text)
  if (!Array.isArray(entries) || !entries.every((entry) => typeof entry === 'string')) throw new Error(`${key} is not a list`)
  return { entries, start: end - raw.length, end, guessed }
}

export const readPackList = (file: string): PackList | null => readList(file, FIRST)

export const readForeign = (file: string): string[] => (readList(file, SECOND)?.entries ?? []).map(packName)

const TEXTS = /"(?:[^"\\]|\\.)*"/g

const written = (entries: string[]) => escapeRest(JSON.stringify(entries))

export const writePackList = (file: string, { start, end }: PackList, entries: string[]): string => file.slice(0, start) + written(entries) + file.slice(end)

export function markForeign(file: string, wanted: ReadonlyMap<string, boolean>): string {
  const list = readList(file, SECOND)
  const entries = list?.entries ?? []
  const more = [...wanted].flatMap(([entry, isForeign]) => (isForeign && !entries.includes(entry) ? [entry] : []))
  if (!list) {
    const first = readPackList(file)
    if (!more.length || !first) return file
    return `${file.slice(0, first.end)}${/\r?\n/.exec(file)?.[0] ?? '\n'}${SECOND}:${written(more)}${file.slice(first.end)}`
  }
  if (entries.some((entry) => wanted.get(entry) === false)) {
    const others = (file.slice(list.start, list.end).match(TEXTS) ?? []).filter((_, i) => wanted.get(entries[i] ?? '') !== false)
    return `${file.slice(0, list.start)}[${[...others, ...more.map((entry) => escapeRest(JSON.stringify(entry)))].join(',')}]${file.slice(list.end)}`
  }
  if (!more.length) return file
  const at = file.lastIndexOf(']', list.end - 1)
  return `${file.slice(0, at)}${entries.length ? ',' : ''}${written(more).slice(1, -1)}${file.slice(at)}`
}

export const packName = (entry: string): string => (entry.startsWith(FOLDER) ? entry.slice(FOLDER.length) : entry)

export const isPack = (entry: string): boolean => entry.startsWith(FOLDER)

export const isUnclear = ({ entries, guessed }: PackList, known: ReadonlySet<string>): boolean => guessed && entries.some((entry) => isForeign(entry) && !known.has(packName(entry)))

export const spellPack = (name: string, gameVersion: string): string => (WITHOUT_FOLDER.test(gameVersion) ? name : FOLDER + name)

export function arrange(entries: readonly string[], strongestFirst: readonly string[], gameVersion: string): string[] {
  const wanted = [...strongestFirst].reverse()
  const mine = new Set(wanted)
  const spelled = new Map<string, string>()
  for (const entry of entries) if (mine.has(packName(entry)) && !spelled.has(packName(entry))) spelled.set(packName(entry), entry)
  const before = wanted.filter((name) => spelled.has(name))
  const spell = (name: string) => spelled.get(name) ?? spellPack(name, gameVersion)

  let next = 0
  const result = entries.flatMap((entry) => {
    if (!mine.has(packName(entry))) return [entry]
    const name = before[next++]
    return name === undefined ? [] : [spell(name)]
  })
  wanted.forEach((name, i) => {
    if (spelled.has(name)) return
    const below = wanted[i - 1]
    const [above] = before
    const at = below !== undefined ? result.indexOf(spell(below)) + 1 : above !== undefined ? result.indexOf(spell(above)) : result.length
    result.splice(at, 0, spell(name))
  })
  const base = result.indexOf(BASE)
  if (base > 0 && result.slice(0, base).some((entry) => mine.has(packName(entry)))) {
    result.splice(base, 1)
    result.unshift(BASE)
  }
  return result
}
