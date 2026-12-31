export type Fit = 'fits' | 'older' | 'newer' | 'other'

interface Format {
  major: number
  minor: number
}

type Read = (from: number, to: number) => Promise<Uint8Array>

const GAME: Array<[from: string, major: number, minor?: number]> = [
  ['1.6', 1], ['1.9', 2], ['1.11', 3], ['1.13', 4], ['1.15', 5], ['1.16.2', 6], ['1.17', 7], ['1.18', 8], ['1.19', 9], ['1.19.3', 12], ['1.19.4', 13], ['1.20', 15], ['1.20.2', 18], ['1.20.3', 22],
  ['1.20.5', 32], ['1.21', 34], ['1.21.2', 42], ['1.21.4', 46], ['1.21.5', 55], ['1.21.6', 63], ['1.21.7', 64], ['1.21.9', 69], ['1.21.11', 75], ['26.1', 84], ['26.2', 88], ['26.3', 97, 1], ['26.4', 104],
]
const UNKNOWN_FROM = '26.5'
const RANGES_FROM = 16
const LAST_OLD = 64
const OLDEST_IN_RANGE = 15
const TAIL = 65557
const LONGEST_LIST = 8 * 1024 * 1024
const LONGEST_FILE = 256 * 1024
const HEADER_SPARE = 1024

const numbers = (version: string) => version.split('.').map(Number)

function isBefore(one: string, other: string): boolean {
  const [a, b] = [numbers(one), numbers(other)]
  const at = [0, 1, 2].find((i) => (a[i] ?? 0) !== (b[i] ?? 0))
  return at !== undefined && (a[at] ?? 0) < (b[at] ?? 0)
}

export function gameFormat(version: string): Format | null {
  if (!/^\d+(?:\.\d+){1,2}$/.test(version) || !isBefore(version, UNKNOWN_FROM)) return null
  const found = GAME.filter(([from]) => !isBefore(version, from)).at(-1)
  return found ? { major: found[1], minor: found[2] ?? 0 } : null
}

export const knowsSecondList = (version: string): boolean => !/^1\.(?:7|8(?:\.[1-7])?(?!\.?\d))(?!\d)|^14w/.test(version)

const whole = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : undefined)

function bound(value: unknown, usual: number): Format | null {
  const parts = Array.isArray(value) ? value : [value]
  const [major, minor] = parts.map(whole)
  return major === undefined || (parts.length > 1 && minor === undefined) ? null : { major, minor: minor ?? usual }
}

function range(value: unknown): [number, number] | null {
  const { min_inclusive, max_inclusive } = (value ?? {}) as { min_inclusive?: unknown; max_inclusive?: unknown }
  const ends = Array.isArray(value) ? value : typeof value === 'number' ? [value, value] : [min_inclusive, max_inclusive]
  const [min, max] = ends.map(whole)
  return ends.length === 2 && min !== undefined && max !== undefined && min <= max ? [min, max] : null
}

const isLess = (one: Format, other: Format) => one.major < other.major || (one.major === other.major && one.minor < other.minor)

function newRange(pack: Record<string, unknown>): [Format, Format] | null {
  const format = whole(pack.pack_format)
  const given = pack.supported_formats === undefined ? undefined : range(pack.supported_formats)
  if (given === null || (pack.pack_format !== undefined && format === undefined)) return null
  const holds = (from: number, to: number) => format !== undefined && format >= Math.max(from, OLDEST_IN_RANGE) && format <= to
  if (pack.min_format !== undefined || pack.max_format !== undefined) {
    const [min, max] = [bound(pack.min_format, 0), bound(pack.max_format, Infinity)]
    if (!min || !max || isLess(max, min)) return null
    const isValid = min.major > LAST_OLD ? !given && (format === undefined || holds(min.major, max.major)) : given?.[0] === min.major && (given[1] === max.major || given[1] === LAST_OLD) && holds(min.major, max.major)
    return isValid ? [min, max] : null
  }
  const [from, to] = given ?? [format, format]
  if (from === undefined || to === undefined || to > LAST_OLD || (given && !holds(from, to))) return null
  return [
    { major: from, minor: 0 },
    { major: to, minor: 0 },
  ]
}

function oldRange(pack: Record<string, unknown>, game: Format): [Format, Format] | null {
  const format = whole(pack.pack_format)
  if (format === undefined) return null
  const given = game.major >= RANGES_FROM ? range(pack.supported_formats) : null
  const [from, to] = given && given[0] <= format && format <= given[1] ? given : [format, format]
  return [
    { major: from, minor: 0 },
    { major: to, minor: 0 },
  ]
}

export function fitOf(meta: unknown, game: Format): Fit {
  const pack = (meta as { pack?: Record<string, unknown> } | null)?.pack
  const found = pack && (game.major > LAST_OLD ? newRange(pack) : oldRange(pack, game))
  if (!found) return 'other'
  const [min, max] = found
  return isLess(max, game) ? 'older' : isLess(game, min) ? 'newer' : 'fits'
}

export function fitByVersions(listed: readonly string[], game: string, newestFirst: readonly string[]): Fit | null {
  if (listed.includes(game)) return 'fits'
  const own = newestFirst.indexOf(game)
  const places = listed.map((version) => newestFirst.indexOf(version)).filter((at) => at >= 0)
  if (own < 0 || !places.length) return null
  return places.every((at) => at > own) ? 'older' : places.every((at) => at < own) ? 'newer' : null
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function readMeta(size: number, read: Read): Promise<unknown> {
  const from = Math.max(0, size - TAIL)
  const tail = await read(from, size)
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  let end = tail.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('not a zip')
  const length = view.getUint32(end + 12, true)
  const start = view.getUint32(end + 16, true)
  if (length > LONGEST_LIST || start + length > size) throw new Error('the list of files is not where it should be')
  const list = start >= from ? tail.subarray(start - from, start - from + length) : await read(start, start + length)
  const entries = new DataView(list.buffer, list.byteOffset, list.byteLength)
  for (let at = 0; at + 46 <= list.length && entries.getUint32(at, true) === 0x02014b50; ) {
    const name = entries.getUint16(at + 28, true)
    if (new TextDecoder().decode(list.subarray(at + 46, at + 46 + name)) === 'pack.mcmeta') {
      const packed = entries.getUint32(at + 20, true)
      const offset = entries.getUint32(at + 42, true)
      if (packed > LONGEST_FILE) throw new Error('pack.mcmeta is too large')
      const part = await read(offset, Math.min(size, offset + 30 + name + HEADER_SPARE + packed))
      const header = new DataView(part.buffer, part.byteOffset, part.byteLength)
      const data = 30 + header.getUint16(26, true) + header.getUint16(28, true)
      const raw = data + packed > part.length ? await read(offset + data, offset + data + packed) : part.subarray(data, data + packed)
      return JSON.parse(new TextDecoder().decode(entries.getUint16(at + 10, true) ? await inflate(raw) : raw).replace(/[\x00-\x1f]/g, ' '))
    }
    at += 46 + name + entries.getUint16(at + 30, true) + entries.getUint16(at + 32, true)
  }
  throw new Error('no pack.mcmeta')
}
