import type { PublicApi, ReadyApi } from '../../../loader/src/api.ts'
import { fittingVersions } from '../../shared/add.ts'
import { loaderName } from '../../shared/content.ts'
import { quiltOwn } from '../../shared/needs.ts'
import { strings } from './strings.ts'

const MAX_LOOKUPS = 100
const NEWEST = 20
const KINDS = ['mod', 'datapack', 'shader', 'resourcepack']
const TYPES = ['required', 'optional', 'incompatible', 'embedded'] as const

export type DependencyType = (typeof TYPES)[number]

export interface Dependency {
  projectId: string | null
  versionId: string | null
  fileName: string | null
  type: DependencyType
  loaders: string[]
}

export interface Page {
  id: string
  project_types: string[]
}

export interface Instance {
  id: string
  loader: string
  game_version: string
  link?: { project_id?: string | null } | null
  shared_instance?: { role?: string } | null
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
  loaders: string[]
  dependencies?: Array<{ project_id?: string | null; version_id?: string | null; file_name?: string | null; dependency_type: string }>
}

export const typeRank = (type: DependencyType) => TYPES.indexOf(type)
export const typeWords = ({ type, loaders }: { type: DependencyType; loaders: string[] }): string => (loaders.length ? strings.typeOnSome({ type: strings[type], loaders: loaders.map(loaderName).join(', ') }) : strings[type])
export const dependencyKey = (d: Dependency) => d.projectId ?? d.versionId ?? d.fileName ?? ''

export function readDependencies(version: Version | undefined): Dependency[] {
  if (version && !Array.isArray(version.dependencies)) throw new Error('version without a list of dependencies')
  return (version?.dependencies ?? []).flatMap((d) => {
    const type = TYPES.find((t) => t === d.dependency_type)
    if (!type || !(d.project_id || d.version_id || d.file_name)) return []
    return [{ projectId: d.project_id ?? null, versionId: d.version_id ?? null, fileName: d.file_name ?? null, type, loaders: [] }]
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

async function versionFor(app: ReadyApi, { id, project_types }: Page, { loader, game_version: gameVersion }: Instance): Promise<Version | undefined> {
  const target = { loader, gameVersion }
  const type = KINDS.find((kind) => project_types.includes(kind) && !(kind === 'mod' && loader === 'vanilla'))
  if (!type) return undefined
  const version = (await fittingVersions(app, [{ project: id, type }], target)).get(id)
  if (!version) return undefined
  const ownOf = (d: { project_id?: string | null; version_id?: string | null }) => (d.project_id && !d.version_id ? quiltOwn(loader, d.project_id) : undefined)
  const needs = version.dependencies ?? []
  const own = await fittingVersions(app, needs.flatMap((d) => ownOf(d) ?? []).map((project) => ({ project, type })), target)
  return { ...version, dependencies: needs.map((d) => ({ ...d, project_id: own.get(ownOf(d) ?? '')?.project_id ?? d.project_id ?? null })) }
}

export function newestOfEveryLoader(versions: Version[]): Version[] {
  const seen = new Set<string>()
  const newest = versions.flatMap((version) => {
    const loaders = version.loaders.filter((loader) => !seen.has(loader))
    for (const loader of loaders) seen.add(loader)
    return loaders.length ? [{ ...version, loaders }] : []
  })
  return newest.length ? newest : versions.slice(0, 1)
}

export async function fetchDirectDependencies(app: ReadyApi, page: Page, version: string | null, instance: Instance | null): Promise<Dependency[]> {
  const api = app.publicApi
  const base = `/v2/project/${encodeURIComponent(page.id)}/version`
  const shown = version ? await api.get<Version>(`${base}/${encodeURIComponent(version)}`) : instance && (await versionFor(app, page, instance))
  const versions = shown ? [shown] : await api.get<Version[]>(`${base}?include_changelog=false&limit=${NEWEST}`)
  if (!Array.isArray(versions)) throw new Error('the answer is not a list of versions')
  const newest = shown ? versions : newestOfEveryLoader(versions)
  const found = await fillProjectIds(api, newest.flatMap((one) => readDependencies(one).map((d) => ({ ...d, loaders: one.loaders }))))
  const merged = new Map<string, Dependency>()
  for (const dependency of found.sort((a, b) => typeRank(a.type) - typeRank(b.type))) {
    const known = merged.get(dependencyKey(dependency))
    if (!known) merged.set(dependencyKey(dependency), dependency)
    else if (known.type === dependency.type) known.loaders = [...new Set([...known.loaders, ...dependency.loaders])]
  }
  const all = new Set(newest.flatMap(({ loaders }) => loaders))
  return [...merged.values()].map((dependency) => (dependency.loaders.length < all.size ? dependency : { ...dependency, loaders: [] }))
}
