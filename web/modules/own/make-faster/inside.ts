export interface Inside {
  id: string
  ids: string[]
  version: string
  loader: Range[]
  needs: string[]
  breaks: Record<string, Range[]>
}

export type Range = string

interface FabricMod {
  id?: string
  version?: string
  provides?: string[]
  depends?: Record<string, string | string[]>
  breaks?: Record<string, string | string[]>
}

const LISTS = ['fabric.mod.json', 'quilt.mod.json', 'META-INF/neoforge.mods.toml', 'META-INF/mods.toml', 'META-INF/MANIFEST.MF']
const LOADERS = ['fabricloader', 'neoforge', 'forge']
const GAME = [...LOADERS, 'minecraft', 'java']
const NUMBERS = /\d+(?:\.\d+)*/

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<string> {
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
}

async function readLists(bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = new TextDecoder()
  const found = new Map<string, string>()
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('not a zip file')
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0 && view.getUint32(at, true) === 0x02014b50; left--) {
    const [method, size, nameLength] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true)]
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    if (LISTS.includes(name)) {
      const local = view.getUint32(at + 42, true)
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const data = bytes.slice(start, start + size)
      found.set(name, method === 0 ? text.decode(data) : await inflate(data))
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return found
}

const rangesOf = (value: string | string[] | undefined): Range[] => (value === undefined ? [] : [value].flat().map(String))

export function readFabric(text: string): Inside {
  const mod = JSON.parse(text.replace(/[\r\n\t]/g, ' ')) as FabricMod
  return {
    id: mod.id ?? '',
    ids: [mod.id ?? '', ...(mod.provides ?? [])],
    version: mod.version ?? '',
    loader: rangesOf(mod.depends?.fabricloader),
    needs: Object.keys(mod.depends ?? {}).filter((id) => !GAME.includes(id)),
    breaks: Object.fromEntries(Object.entries(mod.breaks ?? {}).map(([id, value]) => [id, rangesOf(value)])),
  }
}

export function readToml(text: string, jarVersion = ''): Inside {
  const tables = text.split(/^[ \t]*(?=\[)/m).filter((part) => part.startsWith('[[')).map((part) => {
    const name = part.slice(2, part.indexOf(']]')).trim()
    const values = [...part.matchAll(/^[ \t]*(\w+)[ \t]*=[ \t]*(?:"([^"\n]*)"|'([^'\n]*)'|(\w+))/gm)].map(([, key, double, single, bare]) => [key ?? '', double ?? single ?? bare ?? ''])
    const provided = [...(/^[ \t]*provides[ \t]*=[ \t]*\[([^\]]*)\]/m.exec(part)?.[1] ?? '').matchAll(/["']([^"']+)["']/g)].map(([, id]) => id ?? '')
    return { name, values: Object.fromEntries(values) as Record<string, string | undefined>, provided }
  })
  const mods = tables.filter(({ name }) => name === 'mods')
  const own = mods[0]?.values
  const needs = tables.filter(({ name }) => name.startsWith('dependencies')).map(({ values }) => values)
  const stated = own?.version ?? ''
  const isRequired = ({ mandatory, type }: Record<string, string | undefined>) => mandatory !== 'false' && (type ?? 'required') === 'required'
  return {
    id: own?.modId ?? '',
    ids: mods.flatMap(({ values, provided }) => [values.modId ?? '', ...provided]),
    version: stated.includes('${') ? jarVersion : stated,
    loader: needs.filter(isRequired).flatMap(({ modId, versionRange }) => (LOADERS.includes(modId ?? '') && versionRange ? [versionRange] : [])),
    needs: needs.filter(isRequired).flatMap(({ modId }) => (modId && !GAME.includes(modId) ? [modId] : [])),
    breaks: Object.fromEntries(needs.flatMap(({ modId, versionRange, type }) => (modId && type === 'incompatible' ? [[modId, [versionRange || '*']]] : []))),
  }
}

export async function readMod(bytes: Uint8Array<ArrayBuffer>, loader: string): Promise<Inside | null> {
  const lists = await readLists(bytes)
  const fabric = lists.get('fabric.mod.json')
  if (loader === 'quilt' && !fabric && lists.has('quilt.mod.json')) throw new Error('a mod only for Quilt')
  if (loader === 'fabric' || loader === 'quilt') return fabric ? readFabric(fabric) : null
  const toml = (loader === 'neoforge' ? lists.get('META-INF/neoforge.mods.toml') : undefined) ?? lists.get('META-INF/mods.toml')
  return toml ? readToml(toml, /^Implementation-Version:\s*(\S+)/m.exec(lists.get('META-INF/MANIFEST.MF') ?? '')?.[1]) : null
}

function compare(a: string, b: string): number {
  const split = (version: string) => {
    const [numbers = '', ...rest] = version.replace(/\+.*$/, '').split('-')
    const parts = numbers.split('.').map((part) => /^(\d*)(.*)$/.exec(part) ?? [])
    return { numbers: parts.map((part) => Number(part[1])), letters: parts.map((part) => part[2] ?? ''), early: rest.join('-') }
  }
  const [one, other] = [split(a), split(b)]
  for (let i = 0; i < Math.max(one.numbers.length, other.numbers.length); i++) {
    const difference = (one.numbers[i] ?? 0) - (other.numbers[i] ?? 0) || (one.letters[i] ?? '').localeCompare(other.letters[i] ?? '', 'en')
    if (difference) return difference
  }
  if (one.early === other.early) return 0
  if (!one.early || !other.early) return one.early ? -1 : 1
  return one.early.localeCompare(other.early, 'en', { numeric: true })
}

function fitsOne(version: string, range: Range): boolean {
  const intervals = [...range.matchAll(/([[(])([^,\])]*)(,?)([^\])]*)([\])])/g)]
  if (intervals.length) {
    return intervals.some(([, open, low = '', comma, high = '', close]) => {
      const [from, to] = [low.trim(), high.trim()]
      const [above, below] = [from ? compare(version, from) : 1, to ? compare(version, to) : -1]
      if (!comma) return above === 0
      return (open === '[' ? above >= 0 : above > 0) && (close === ']' ? below <= 0 : below < 0)
    })
  }
  return range.trim().split(/\s+/).every((part) => {
    const [, sign = '', wanted = ''] = /^([<>=~^]*)(.*)$/.exec(part) ?? []
    if (!NUMBERS.test(wanted)) return true
    if (/\.[x*]$/i.test(wanted)) return `${version}.`.startsWith(wanted.slice(0, -1))
    const difference = compare(version, wanted.replace(/-$/, ''))
    if (sign === '>=') return difference >= 0
    if (sign === '<=') return difference <= 0
    if (sign === '>') return difference > 0
    if (sign === '<') return difference < 0
    if (sign === '~' || sign === '^') {
      const kept = wanted.split(/[-+]/)[0]?.split('.').slice(0, sign === '~' ? 2 : 1).join('.') ?? ''
      return difference >= 0 && `${version}.`.replace(/[-+].*$/, '.').startsWith(`${kept}.`)
    }
    return difference === 0
  })
}

export const isIn = (version: string, ranges: Range[]): boolean => ranges.some((range) => fitsOne(version, range))

export const isVersion = (version: string): boolean => /^\d/.test(version)
