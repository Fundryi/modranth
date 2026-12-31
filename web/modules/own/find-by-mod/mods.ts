export interface Mod {
  name: string
  words: string
  key: string
  version: string
  enabled: boolean
}

export interface Project {
  id: string
  name: string
  words: string
  slug: string
  keys: string[]
  icon: string | null
}

export interface Shown {
  name: string
  version: string
  icon: string | null
  enabled: boolean
}

export interface Found {
  best: Shown
  all: Shown[]
}

export interface Hit {
  project_id: string
  slug: string
  title: string
  icon_url?: string | null
}

const LOADERS = new Set(['fabric', 'forge', 'neoforge', 'neo', 'quilt', 'mc', 'minecraft'])
const LIKE_MINECRAFT = /^(1\.\d{1,2}|2\d\.\d)(\.(\d{1,2}|x))?$/
const NUMBER = /^\d+(\.\w+)+$/
const EARLY = /^(alpha|beta|rc|pre)\b/i
const FILE = /\.(jar|zip)(\.disabled)?$/i
const NUMBERED = /^(mc|v)?\d+(\.|$)/i
const SHORT_KEY = 4

export const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const joined = (text: string): string => plain(text).replaceAll(' ', '')

const partsOf = (text: string): string[] => text.split(/[-+_ ()[\]]+/).filter(Boolean)

function shortVersion(all: string[], game: string): string {
  const parts = all.map((part) => part.replace(/^(mc|v)(?=\d)/i, ''))
  const isGame = (part: string) => part === game || part === `${game.split('.').slice(0, 2).join('.')}.x` || game.startsWith(`${part}.`)
  const numbers = parts.filter((part) => NUMBER.test(part))
  const own = numbers.length > 1 ? numbers.filter((part) => !isGame(part)) : numbers
  const sure = own.length > 1 ? own.filter((part) => !LIKE_MINECRAFT.test(part)) : own
  const [number] = sure
  if (sure.length !== 1 || !number) return own.join(' ')
  const early = parts.find((part) => EARLY.test(part))
  return early ? `${number}-${early}` : number
}

export function modOf(file: string, game: string): Mod | null {
  if (!FILE.test(file)) return null
  const parts = partsOf(file.replace(FILE, ''))
  const cut = parts.findIndex((part, i) => i > 0 && NUMBERED.test(part))
  const named = cut < 0 ? parts : parts.slice(0, cut)
  while (named.length > 1 && LOADERS.has(named.at(-1)?.toLowerCase() ?? '')) named.pop()
  const name = named.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
  return { name, words: plain(name), key: joined(name), version: cut < 0 ? '' : shortVersion(parts.slice(cut), game), enabled: !/\.disabled$/i.test(file) }
}

export function projectOf({ project_id: id, slug, title, icon_url }: Hit): Project {
  const keys = [slug, title.replace(/\([^)]*\)/g, ''), title].map(joined).filter(Boolean)
  return { id, name: title, words: plain(title), slug: joined(slug), keys: [...new Set(keys)], icon: icon_url ?? null }
}

export function byKey(mods: Mod[]): Map<string, Mod> {
  const keyed = new Map<string, Mod>()
  for (const mod of mods) if (!keyed.get(mod.key)?.enabled) keyed.set(mod.key, mod)
  return keyed
}

export function rank(words: string, slug: string, query: string): number {
  const whole = query.replaceAll(' ', '')
  const name = words.replaceAll(' ', '')
  if (name === whole) return 0
  if (slug === whole) return 1
  if (words.startsWith(query)) return 2
  if (` ${words}`.includes(` ${query}`)) return 3
  if (name.includes(whole)) return 4
  return slug.startsWith(whole) ? 5 : -1
}

export function findMods(mods: Mod[], keyed: Map<string, Mod>, projects: Project[], isInstalled: (project: string) => boolean, query: string): Found | null {
  const found: Array<Shown & { place: number }> = []
  const named = new Set<Mod>()
  const open: Project[] = []
  const add = ({ name, words, slug, icon }: Project, mod: Mod | undefined) => {
    if (mod) named.add(mod)
    found.push({ name, icon, version: mod?.version ?? '', enabled: mod?.enabled ?? true, place: rank(words, slug, query) })
  }
  for (const project of projects) {
    const key = project.keys.find((one) => keyed.has(one))
    const mod = key === undefined ? undefined : keyed.get(key)
    if (mod) add(project, mod)
    else if (isInstalled(project.id)) open.push(project)
  }
  for (const project of open) {
    const near = mods.filter((mod) => !named.has(mod) && project.keys.some((key) => (key.length >= SHORT_KEY && mod.key.startsWith(key)) || (mod.key.length >= SHORT_KEY && key.startsWith(mod.key))))
    add(project, near.length === 1 ? near[0] : undefined)
  }
  for (const mod of mods) {
    const place = named.has(mod) ? -1 : rank(mod.words, '', query)
    if (place >= 0) found.push({ name: mod.name, icon: null, version: mod.version, enabled: mod.enabled, place })
  }
  found.sort((a, b) => a.place - b.place || Number(b.enabled) - Number(a.enabled) || a.name.length - b.name.length || a.name.localeCompare(b.name))
  const [best] = found
  return best ? { best, all: found } : null
}
