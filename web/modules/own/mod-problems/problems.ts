import { loadersFor, type Item, type Target, type Version } from '../../shared/content.ts'
import type { Needs } from '../../shared/needs.ts'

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
)

const NEEDS_MODS = ['mod', 'datapack', 'resourcepack']
const CAN_BE_NEEDED = ['mod', 'datapack']
const LOADER_WORDS = ['fabric', 'forge', 'neoforge', 'quilt', 'mc', 'minecraft', 'mod']
const SHORTEST_NAME = 4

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
  return problems
}
