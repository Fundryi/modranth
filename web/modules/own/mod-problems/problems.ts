import { loadersFor, type Item, type Target, type Version } from '../../shared/content.ts'
import { atOdds, type Needs } from '../../shared/needs.ts'

export type InstalledItem = Item & { hash?: string; embedded_metadata?: { name?: string | null } | null }

export interface Project {
  id: string
  slug: string
  title: string
}

interface Unmet {
  by: Item[]
  off: Item | null
}

export type Problem = { keys: string[] } & (
  | { kind: 'missing'; by: Item[]; project: Project }
  | { kind: 'off'; by: Item[]; item: Item }
  | { kind: 'double'; title: string; keep: Item; drop: Item[]; older: boolean }
  | { kind: 'conflict'; by: Item; other: Item }
  | { kind: 'loader'; item: Item; loaders: string[]; twice: boolean }
  | { kind: 'shader'; by: Item[]; off: Item | null }
)

export interface ShaderMod {
  name: string
  id: string
  version: Version | null
}

const NEEDS_MODS = ['mod', 'datapack', 'resourcepack']
const CAN_BE_NEEDED = ['mod', 'datapack']
const LOADER_WORDS = ['fabric', 'forge', 'neoforge', 'quilt', 'mc', 'minecraft', 'mod']
const SHORTEST_NAME = 4
const MOD_LOADERS = ['fabric', 'forge', 'neoforge', 'quilt']
const TWINS_AT = '1.20.1'
const TWINS: Record<string, string> = { forge: 'neoforge', neoforge: 'forge' }
const BRIDGES = ['u58R1TMW', 'FYpiwiBR', 't87XZEqv', 'JpHZ1Cyv', 'qk003sEW', '7tzK2wwM']
const BRIDGE_NAMES = /connector|sinytra|kilt/
const SHADER_LOADERS = ['iris', 'optifine', 'canvas']
const SHADER_MOD_NAMES = /iris|oculus|opti-?fine|optifabric|canvas|vulkan|vulcade|sulkan|angelica|shader/
const SHADER_MODS = [
  { id: 'YL57xq9U', name: 'Iris' },
  { id: 'GchcoXML', name: 'Oculus' },
  { id: 'XN5jnYB4', name: 'Angelica' },
]
const CHANNELS = ['release', 'beta', 'alpha']
const RENDERERS = ['AANobbMI', 'sk9rgfiA', '4ZqxOvjD']
const RENDERER_NAMES = /sodium|embeddium|rubidium/

const plain = (name: string) => name.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '')

function namesOf(item: InstalledItem): string[] {
  const words = item.file_name.toLowerCase().replace(/(\.jar)?(\.disabled)?$/, '').split(/[^\p{L}\p{N}]+/u)
  const version = words.findIndex((word) => /^(v|mc)?\d/.test(word))
  const name = version > 0 ? words.slice(0, version) : words
  while (LOADER_WORDS.includes(name.at(-1) ?? '')) name.pop()
  return [plain(item.embedded_metadata?.name ?? ''), name.join('')].filter((entry) => entry.length >= SHORTEST_NAME)
}

function mayBe(outside: InstalledItem[], project: { title: string; slug?: string }): boolean {
  const wanted = [plain(project.title), plain(project.slug ?? '')].filter(Boolean)
  return outside.some((item) => namesOf(item).some((name) => wanted.some((want) => name.includes(want) || want.includes(name))))
}

const versionOf = (needs: Needs, item: Item): Version | undefined => needs.versions.get(item.version?.id ?? '')
const needsOf = (needs: Needs, item: Item) => needs.needs.get(item.version?.id ?? '') ?? []

const runs = (needs: Needs, item: Item, target: Target) => loadersFor(target.loader, item.project_type).some((loader) => versionOf(needs, item)?.loaders.includes(loader))
const activeMods = (needs: Needs, target: Target) => needs.items.filter((item) => item.enabled && item.project && item.project_type === 'mod' && runs(needs, item, target))

