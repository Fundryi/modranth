import type { FeatureApi } from '../shared/features/contract.ts'
import type { PublicApi } from '../shared/features/public-api.ts'
import { requestClient } from './host.ts'

const MAX_PROJECTS = 1024

export interface Collection {
  id: string
  name: string
  projects: string[]
}

export type EditOutcome = 'done' | 'full'

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === 'string')

const isCollection = (value: unknown): value is Collection => {
  const { id, name, projects } = (value ?? {}) as Record<string, unknown>
  return typeof id === 'string' && typeof name === 'string' && isStrings(projects)
}

export async function loadProjectId(publicApi: PublicApi, ref: string): Promise<string> {
  const { id } = await publicApi.get<{ id?: unknown }>(`/v2/project/${encodeURIComponent(ref)}`)
  if (typeof id !== 'string') throw new Error('project without id')
  return id
}

export async function loadCollections(app: FeatureApi, userId: string): Promise<Collection[]> {
  const answer = await app.callClient<unknown>('users_v2', 'getCollections', userId)
  if (!Array.isArray(answer) || !answer.every(isCollection)) throw new Error('unexpected collections')
  return answer.map(({ id, name, projects }) => ({ id, name, projects }))
}

export async function loadFollows(app: FeatureApi, userId: string): Promise<Set<string>> {
  const answer = await app.callClient<unknown>('users_v2', 'getFollowedProjects', userId)
  const ids = Array.isArray(answer) ? answer.map((project: { id?: unknown } | null) => project?.id) : null
  if (!isStrings(ids)) throw new Error('unexpected followed projects')
  return new Set(ids)
}

export async function editCollection(app: FeatureApi, userId: string, collection: Collection, projectId: string, add: boolean): Promise<EditOutcome> {
  const fresh = await app.callClient<{ projects?: unknown } | null>('collections', 'get', collection.id)
  const projects = fresh?.projects
  if (!isStrings(projects)) throw new Error('unexpected collection')
  collection.projects = projects
  if (projects.includes(projectId) === add) return 'done'
  const next = add ? [...projects, projectId] : projects.filter((id) => id !== projectId)
  if (next.length > MAX_PROJECTS) return 'full'
  if (app.user()?.id !== userId) throw new Error('account changed')
  await app.callClient('collections', 'edit', collection.id, { new_projects: next })
  collection.projects = next
  return 'done'
}

export const sendFollow = (app: FeatureApi, projectId: string, follow: boolean): Promise<unknown> => requestClient(app, follow ? 'POST' : 'DELETE', `/project/${projectId}/follow`)
