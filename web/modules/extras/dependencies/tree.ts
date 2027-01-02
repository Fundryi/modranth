import type { PublicApi } from '../../../loader/src/api.ts'
import { dependencyKey, fetchProjects, fillProjectIds, readDependencies, typeRank } from './data.ts'
import type { Dependency, DependencyType, Project, Version } from './data.ts'
import { strings } from './strings.ts'

export const MAX_DEPTH = 4
export const MAX_DEPENDENCIES = 100

export interface TreeNode {
  key: string
  parent: string | null
  project: Project | null
  name: string
  depth: number
  type: DependencyType | null
  loaders: string[]
}

export interface TreeEdge {
  source: string
  target: string
  type: DependencyType
}

export interface Tree {
  nodes: TreeNode[]
  edges: TreeEdge[]
  cut: boolean
}

export async function resolveTree(api: PublicApi, project: string, direct: Dependency[], alive: () => boolean): Promise<Tree | null> {
  const root = await api.get<Project>(`/v2/project/${encodeURIComponent(project)}`)
  const nodes = new Map<string, TreeNode>([[root.id, { key: root.id, parent: null, project: root, name: root.title, depth: 0, type: null, loaders: [] }]])
  const edges = new Map<string, TreeEdge>()
  let cut = false
  let layer = [{ source: root.id, dependencies: direct }]

  for (let depth = 1; layer.length > 0; depth++) {
    const lookups = new Set<string>()
    const flat = layer
      .flatMap(({ source, dependencies }) => dependencies.filter((d) => d.type !== 'incompatible').map((d) => ({ source, ...d })))
      .filter(({ projectId, versionId }) => {
        if (projectId || !versionId || lookups.has(versionId)) return true
        if (lookups.size < MAX_DEPENDENCIES) return lookups.add(versionId)
        cut = true
        return false
      })
    if (flat.length === 0 || !alive()) break
    const known = await fillProjectIds(api, flat)
    const fresh: Dependency[] = []
    known.forEach((dependency, i) => {
      const { type } = dependency
      const source = flat[i]!.source
      const key = dependencyKey(dependency)
      if (key === source) return
      const node = nodes.get(key)
      if (!node) {
        if (depth > MAX_DEPTH || nodes.size > MAX_DEPENDENCIES) {
          cut = true
          return
        }
        nodes.set(key, { key, parent: source, project: null, name: dependency.fileName ?? strings.unknownProject, depth, type, loaders: dependency.loaders })
        fresh.push(dependency)
      } else if (node.type && depth === node.depth && typeRank(type) < typeRank(node.type)) node.type = type
      edges.set(`${source} ${key} ${type}`, { source, target: key, type })
    })
    if (fresh.length === 0 || !alive()) break

    const projects = await fetchProjects(api, fresh)
    if (!alive()) break
    const versionOf = new Map<string, string>()
    for (const dependency of fresh) {
      const found = projects.get(dependency.projectId ?? '')
      if (!found) continue
      const node = nodes.get(found.id)!
      node.project = found
      node.name = found.title
      const version = dependency.versionId ?? found.versions.at(-1)
      if (version) versionOf.set(found.id, version)
    }
    const versions = new Map((await api.getMany<Version>('/v2/versions?include_changelog=false', [...versionOf.values()])).map((v) => [v.id, v]))
    layer = [...versionOf].map(([source, id]) => ({ source, dependencies: readDependencies(versions.get(id)) }))
  }
  return alive() ? { nodes: [...nodes.values()], edges: [...edges.values()], cut } : null
}