export function unmetNeeds(needs: Needs, target: Target, ignored: (key: string) => boolean = () => false): Map<string, Unmet> {
  const mods = activeMods(needs, target)
  const enabled = needs.items.filter((item) => item.enabled)
  const embedded = new Set(mods.flatMap((item) => needsOf(needs, item).flatMap((need) => (need.type === 'embedded' ? [need.project] : []))))
  const present = new Set<string>()
  const found = new Map<string, Unmet>()
  for (const item of [...mods, ...enabled.filter((entry) => entry.project && entry.project_type !== 'mod' && NEEDS_MODS.includes(entry.project_type))]) {
    for (const { project, type } of needsOf(needs, item)) {
      if (type !== 'required' || embedded.has(project) || present.has(project) || ignored(needKey(item, project))) continue
      const known = found.get(project)
      if (known) {
        if (!known.by.some((entry) => entry.project?.id === item.project?.id)) known.by.push(item)
      } else if (enabled.some((entry) => needs.has(entry, project))) {
        present.add(project)
      } else {
        const off = needs.items.filter((entry) => CAN_BE_NEEDED.includes(entry.project_type) && needs.has(entry, project) && runs(needs, entry, target))
        found.set(project, { by: [item], off: newestFirst(needs, target, off)[0] ?? null })
      }
    }
  }
  return found
}

const spelled = (item: InstalledItem) => [item.project?.title, item.project?.slug, item.embedded_metadata?.name, item.file_name].join(' ').toLowerCase()

function madeForOthers(item: Item, { loaders, version_number }: Version, { loader, gameVersion }: Target): boolean {
  const own = [...loadersFor(loader), ...(gameVersion === TWINS_AT ? [TWINS[loader]] : [])]
  const words = `${item.file_name} ${version_number}`.toLowerCase().split(/[^a-z]+/)
  return MOD_LOADERS.includes(loader) && loaders.every((name) => MOD_LOADERS.includes(name) && !own.includes(name)) && loaders.some((name) => words.includes(name)) && !own.some((name) => name && words.includes(name))
}

function foreignMods(needs: Needs, target: Target): Problem[] {
  const mods = needs.items.filter((item) => item.enabled && item.project_type === 'mod')
  if (mods.some((item) => BRIDGES.includes(item.project?.id ?? '') || (!item.project && BRIDGE_NAMES.test(spelled(item))))) return []
  return mods.flatMap((item): Problem[] => {
    const version = versionOf(needs, item)
    if (!item.project || !version || !madeForOthers(item, version, target)) return []
    const twice = needs.items.some((other) => other.project_type === 'mod' && other.project?.id === item.project?.id && runs(needs, other, target))
    return [{ kind: 'loader', keys: [`loader:${item.project.id}`], item, loaders: version.loaders, twice }]
  })
}

function idleShaders(needs: Needs, target: Target, ignored: (key: string) => boolean): Problem[] {
  if (!MOD_LOADERS.includes(target.loader)) return []
  const found = needs.items.filter((item) => item.project_type === 'mod' && SHADER_MOD_NAMES.test(spelled(item)))
  const off = found.find((item) => SHADER_MODS.some(({ id }) => id === item.project?.id) && runs(needs, item, target) && versionOf(needs, item)?.game_versions.includes(target.gameVersion)) ?? null
  if (found.some((item) => item.enabled || !off)) return []
  const keyOf = (item: Item) => `shader:${item.project?.id ?? item.file_name}`
  const by = needs.items.filter((item) => item.enabled && item.project_type === 'shader' && (!item.project || versionOf(needs, item)?.loaders.every((name) => SHADER_LOADERS.includes(name))) && !ignored(keyOf(item)))
  return by.length ? [{ kind: 'shader', keys: by.map(keyOf), by, off }] : []
}

export const filesToAsk = (problem: Problem): string[] => (problem.kind === 'loader' && !problem.twice && problem.item.project ? [problem.item.project.id] : problem.kind === 'shader' && !problem.off ? [...SHADER_MODS.map(({ id }) => id), ...RENDERERS] : [])

export const bestFirst = (versions: Version[]): Version[] => {
  const rank = ({ version_type, date_published }: Version) => `${version_type === 'release' ? 1 : 0} ${date_published}`
  return [...versions].sort((a, b) => (rank(a) < rank(b) ? 1 : rank(a) > rank(b) ? -1 : 0))
}

const comesWith = (versions: Version[], pin: string | null | undefined): Version[] =>
  pin ? versions.filter(({ id }) => id === pin) : CHANNELS.flatMap((_, i) => versions.filter(({ version_type }) => CHANNELS.slice(0, i + 1).includes(version_type)).sort((a, b) => b.date_published.localeCompare(a.date_published))[0] ?? [])

