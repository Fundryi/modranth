import { onCdn } from '../../shared/cdn.ts'

export interface PackVersion {
  files?: Array<{ url: string; size: number; filename: string; primary?: boolean }>
}

export interface PackFile {
  path: string
  crc: number
  method: number
  packed: number
  at: number
  ends: number
}

export interface Pack {
  files: Map<string, PackFile>
  read(files: PackFile[]): Promise<Map<string, Uint8Array>>
}

const TAIL = 96 * 1024
const MOST_LISTED = 8 * 1024 * 1024
const MOST_AT_ONCE = 2 * 1024 * 1024
const NEAR = 32 * 1024
const END = 0x06054b50
const ENTRY = 0x02014b50
const LOCAL_SPARE = 1024
const LONGEST_WAIT_MS = 15000
const UTF8_NAME = 0x800
const OVERRIDES = /^(?:client-)?overrides\/(.+)$/

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  return value
})

export function crcOf(bytes: Uint8Array): number {
  let crc = -1
  for (const byte of bytes) crc = (crc >>> 8) ^ (CRC[(crc ^ byte) & 255] ?? 0)
  return (crc ^ -1) >>> 0
}

const isPlain = (path: string) => !/[\\:]/.test(path) && path.split('/').every((part) => part && !/[. ]$/.test(part))

async function part(url: string, from: number, to: number): Promise<Uint8Array> {
  const response = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` }, credentials: 'omit', signal: AbortSignal.timeout(LONGEST_WAIT_MS) })
  if (response.status !== 206) {
    void response.body?.cancel()
    throw new Error(`the pack file answered ${response.status}`)
  }
  return new Uint8Array(await response.arrayBuffer())
}

function nameOf(bytes: Uint8Array, flags: number): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return flags & UTF8_NAME ? null : new TextDecoder('latin1').decode(bytes)
  }
}

async function unpack(bytes: Uint8Array, method: number): Promise<Uint8Array | null> {
  if (method === 0) return bytes
  if (method !== 8) return null
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function openPack(version: PackVersion): Promise<Pack> {
  const file = version.files?.find((one) => one.primary) ?? version.files?.[0]
  if (!file || !onCdn(file.url)) throw new Error('the version has no pack file')
  const { url, size } = file
  const start = Math.max(0, size - TAIL)
  const tail = await part(url, start, size)
  const view = new DataView(tail.buffer)
  let end = tail.length - 22
  while (end >= 0 && view.getUint32(end, true) !== END) end--
  if (end < 0) throw new Error('the pack file has no list')
  const [listed, listAt] = [view.getUint32(end + 12, true), view.getUint32(end + 16, true)]
  if (listed > MOST_LISTED || listAt + listed > size) throw new Error('the list of the pack file is too large')
  let list = tail.subarray(Math.max(0, listAt - start), end)
  if (listAt < start) {
    const head = await part(url, listAt, start)
    const whole = new Uint8Array(head.length + list.length)
    whole.set(head)
    whole.set(list, head.length)
    list = whole
  }

  const files = new Map<string, PackFile>()
  const entries = new DataView(list.buffer, list.byteOffset, list.byteLength)
  for (let at = 0; at + 46 <= list.length && entries.getUint32(at, true) === ENTRY; ) {
    const [nameLength, extraLength, noteLength] = [entries.getUint16(at + 28, true), entries.getUint16(at + 30, true), entries.getUint16(at + 32, true)]
    const path = OVERRIDES.exec(nameOf(list.subarray(at + 46, at + 46 + nameLength), entries.getUint16(at + 8, true)) ?? '')?.[1]
    const [packed, offset] = [entries.getUint32(at + 20, true), entries.getUint32(at + 42, true)]
    if (path && isPlain(path)) files.set(path, { path, crc: entries.getUint32(at + 16, true), method: entries.getUint16(at + 10, true), packed, at: offset, ends: Math.min(size, offset + 30 + nameLength + extraLength + LOCAL_SPARE + packed) })
    at += 46 + nameLength + extraLength + noteLength
  }

  return {
    files,
    async read(wanted) {
      const groups: Array<{ from: number; to: number; files: PackFile[] }> = []
      for (const one of [...wanted].sort((a, b) => a.at - b.at)) {
        const last = groups.at(-1)
        if (last && one.at - last.to < NEAR && one.ends - last.from < MOST_AT_ONCE) {
          last.to = Math.max(last.to, one.ends)
          last.files.push(one)
        } else groups.push({ from: one.at, to: one.ends, files: [one] })
      }
      const found = new Map<string, Uint8Array>()
      await Promise.all(
        groups.map(async ({ from, to, files: inside }) => {
          const bytes = await part(url, from, to)
          const local = new DataView(bytes.buffer)
          for (const { path, at, packed, method, crc } of inside) {
            const data = at - from + 30 + local.getUint16(at - from + 26, true) + local.getUint16(at - from + 28, true)
            const content = await unpack(bytes.subarray(data, data + packed), method).catch(() => null)
            if (content && crcOf(content) === crc) found.set(path, content)
          }
        }),
      )
      return found
    },
  }
}
