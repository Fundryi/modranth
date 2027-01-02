import type { ReadyApi } from '../../../loader/src/api.ts'
import { onCdn } from '../../shared/cdn.ts'
import { loadVersions, type Version, type VersionFile } from '../../shared/content.ts'
import type { Files } from './files.ts'
import { fitByVersions, fitOf, gameFormat, readMeta, type Fit } from './formats.ts'
import type { Pack } from './window.ts'

type Meta = { pack: Record<string, unknown> }
type File = VersionFile & { url?: string; size?: number }

const SMALL = 1024 * 1024
const MOST_AT_ONCE = 4 * 1024 * 1024
const AT_THE_SAME_TIME = 3
const LONGEST_WAIT_MS = 8000
const STORED = 'formats'
const MOST_STORED = 300
const FIELDS = ['pack_format', 'supported_formats', 'min_format', 'max_format']

export function checker(api: ReadyApi, files: Files, packs: Pack[], gameVersion: string, isOver: () => boolean): (pack: Pack) => Promise<Fit | null> {
  const game = gameFormat(gameVersion)
  const known = new Map<string, Promise<Fit | null>>()
  const waiting: Array<() => void> = []
  let running = 0
  let versions: Promise<Map<string, Version>> | null = null

  const inTurn = async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= AT_THE_SAME_TIME) await new Promise<void>((go) => waiting.push(go))
    else running++
    try {
      return await work()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
  const versionOf = async ({ version }: Pack) => {
    if (!version) return undefined
    versions ??= loadVersions(api, packs.flatMap((pack) => pack.version ?? []))
    return (await versions).get(version)
  }
  const fromFolder = async ({ file }: Pack): Promise<unknown> => {
    const bytes = await files.bytes(`resourcepacks/${file}`)
    return readMeta(bytes.length, async (from, to) => bytes.subarray(from, to))
  }
  const fromModrinth = async (pack: Pack): Promise<unknown> => {
    const found = (await versionOf(pack))?.files as File[] | undefined
    const file = found?.find((one) => one.size === pack.size && onCdn(one.url))
    const { url, size } = file ?? {}
    if (!url || !size) throw new Error('not the file from Modrinth')
    return readMeta(size, async (from, to) => {
      const response = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` }, credentials: 'omit', signal: AbortSignal.timeout(LONGEST_WAIT_MS) })
      if (response.status !== 206) {
        void response.body?.cancel()
        throw new Error(`the file answered ${response.status}`)
      }
      return new Uint8Array(await response.arrayBuffer())
    })
  }
  const load = async (pack: Pack): Promise<Meta> => {
    const key = pack.version && `${pack.version} ${pack.size}`
    const stored = key ? api.stored<Record<string, Meta>>(STORED)?.[key] : undefined
    if (stored) return stored
    const meta = (await (pack.size <= SMALL ? fromFolder(pack) : fromModrinth(pack).catch((e: unknown) => (pack.size <= MOST_AT_ONCE ? fromFolder(pack) : Promise.reject(e))))) as Partial<Meta> | null
    const own = { pack: Object.fromEntries(Object.entries(meta?.pack ?? {}).filter(([name]) => FIELDS.includes(name))) }
    if (key) api.store(STORED, Object.fromEntries([...Object.entries({ ...api.stored<Record<string, Meta>>(STORED), [key]: own })].slice(-MOST_STORED)))
    return own
  }
  const judge = async (pack: Pack): Promise<Fit | null> => {
    try {
      if (game) return fitOf(await load(pack), game)
      const order = api.rootProvide<{ gameVersions?: { value?: Array<{ version: string }> } }>('modrinth:tags')?.gameVersions?.value ?? []
      const listed = (await versionOf(pack))?.game_versions
      return listed ? fitByVersions(listed, gameVersion, order.map(({ version }) => version)) : null
    } catch {
      return null
    }
  }
  return (pack) => {
    const asked = known.get(pack.file) ?? inTurn(async () => (isOver() ? null : judge(pack)))
    known.set(pack.file, asked)
    return asked
  }
}