export function shaderModFor(needs: Needs, files: ReadonlyMap<string, Version[] | null>): ShaderMod | null | undefined {
  const renderers = needs.items.filter((item) => item.project_type === 'mod' && (RENDERERS.includes(item.project?.id ?? '') || (!item.project && RENDERER_NAMES.test(spelled(item)))))
  const joins = (version: Version) =>
    !atOdds(needs, version) &&
    (version.dependencies ?? []).every(({ project_id, version_id, dependency_type }) => {
      if (dependency_type !== 'required') return true
      if (!RENDERERS.includes(project_id ?? '')) return false
      if (renderers.length) return renderers.every((item) => item.enabled && item.project?.id === project_id && (!version_id || version_id === item.version?.id))
      const coming = comesWith(files.get(project_id ?? '') ?? [], version_id)
      return coming.length > 0 && !coming.some((one) => atOdds(needs, one))
    })
  const there = SHADER_MODS.flatMap((mod) => {
    const [best, ...older] = bestFirst(files.get(mod.id) ?? [])
    return best ? [{ ...mod, version: (atOdds(needs, best) ? [] : [best, ...(renderers.length ? older : [])]).find(joins) ?? null }] : []
  })
  return there.find(({ version }) => version) ?? there[0] ?? (SHADER_MODS.every(({ id }) => files.get(id)) ? null : undefined)
}

const needKey = (item: Item, project: string) => `need:${item.project?.id}:${project}`

function newestFirst(needs: Needs, target: Target, items: Item[]): Item[] {
  const rank = (item: Item) => `${versionOf(needs, item)?.game_versions.includes(target.gameVersion) ? 1 : 0} ${versionOf(needs, item)?.date_published ?? ''}`
  return [...items].sort((a, b) => (rank(a) < rank(b) ? 1 : rank(a) > rank(b) ? -1 : 0))
}

export function findProblems(needs: Needs, target: Target, projects: ReadonlyMap<string, Project | null>, ignored: (key: string) => boolean): Problem[] {
  const mods = activeMods(needs, target)
  const outside = needs.items.filter((item) => item.enabled && !item.project && item.project_type === 'mod')
  const problems: Problem[] = []

  for (const [id, { by, off }] of unmetNeeds(needs, target, ignored)) {
    const keys = by.map((item) => needKey(item, id))
    const project = projects.get(id)
    if (off?.project) {
      if (!mayBe(outside, off.project)) problems.push({ kind: 'off', keys, by, item: off })
    } else if (project && !mayBe(outside, project)) {
      problems.push({ kind: 'missing', keys, by, project })
    }
  }

  const copies = new Map<string, InstalledItem[]>()
  for (const item of mods as InstalledItem[]) {
    const known = copies.get(item.project?.id ?? '') ?? []
    const extraFile = known.some((entry) => entry.version?.id === item.version?.id && (!item.hash || entry.hash !== item.hash))
    if (!extraFile) copies.set(item.project?.id ?? '', [...known, item])
  }
  for (const [id, items] of copies) {
    const [keep, ...drop] = newestFirst(needs, target, items)
    const key = `double:${id}`
    if (!keep?.project || !drop.length || ignored(key)) continue
    const date = (item: Item) => versionOf(needs, item)?.date_published ?? ''
    problems.push({ kind: 'double', keys: [key], title: keep.project.title, keep, drop, older: drop.every((item) => date(item) < date(keep)) })
  }

  const seen = new Set<string>()
  for (const by of mods) {
    const own = needsOf(needs, by)
    for (const need of own) {
      if (need.type !== 'incompatible' || need.project === by.project?.id || own.some((entry) => entry.project === need.project && entry.type !== 'incompatible')) continue
      const other = mods.find((item) => item.project?.id === need.project && (!need.version || item.version?.id === need.version))
      const key = `conflict:${[by.project?.id, need.project].sort().join(':')}`
      if (!other || seen.has(key) || ignored(key)) continue
      seen.add(key)
      problems.push({ kind: 'conflict', keys: [key], by, other })
    }
  }
  return [...problems, ...foreignMods(needs, target).filter(({ keys }) => !keys.some(ignored)), ...idleShaders(needs, target, ignored)]
}
