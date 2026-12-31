import type { ReadyApi } from '../../../loader/src/api.ts'
import { loadersFor, loadVersions, type Item, type Version } from '../../shared/content.ts'
import { bestFile, newestBefore, runs, stateOf, type Entry, type State, type Support } from './ready.ts'

interface Project extends Support {
  id: string
}

export type Named = Item & { file_path: string; embedded_metadata?: { name?: string | null; version?: string | null } | null }

export interface Candidate extends Entry {
  item: Named
  name: string
  installed: string
}

export interface Check {
  judge(line: Candidate, target: string): State
  fit(line: Candidate, target: string): Version | undefined
  load(target: string, seen: () => void, wanted: () => boolean): Promise<void>
}

const CHECKED = ['mod', 'datapack']
const MAX_PROJECTS = 100
const OLDER_VERSIONS = 3

const hasLists = (entry: Support): boolean => Array.isArray(entry.game_versions) && Array.isArray(entry.loaders)

export const versionNow = ({ version, embedded_metadata: inside }: Named): string => version?.version_number ?? inside?.version ?? ''

export const candidates = (items: Named[], loader: string): Candidate[] =>
  items
    .filter((item) => CHECKED.includes(item.project_type) && !item.installing)
    .map((item) => ({
      item,
      type: item.project_type,
      project: item.project?.id ?? null,
      loaders: loadersFor(loader, item.project_type),
      name: item.project?.title ?? item.embedded_metadata?.name ?? item.file_name.replace(/\.disabled$/, ''),
      installed: item.version?.id ?? '',
    }))

export function createCheck(api: ReadyApi, lines: Candidate[], order: string[]): Check {
  let installed: Map<string, Version> | null = null
  let projects: Map<string, Project> | null = null
  const found = new Map<string, Version[]>()
  const asked = new Set<string>()
  const askedKey = (line: Candidate, target: string) => `${target} ${line.project} ${line.loaders}`

  const judge = (line: Candidate, target: string): State =>
    line.project && (!installed || !projects)
      ? { kind: 'looking' }
      : stateOf(line, target, { order, installed: installed?.get(line.installed), project: projects?.get(line.project ?? ''), found: found.get(line.project ?? '') ?? [], asked: asked.has(askedKey(line, target)) })

  const ask = async (part: Candidate[], wanted: string[], target: string) => {
    const lists = { project_ids: [...new Set(part.map((line) => line.project))].sort(), loaders: part[0]?.loaders, game_versions: wanted }
    const query = Object.entries(lists).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
    const answer = await api.publicApi.get<Version[]>(`/v2/versions?${query.join('&')}&include_changelog=false`)
    for (const version of answer.filter(hasLists).sort((a, b) => b.date_published.localeCompare(a.date_published))) {
      const known = found.get(version.project_id)
      if (known) known.push(version)
      else found.set(version.project_id, [version])
    }
    for (const line of part) asked.add(askedKey(line, target))
  }

  const askAll = async (target: string, seen: () => void): Promise<boolean> => {
    const groups = new Map<string, { lines: Candidate[]; wanted: Set<string> }>()
    for (const line of lines) {
      const project = judge(line, target).kind === 'looking' && projects?.get(line.project ?? '')
      const version = project && (project.game_versions.includes(target) ? target : newestBefore(target, order, project))
      if (!version) continue
      const key = `${line.loaders} ${version === target}`
      const group = groups.get(key) ?? { lines: [], wanted: new Set() }
      groups.set(key, group)
      group.lines.push(line)
      group.wanted.add(version)
    }
    const parts = [...groups.values()].flatMap((group) =>
      Array.from({ length: Math.ceil(group.lines.length / MAX_PROJECTS) }, (_, i) => ask(group.lines.slice(i * MAX_PROJECTS, (i + 1) * MAX_PROJECTS), order.filter((version) => group.wanted.has(version)).slice(0, OLDER_VERSIONS), target).then(seen)),
    )
    await Promise.all(parts)
    return parts.length > 0
  }

  return {
    judge,
    fit(line, target) {
      const now = installed?.get(line.installed)
      return runs(now, target, line.loaders) ? now : bestFile(found.get(line.project ?? '') ?? [], target, line.loaders)
    },
    async load(target, seen, wanted) {
      const loadInstalled = async () => {
        installed ??= await loadVersions(api, lines.flatMap((line) => line.installed || []))
      }
      const loadProjects = async () => {
        projects ??= new Map((await api.publicApi.getMany<Project>('/v2/projects', lines.flatMap((line) => line.project ?? []).sort())).filter(hasLists).map((project) => [project.id, project]))
      }
      await Promise.all([loadInstalled(), loadProjects()])
      do seen()
      while (wanted() && (await askAll(target, seen)))
    },
  }
}
