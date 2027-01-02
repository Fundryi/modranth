import { compareVersions } from '../../../loader/src/facts.ts'
import { loaderName, loadersFor, withoutDisabled, type Item, type Target, type Version } from '../../shared/content.ts'
import type { ModFile } from '../../shared/mod-files.ts'
import { atOdds, LOADER_APIS, standsFor, type Needs } from '../../shared/needs.ts'

export type InstalledItem = Item & { hash?: string; embedded_metadata?: { name?: string | null; version?: string | null } | null }

export interface Project {
  id: string
  slug?: string
  title: string
  isOnlyPack?: boolean
}

interface Unmet {
  by: Item[]
  off: Item | null
}

export type Problem = { keys: string[] } & (
  | { kind: 'missing'; by: Item[]; project: Project }
  | { kind: 'off'; by: Item[]; item: Item }
  | { kind: 'double'; title: string; keep: Item; drop: Item[]; older: boolean }
  | { kind: 'twin'; title: string; items: Item[]; versions: string[] | null }
  | { kind: 'conflict'; by: Item; other: Item }
  | { kind: 'loader'; item: Item; loaders: string[]; twice: boolean }
  | { kind: 'shader'; by: Item[]; off: Item | null }
)

interface ShaderMod {
  name: string
  id: string
  version: Version | null
}

const NEEDS_MODS = ['mod', 'datapack', 'resourcepack']
const CAN_BE_NEEDED = ['mod', 'datapack']
const LOADER_WORDS = ['fabric', 'forge', 'neoforge', 'quilt', 'mc', 'minecraft', 'mod']
const LIBRARY_WORDS = ['api', 'lib', 'libs', 'library']
const LOADER_API_IDS = /^(?:(?:quilted_|forgified_)?fabric[-_]api|fabric|fabric-[a-z-]+-v\d+)$/
const SHORTEST_NAME = 4
const ALIKE = 2 / 3
const MOD_LOADERS = ['fabric', 'forge', 'neoforge', 'quilt']
const TWINS_AT = '1.20.1'
const TWINS: Record<string, string> = { forge: 'neoforge', neoforge: 'forge' }
const NEOFORGE_NAMES_ITSELF = '1.20.5'
const FOR_ALL = ['universal', 'multiloader', 'multi', 'merged', 'all']
const NO_REAL_ID = /\$|example_?mod|modid|template/i
const BRIDGES = ['u58R1TMW', 'FYpiwiBR', 't87XZEqv', 'JpHZ1Cyv', 'qk003sEW', '7tzK2wwM']
const BRIDGE_NAMES = /connector|sinytra|kilt/
const OPTIFINE = /opti-?fine|optifabric/
const SHADER_LOADERS = ['iris', 'optifine', 'canvas']
const SHADER_MOD_NAMES = /iris|oculus|opti-?fine|optifabric|canvas|vulkan|vulcade|sulkan|angelica|shader/
const SHADER_MODS = [
  { id: 'YL57xq9U', name: 'Iris' },
  { id: 'GchcoXML', name: 'Oculus' },
  { id: 'XN5jnYB4', name: 'Angelica' },
]
const RENDERERS = ['AANobbMI', 'sk9rgfiA', '4ZqxOvjD']
const RENDERER_NAMES = /sodium|embeddium|rubidium/

const plain = (name: string) => name.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '')

function namesOf(item: InstalledItem): string[] {
  const words = item.file_name.toLowerCase().replace(/(\.(?:jar|zip))?(\.disabled)?$/, '').split(/[^\p{L}\p{N}]+/u)
  const version = words.findIndex((word) => /^(v|mc)?\d/.test(word))
  const name = version > 0 ? words.slice(0, version) : words
  while (LOADER_WORDS.includes(name.at(-1) ?? '')) name.pop()
  return [plain(item.embedded_metadata?.name ?? ''), name.join('')].filter((entry) => entry.length >= SHORTEST_NAME)
}

const coreOf = (name: string) =>
  name.replace(/\([^)]*\)/g, '').toLowerCase().replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter((part) => ![...LOADER_WORDS, ...LIBRARY_WORDS].includes(part) && !/^v\d+$/.test(part)).join('')

function isAlike(a: string, b: string): boolean {
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return a !== '' && (a === b || (short.length >= SHORTEST_NAME && short.length >= long.length * ALIKE && long.includes(short)))
}

