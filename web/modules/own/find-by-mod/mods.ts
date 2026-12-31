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
  key: string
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

export type Rank = (one: { words: string; key: string; slug?: string }) => number

const LOADERS = new Set(['fabric', 'forge', 'neoforge', 'neo', 'quilt', 'mc', 'minecraft'])
const LIKE_MINECRAFT = /^(1\.\d{1,2}|2\d\.\d)(\.(\d{1,2}|x))?$/
const NUMBER = /^\d+(\.\w+)+$/
const EARLY = /^(alpha|beta|rc|pre)\b/i
const FILE = /\.(jar|zip)(\.disabled)?$/i
const NUMBERED = /^(mc|v)?\d+(\.|$)/i
const SHORT_KEY = 4
const SHORT_WORD = 3

export const plain = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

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
  return { id, name: title, words: plain(title), key: joined(title), slug: joined(slug), keys: [...new Set(keys)], icon: icon_url ?? null }
}

export function byKey(mods: Mod[]): Map<string, Mod> {
  const keyed = new Map<string, Mod>()
  for (const mod of mods) if (!keyed.get(mod.key)?.enabled) keyed.set(mod.key, mod)
  return keyed
}

export function ranking(query: string): Rank {
  const whole = query.replaceAll(' ', '')
  const inside = ` ${query}`
  return ({ words, key, slug }) => {
    if (key === whole) return 0
    if (slug === whole) return 1
    if (words.startsWith(query)) return 2
    if (words.includes(inside)) return 3
    if (key.includes(whole)) return 4
    return slug?.startsWith(whole) ? 5 : -1
  }
}

function nearest(mods: Mod[], { words, keys }: Project): Mod | undefined {
  const title = words.split(' ')
  let most = 0
  let best: Mod[] = []
  for (const mod of mods) {
    const isPart = mod.key.length >= SHORT_WORD && mod.words.split(' ').every((word) => title.includes(word))
    const letters = isPart ? mod.key.length : Math.max(...keys.map((key) => (key.startsWith(mod.key) || mod.key.startsWith(key) ? Math.min(key.length, mod.key.length) : 0)))
    if (letters < (isPart ? SHORT_WORD : SHORT_KEY) || letters < most) continue
    best = letters > most ? [mod] : [...best, mod]
    most = letters
  }
  return best.length === 1 ? best[0] : undefined
}

export function findMods(mods: Mod[], keyed: Map<string, Mod>, projects: Project[], isInstalled: (project: string) => boolean, rank: Rank): Found | null {
  const found: Array<Shown & { place: number }> = []
  const named = new Set<Mod>()
  const show = (project: Project, mod?: Mod) => found.push({ name: project.name, icon: project.icon, version: mod?.version ?? '', enabled: mod?.enabled ?? true, place: rank(project) })
  const take = (project: Project, mod: Mod | undefined, isSure = true): boolean => {
    if (!mod) return false
    named.add(mod)
    show(project, isSure ? mod : undefined)
    return true
  }
  const takeExact = (project: Project) => take(project, project.keys.map((key) => keyed.get(key)).find((mod) => mod && !named.has(mod)))
  const withoutFile = projects
    .filter(({ id }) => isInstalled(id))
    .filter((project) => !takeExact(project))
    .filter((project) => {
      const left = mods.filter((mod) => !named.has(mod))
      const mod = nearest(left, project)
      return !take(project, mod, !mod?.enabled || left.every(({ enabled }) => enabled))
    })
  for (const project of projects) if (!isInstalled(project.id)) takeExact(project)
  const others = mods.filter((mod) => rank(mod) >= 0 && !named.has(mod))
  for (const mod of others) found.push({ name: mod.name, icon: null, version: mod.version, enabled: mod.enabled, place: rank(mod) })
  if (!others.length) for (const project of withoutFile) show(project)
  found.sort((a, b) => a.place - b.place || Number(b.enabled) - Number(a.enabled) || a.name.length - b.name.length || a.name.localeCompare(b.name))
  const [best] = found
  return best ? { best, all: found } : null
}
