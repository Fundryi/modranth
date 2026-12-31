export interface PackList {
  entries: string[]
  start: number
  end: number
  guessed: boolean
}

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

function decode(raw: string): { text: string; guessed: boolean } {
  const bytes = fromBinary(raw)
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), guessed: false }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), guessed: true }
  }
}

export function readPackList(file: string): PackList | null {
  if (/^(?:\xff\xfe|\xfe\xff)/.test(file)) throw new Error('options.txt has an encoding that is not known')
  const found = [...file.matchAll(/(^|\n)resourcePacks:([^\r\n]*)/g)].at(-1)
  if (!found) return null
  const raw = found[2] ?? ''
  const end = found.index + found[0].length
  const { text, guessed } = decode(raw)
  const entries: unknown = JSON.parse(text)
  if (!Array.isArray(entries) || !entries.every((entry) => typeof entry === 'string')) throw new Error('resourcePacks is not a list')
  return { entries, start: end - raw.length, end, guessed }
}

export const writePackList = (file: string, { start, end }: PackList, entries: string[]): string => file.slice(0, start) + escapeRest(JSON.stringify(entries)) + file.slice(end)

export const packName = (entry: string): string => (entry.startsWith(FOLDER) ? entry.slice(FOLDER.length) : entry)

export const isPack = (entry: string): boolean => entry.startsWith(FOLDER)

export const isUnclear = ({ entries, guessed }: PackList, known: ReadonlySet<string>): boolean => guessed && entries.some((entry) => isForeign(entry) && !known.has(packName(entry)))

export function arrange(entries: readonly string[], strongestFirst: readonly string[], gameVersion: string): string[] {
  const wanted = [...strongestFirst].reverse()
  const mine = new Set(wanted)
  const spelled = new Map<string, string>()
  for (const entry of entries) if (mine.has(packName(entry)) && !spelled.has(packName(entry))) spelled.set(packName(entry), entry)
  const before = wanted.filter((name) => spelled.has(name))
  const spell = (name: string) => spelled.get(name) ?? (WITHOUT_FOLDER.test(gameVersion) ? name : FOLDER + name)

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
