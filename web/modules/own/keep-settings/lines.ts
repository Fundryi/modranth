export interface Difference {
  under: string | null
  mine: string[]
  now: string[]
}

const TEXT = /\.(?:json5?|jsonc|toml|cfg|properties|txt|ini|conf|config|ya?ml|hjson|snbt|xml|options)$/i
const NO_SETTINGS = /^\.|^command_history\.txt$|^(?:mods|resourcepacks|datapacks|saves|scripts|logs|crash-reports|backups)\/|^kubejs\/(?!config\/)|^[^/]*cache[^/]*\//i
const LONG_NUMBER = /\d{16}/
const STATE_OF_THE_GAME = /^(?:version|lastServer|joinedFirstServer|skipMultiplayerWarning|tutorialStep|hideBundleTutorial|onboardAccessibility):/
const MOST_COMPARED = 4_000_000

export const isSettings = (path: string): boolean => TEXT.test(path) && !NO_SETTINGS.test(path)

export const isOptions = (path: string): boolean => path.toLowerCase() === 'options.txt'

function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, inside]) => [key, sorted(inside)]))
}

function tidyJson(text: string): string | null {
  if (LONG_NUMBER.test(text)) return null
  try {
    return JSON.stringify(sorted(JSON.parse(text)), null, 2).replace(/,$/gm, '')
  } catch {
    return null
  }
}

export function linesOf(path: string, bytes: Uint8Array): string[] {
  const text = decode(bytes)
  const lines = ((/\.json[5c]?$/i.test(path) ? tidyJson(text) : null) ?? text).split(/\r\n|\r|\n/).map((line) => line.trimEnd())
  const isNote = /\.properties$/i.test(path) ? (line: string) => /^\s*[#!]/.test(line) : isOptions(path) ? (line: string) => STATE_OF_THE_GAME.test(line) : () => false
  return lines.filter((line) => line && !isNote(line))
}

export const isSame = (a: ArrayLike<unknown>, b: ArrayLike<unknown>): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export const isLike = (path: string, a: Uint8Array | null, b: Uint8Array | null): boolean => (a && b ? isSame(a, b) || isSame(linesOf(path, a), linesOf(path, b)) : a === b)

export function onlyAdds(before: string[], after: string[]): boolean {
  let at = 0
  for (const line of after) if (line === before[at]) at++
  return at === before.length && after.length > before.length
}

const indent = (line: string) => line.length - line.trimStart().length

function under(lines: string[], at: number): string | null {
  const depth = indent(lines[at] ?? lines[at - 1] ?? '')
  for (let i = at - 1; i >= 0; i--) {
    const line = lines[i] ?? ''
    if (/^\s*\[[^\]]+\]+\s*$/.test(line)) return line.trim()
    if (depth && indent(line) < depth && /[{[:(]$/.test(line)) return line.trim().replace(/[\s{[:(]+$/, '').replace(/^"(.*)"$/, '$1') || null
  }
  return null
}

export function compare(mine: string[], now: string[]): Difference[] {
  let start = 0
  while (start < mine.length && start < now.length && mine[start] === now[start]) start++
  let [endMine, endNow] = [mine.length, now.length]
  while (endMine > start && endNow > start && mine[endMine - 1] === now[endNow - 1]) {
    endMine--
    endNow--
  }
  const [rows, columns] = [endMine - start, endNow - start]
  if (!rows && !columns) return []
  const make = (a: number, b: number, c: number, d: number): Difference => ({ under: a < b ? under(mine, a) : under(now, c), mine: mine.slice(a, b), now: now.slice(c, d) })
  if (!rows || !columns || rows * columns > MOST_COMPARED) return [make(start, endMine, start, endNow)]

  const width = columns + 1
  const common = new Uint16Array((rows + 1) * width)
  const at = (i: number, j: number) => common[i * width + j] ?? 0
  for (let i = rows - 1; i >= 0; i--) for (let j = columns - 1; j >= 0; j--) common[i * width + j] = mine[start + i] === now[start + j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))
  const found: Difference[] = []
  let [i, j] = [0, 0]
  while (i < rows || j < columns) {
    const [fromMine, fromNow] = [i, j]
    while ((i < rows || j < columns) && !(i < rows && j < columns && mine[start + i] === now[start + j])) {
      if (j >= columns || (i < rows && at(i + 1, j) >= at(i, j + 1))) i++
      else j++
    }
    found.push(make(start + fromMine, start + i, start + fromNow, start + j))
    while (i < rows && j < columns && mine[start + i] === now[start + j]) {
      i++
      j++
    }
  }
  return found
}

export const countOf = (differences: Difference[]): number => differences.reduce((sum, { mine, now }) => sum + Math.max(mine.length, now.length), 0)
