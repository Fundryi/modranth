import type { ReadyApi } from '../../../loader/src/api.ts'
import { loadVersions } from '../../shared/content.ts'

export type Kind = 'mod' | 'resourcepack' | 'shader'

export interface Project {
  id: string
  slug: string | null
  title: string
  description: string
  icon: string | null
  kind: Kind
  library: boolean
  downloads: number
}

interface Answer {
  id?: string
  project_id?: string
  slug?: string | null
  title: string
  description?: string
  icon_url?: string | null
  project_type: string
  categories?: string[]
  downloads?: number
}

export interface Names {
  project(id: string): Project | undefined
  number(version: string): string | undefined
  isGone(id: string): boolean
  loadProjects(ids: string[]): Promise<void>
  loadNumbers(ids: string[]): Promise<void>
  sorted(ids: Iterable<string>): string[]
}

const PACKET = 100

const packets = (ids: string[]): string[][] => Array.from({ length: Math.ceil(ids.length / PACKET) }, (_, i) => ids.slice(i * PACKET, (i + 1) * PACKET))

function read(answer: Answer): Project | null {
  const id = answer.project_id ?? answer.id
  if (!id || typeof answer.title !== 'string') return null
  const { slug, title, description, icon_url, project_type, categories, downloads } = answer
  const kind = project_type === 'resourcepack' || project_type === 'shader' ? project_type : 'mod'
  return { id, slug: slug || null, title, description: description ?? '', icon: icon_url || null, kind, library: !!categories?.includes('library'), downloads: downloads ?? 0 }
}

export function createNames(api: ReadyApi): Names {
  const projects = new Map<string, Project | null>()
  const numbers = new Map<string, string>()
  const coming = new Map<string, Promise<void>>()

  const keep = (answers: Answer[]) => {
    for (const project of answers.map(read)) if (project) projects.set(project.id, project)
  }
  const unknown = (ids: string[]) => ids.filter((id) => !projects.has(id))
  const ask = async (ids: string[]) => {
    await Promise.all(
      packets(ids).map(async (packet) => {
        const facets = JSON.stringify([packet.map((id) => `project_id:${id}`)])
        keep((await api.publicApi.get<{ hits: Answer[] }>(`/v2/search?limit=${PACKET}&facets=${encodeURIComponent(facets)}`)).hits)
      }),
    )
    const unlisted = unknown(ids)
    if (!unlisted.length) return
    keep(await api.publicApi.getMany<Answer>('/v2/projects', unlisted))
    for (const id of unknown(unlisted)) projects.set(id, null)
  }
  return {
    project: (id) => projects.get(id) ?? undefined,
    number: (version) => numbers.get(version),
    isGone: (id) => projects.get(id) === null,
    async loadProjects(ids) {
      const fresh = unknown(ids).filter((id) => !coming.has(id))
      const answer = ask(fresh).finally(() => {
        for (const id of fresh) coming.delete(id)
      })
      for (const id of fresh) coming.set(id, answer)
      await Promise.all(new Set([answer, ...ids.flatMap((id) => coming.get(id) ?? [])]))
    },
    async loadNumbers(ids) {
      const answers = await Promise.all(packets(ids.filter((id) => !numbers.has(id))).map((packet) => loadVersions(api, packet)))
      for (const [id, { version_number }] of answers.flatMap((answer) => [...answer])) numbers.set(id, version_number)
    },
    sorted: (ids) =>
      [...ids].sort((a, b) => {
        const [one, other] = [projects.get(a), projects.get(b)]
        return Number(one?.library ?? true) - Number(other?.library ?? true) || (other?.downloads ?? 0) - (one?.downloads ?? 0)
      }),
  }
}
