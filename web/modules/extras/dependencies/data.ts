import type { PublicApi } from '../../../loader/src/api.ts'

const MAX_LOOKUPS = 100
const TYPES = ['required', 'optional', 'incompatible', 'embedded'] as const

export type DependencyType = (typeof TYPES)[number]

export interface Dependency {
  projectId: string | null
  versionId: string | null
  fileName: string | null
  type: DependencyType
}

export interface Project {
  id: string
  slug: string | null
  title: string
  icon_url: string | null
  versions: string[]
}

export interface Version {
  id: string
  project_id: string
  dependencies: Array<{ project_id?: string | null; version_id?: string | null; file_name?: string | null; dependency_type: string }>
}

export const typeRank = (type: DependencyType) => TYPES.indexOf(type)
export const dependencyKey = (d: Dependency) => d.projectId ?? d.versionId ?? d.fileName ?? ''

export function readDependencies(version: Version | undefined): Dependency[] {
  if (version && !Array.isArray(version.dependencies)) throw new Error('version without a list of dependencies')
  return (version ? version.dependencies : []).flatMap((d) => {
    const type = TYPES.find((t) => t === d.dependency_type)
    if (!type || !(d.project_id || d.version_id || d.file_name)) return []
    return [{ projectId: d.project_id ?? null, versionId: d.version_id ?? null, fileName: d.file_name ?? null, type }]
  })
}

export async function fillProjectIds(api: PublicApi, dependencies: Dependency[]): Promise<Dependency[]> {
  const ids = [...new Set(dependencies.flatMap((d) => (!d.projectId && d.versionId ? [d.versionId] : [])))].slice(0, MAX_LOOKUPS)
  if (ids.length === 0) return dependencies
  const owners = new Map((await api.getMany<Version>('/v2/versions?include_changelog=false', ids)).map((v) => [v.id, v.project_id]))
  return dependencies.map((d) => (!d.projectId && d.versionId ? { ...d, projectId: owners.get(d.versionId) ?? null } : d))
}

export async function fetchProjects(api: PublicApi, dependencies: Dependency[]): Promise<Map<string, Project>> {
  const projects = await api.getMany<Project>('/v2/projects', dependencies.flatMap((d) => d.projectId ?? []))
  return new Map(projects.map((p) => [p.id, p]))
}

export async function fetchDirectDependencies(api: PublicApi, project: string, version: string | null): Promise<Dependency[]> {
  const base = `/v2/project/${encodeURIComponent(project)}/version`
  const versions = version
    ? [await api.get<Version>(`${base}/${encodeURIComponent(version)}`)]
    : await api.get<Version[]>(`${base}?include_changelog=false&limit=1`)
  if (!Array.isArray(versions)) throw new Error('the answer is not a list of versions')
  const [found] = versions
  const byRank = (await fillProjectIds(api, readDependencies(found))).sort((a, b) => typeRank(a.type) - typeRank(b.type))
  const seen = new Set<string>()
  return byRank.filter((d) => !seen.has(dependencyKey(d)) && seen.add(dependencyKey(d)))
}