const isCalled = (id: string, project: Project): boolean =>
  (LOADER_APIS.includes(project.id) && LOADER_API_IDS.test(id)) || [project.title, project.slug ?? ''].some((name) => isAlike(plain(id), plain(name)) || isAlike(coreOf(id), coreOf(name)))

const versionOf = (needs: Needs, item: Item): Version | undefined => needs.versions.get(item.version?.id ?? '')
const needsOf = (needs: Needs, item: Item) => needs.needs.get(item.version?.id ?? '') ?? []

export const ownLoaders = ({ loader, gameVersion }: Target, type = 'mod'): string[] => [...loadersFor(loader, type), ...(type !== 'datapack' && gameVersion === TWINS_AT && TWINS[loader] ? [TWINS[loader]] : [])]
const runs = (needs: Needs, item: Item, target: Target) => ownLoaders(target, item.project_type).some((loader) => versionOf(needs, item)?.loaders.includes(loader))
const activeMods = (needs: Needs, target: Target) => needs.items.filter((item) => item.enabled && item.project && item.project_type === 'mod' && runs(needs, item, target))

export function unmetNeeds(needs: Needs, target: Target): Map<string, Unmet> {
  const mods = activeMods(needs, target)
  const enabled = needs.items.filter((item) => item.enabled)
  const present = new Set<string>()
  const embedded = mods.flatMap((item) => needsOf(needs, item).flatMap((need) => (need.type === 'embedded' ? [need.project] : [])))
  const found = new Map<string, Unmet>()
  for (const item of [...mods, ...enabled.filter((entry) => entry.project && entry.project_type !== 'mod' && NEEDS_MODS.includes(entry.project_type))]) {
    for (const { project, type } of needsOf(needs, item)) {
      if (type !== 'required' || present.has(project)) continue
      const known = found.get(project)
      if (known) {
        if (!known.by.some((entry) => entry.project?.id === item.project?.id)) known.by.push(item)
      } else if (enabled.some((entry) => needs.has(entry, project)) || embedded.some((one) => standsFor(one, project))) {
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

export type Inside = ReadonlyMap<string, ModFile>

const NOTHING: Inside = new Map()
const readIn = (inside: Inside, item: Item): ModFile | undefined => inside.get(withoutDisabled(item.file_name))
const insideOf = (inside: Inside, item: Item): ModFile | undefined => {
  const file = readIn(inside, item)
  return file?.complete ? file : undefined
}

const wordsOf = (item: Item) => `${item.file_name} ${item.version?.version_number ?? ''}`.toLowerCase().split(/[^a-z]+/)

const isReadAsForge = ({ loader, gameVersion }: Target): boolean => loader === 'neoforge' && gameVersion !== NEOFORGE_NAMES_ITSELF && compareVersions(gameVersion, NEOFORGE_NAMES_ITSELF) <= 0

function runsInside({ loaders }: ModFile, target: Target): boolean {
  const own = [...ownLoaders(target), ...(isReadAsForge(target) ? ['forge'] : [])]
  return !loaders.length || loaders.some((name) => own.includes(name.toLowerCase()))
}

const isForOthers = (loaders: string[], target: Target): boolean => MOD_LOADERS.includes(target.loader) && loaders.length > 0 && loaders.every((name) => MOD_LOADERS.includes(name) && !ownLoaders(target).includes(name))

function saysOther(item: Item, loaders: string[], target: Target): boolean {
  const words = wordsOf(item)
  return loaders.some((name) => words.includes(name)) && !ownLoaders(target).some((name) => words.includes(name))
}

function madeFor(needs: Needs, item: Item, target: Target, inside: Inside): string[] | null {
  const file = insideOf(inside, item)
  const isForeign = !!file && !runsInside(file, target)
  if (item.project) {
    const loaders = versionOf(needs, item)?.loaders ?? []
    return isForOthers(loaders, target) && (isForeign || saysOther(item, loaders, target)) ? loaders : null
  }
  const words = wordsOf(item)
  return isForeign && MOD_LOADERS.includes(target.loader) && ![...FOR_ALL, ...ownLoaders(target)].some((word) => words.includes(word)) ? file.loaders.map((name) => name.toLowerCase()) : null
}

const runningMods = (needs: Needs): InstalledItem[] => needs.items.filter((item) => item.enabled && item.project_type === 'mod')
const isBridged = (mods: InstalledItem[]) => mods.some((item) => BRIDGES.includes(item.project?.id ?? '') || (!item.project && BRIDGE_NAMES.test(spelled(item))))

export function needsInside(needs: Needs, target: Target, unmet: ReadonlyMap<string, Unmet>): boolean {
  const mods = runningMods(needs)
  return MOD_LOADERS.includes(target.loader) && (unmet.size > 0 || (!isBridged(mods) && mods.some((item) => !item.project || isForOthers(versionOf(needs, item)?.loaders ?? [], target))))
}

function needsIn({ needs }: ModFile, target: Target): string[] {
  if (target.loader === 'quilt') return needs?.Quilt ?? needs?.Fabric ?? []
  return needs?.[isReadAsForge(target) ? 'Forge' : loaderName(target.loader)] ?? []
}

function surelyLacks(needs: Needs, target: Target, inside: Inside): (item: Item, project: Project, off: Item | null) => boolean {
  const mods = runningMods(needs)
  const files = mods.map((item) => readIn(inside, item))
  if (mods.some(({ project }, i) => !files[i]?.complete && !(project && files[i]?.loaders.length))) return () => false
  const idsOf = (file?: ModFile) => [...(file?.ids ?? []), ...(file?.provides ?? [])]
  const ids = new Set(files.flatMap(idsOf))
  const jars = files.flatMap((file) => file?.holds?.map(plain) ?? [])
  const packs = needs.items.filter((item) => item.enabled && !item.project && item.project_type === 'datapack').flatMap(namesOf)
  const hasOptiFine = mods.some((item) => OPTIFINE.test(spelled(item)))
  return (item, project, off) => {
    if (item.project_type !== 'mod') {
      const core = coreOf(project.title)
      return !hasOptiFine && !(core && jars.some((jar) => jar.includes(core))) && ![...ids, ...(item.project_type === 'datapack' ? packs : [])].some((id) => isCalled(id, project))
    }
    const file = readIn(inside, item)
    const offered = off ? idsOf(readIn(inside, off)) : []
    return !!file && needsIn(file, target).some((id) => !ids.has(id) && !jars.some((jar) => jar.includes(plain(id))) && (offered.includes(id) || isCalled(id, project)))
  }
}

function foreignMods(needs: Needs, target: Target, inside: Inside): Problem[] {
  const mods = runningMods(needs)
  if (isBridged(mods)) return []
  return mods.flatMap((item): Problem[] => {
    const loaders = madeFor(needs, item, target, inside)
    if (!loaders) return []
    const twice = !!item.project && needs.items.some((other) => other.project_type === 'mod' && other.project?.id === item.project?.id && runs(needs, other, target))
    return [{ kind: 'loader', keys: [`loader:${item.project?.id ?? item.file_name}`], item, loaders, twice }]
  })
}

export function shortVersion(text: string, loaders: string[], games: string[]): string {
  const about = new Set([...loaders, ...games.flatMap((game) => [game, `mc${game}`])])
  const [short = '', ...rest] = text.split(/[-+_ ]/).filter((part) => part && !about.has(part.toLowerCase()))
  return rest.length ? '' : short
}

const allNames = (item: InstalledItem) => [plain(item.project?.title ?? ''), plain(item.project?.slug ?? ''), ...namesOf(item)].filter(Boolean)
const isNamedLike = (one: InstalledItem, other: InstalledItem) => allNames(one).some((a) => allNames(other).some((b) => a === b || (Math.min(a.length, b.length) >= SHORTEST_NAME && (a.includes(b) || b.includes(a)))))

function clearVersions(needs: Needs, items: InstalledItem[], { gameVersion }: Target): string[] | null {
  const all = items.map((item) => {
    const version = versionOf(needs, item)
    const isForGame = version ? version.game_versions.includes(gameVersion) : !item.project && new Set(`${item.file_name} ${item.embedded_metadata?.version}`.match(/\d+(?:\.\d+)+/g)).has(gameVersion)
    if (!isForGame) return ''
    return shortVersion(version?.version_number ?? item.embedded_metadata?.version ?? '', MOD_LOADERS, version?.game_versions ?? [gameVersion])
  })
  const isClear = all.every((one) => /^\d+(\.\d+)+$/.test(one)) && new Set(all.map((one) => one.split('.').length)).size === 1 && new Set(all).size === all.length
  return isClear ? all : null
}

function twins(needs: Needs, target: Target, inside: Inside): Problem[] {
  const mods = runningMods(needs)
  if (isBridged(mods)) return []
  const groups = new Map<string, InstalledItem[]>()
  for (const item of mods) {
    const file = insideOf(inside, item)
    const ids = [...(file?.ids ?? [])].sort().join(' ')
    if (!file?.loaders.length || !ids || NO_REAL_ID.test(ids) || !runsInside(file, target) || madeFor(needs, item, target, inside)) continue
    const known = groups.get(ids) ?? []
    if (!item.project || !known.some((other) => other.project?.id === item.project?.id)) groups.set(ids, [...known, item])
  }
  return [...groups].flatMap(([ids, items]): Problem[] => {
    const [first] = items
    if (!first || items.length < 2 || items.filter((item) => item.project).length > 1 || !items.every((item) => isNamedLike(first, item))) return []
    const versions = clearVersions(needs, items, target)
    const order = items.map((_, i) => i).sort((a, b) => (versions ? compareVersions(versions[a] ?? '', versions[b] ?? '') : 0))
    const named = items.find((item) => item.project) ?? first
    return [{ kind: 'twin', keys: [`double:${ids}`], title: named.project?.title ?? named.embedded_metadata?.name ?? named.file_name, items: order.flatMap((i) => items[i] ?? []), versions: versions && order.map((i) => versions[i] ?? '') }]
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

type Files = ReadonlyMap<string, Version[] | null>

const renderersIn = (needs: Needs) => needs.items.filter((item) => item.project_type === 'mod' && (RENDERERS.includes(item.project?.id ?? '') || (!item.project && RENDERER_NAMES.test(spelled(item)))))

export function fitsRenderer(needs: Needs, version: Version, files: Files = new Map()): boolean {
  const renderers = renderersIn(needs)
  const required = (version.dependencies ?? []).filter(({ dependency_type }) => dependency_type === 'required')
  const isThere = (pin: string) => renderers.every((item) => item.enabled && item.version?.id === pin)
  const canCome = (pin: string) => RENDERERS.some((id) => files.get(id)?.some((one) => one.id === pin && !atOdds(needs, one)))
  return required.length > 0 && !atOdds(needs, version) && required.every(({ version_id: pin }) => !!pin && (renderers.length ? isThere(pin) : canCome(pin)))
}

export function shaderModFor(needs: Needs, files: Files): ShaderMod | null | undefined {
  const there = SHADER_MODS.flatMap((mod) => {
    const [best, ...older] = bestFirst(files.get(mod.id) ?? [])
    return best ? [{ ...mod, version: [best, ...(renderersIn(needs).length ? older : [])].find((version) => fitsRenderer(needs, version, files)) ?? null }] : []
  })
  return there.find(({ version }) => version) ?? there[0] ?? (SHADER_MODS.every(({ id }) => files.get(id)) ? null : undefined)
}

const needKey = (item: Item, project: string) => `need:${item.project?.id}:${project}`

function newestFirst(needs: Needs, target: Target, items: Item[]): Item[] {
  const rank = (item: Item) => `${versionOf(needs, item)?.game_versions.includes(target.gameVersion) ? 1 : 0} ${versionOf(needs, item)?.date_published ?? ''}`
  return [...items].sort((a, b) => (rank(a) < rank(b) ? 1 : rank(a) > rank(b) ? -1 : 0))
}

export function findProblems(needs: Needs, target: Target, projects: ReadonlyMap<string, Project | null>, ignored: (key: string) => boolean, inside: Inside = NOTHING, unmet = unmetNeeds(needs, target)): Problem[] {
  const mods = activeMods(needs, target)
  const lacks = surelyLacks(needs, target, inside)
  const problems: Problem[] = []

  for (const [id, { by: all, off }] of unmet) {
    const project: Project | null | undefined = off?.project ?? projects.get(id)
    const by = project ? all.filter((item) => !ignored(needKey(item, id)) && (!project.isOnlyPack || item.project_type === 'datapack') && lacks(item, project, off)) : []
    const keys = by.map((item) => needKey(item, id))
    if (project && by.length) problems.push(off ? { kind: 'off', keys, by, item: off } : { kind: 'missing', keys, by, project })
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

  problems.push(...twins(needs, target, inside).filter(({ keys }) => !keys.some(ignored)))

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
  return [...problems, ...foreignMods(needs, target, inside).filter(({ keys }) => !keys.some(ignored)), ...idleShaders(needs, target, ignored)]
}
