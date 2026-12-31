import type { Item } from '../../shared/content.ts'

export interface Mod {
  name: string
  words: string
  slug: string
  version: string
  icon: string | null
  enabled: boolean
}

export interface Found {
  best: Mod
  all: Mod[]
}

const LOADERS = new Set(['fabric', 'forge', 'neoforge', 'neo', 'quilt', 'mc', 'minecraft'])
const LIKE_MINECRAFT = /^(1\.\d{1,2}|2\d\.\d)(\.(\d{1,2}|x))?$/
const NUMBER = /^\d+(\.\w+)+$/
const EARLY = /^(alpha|beta|rc|pre)\b/i

export const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const joined = (text: string): string => text.replaceAll(' ', '')

export function shortVersion(full: string, game: string): string {
  const parts = full.split(/[-+_ ]+/).map((part) => part.replace(/^(mc|v)(?=\d)/i, ''))
  const isGame = (part: string) => part === game || part === `${game.split('.').slice(0, 2).join('.')}.x` || game.startsWith(`${part}.`)
  const numbers = parts.filter((part) => NUMBER.test(part) && !LOADERS.has(part.toLowerCase()))
  const own = numbers.length > 1 ? numbers.filter((part) => !isGame(part)) : numbers
  const sure = own.length > 1 ? own.filter((part) => !LIKE_MINECRAFT.test(part)) : own
  const [number] = sure
  if (sure.length !== 1 || !number) return full
  const early = parts.find((part) => EARLY.test(part))
  return early ? `${number}-${early}` : number
}

export function modOf(item: Item, game: string): Mod {
  const file = item.file_name.replace(/\.disabled$/, '').replace(/\.(jar|zip)$/, '')
  const name = item.project?.title ?? file
  return {
    name,
    words: plain(name),
    slug: joined(plain(item.project?.slug ?? '')),
    version: item.project && item.version ? shortVersion(item.version.version_number, game) : '',
    icon: item.project?.icon_url ?? null,
    enabled: item.enabled,
  }
}

function rank({ words, slug }: Mod, query: string): number {
  const whole = joined(query)
  if (joined(words) === whole) return 0
  if (slug === whole) return 1
  if (words.startsWith(query)) return 2
  if (` ${words}`.includes(` ${query}`)) return 3
  if (joined(words).includes(whole)) return 4
  return slug.startsWith(whole) ? 5 : -1
}

export function findMods(mods: Mod[], query: string): Found | null {
  const found = mods.flatMap((mod) => {
    const place = rank(mod, query)
    return place < 0 ? [] : [{ mod, place }]
  })
  found.sort((a, b) => a.place - b.place || Number(b.mod.enabled) - Number(a.mod.enabled) || a.mod.name.length - b.mod.name.length || a.mod.name.localeCompare(b.mod.name))
  const [first] = found
  return first ? { best: first.mod, all: found.map(({ mod }) => mod) } : null
}
