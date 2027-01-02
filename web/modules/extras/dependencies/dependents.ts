import type { ReadyApi, RouteTarget } from '../../../loader/src/api.ts'
import { hiddenFilter, hiddenIn, hiddenQuery } from '../../shared/hidden.ts'
import type { Instance, Page } from './data.ts'

export interface Dependents {
  count: number
  fitting: boolean
  target: RouteTarget & { query: NonNullable<RouteTarget['query']> }
}

const FILTER_NAME = 'search.filter_type.compatible_dependency_project_ids'
const ON_A_CLIENT = ['client_only', 'client_only_server_optional', 'client_or_server_prefers_both', 'client_or_server']

const isOfServer = async ({ publicApi }: ReadyApi, { link }: Instance) => !!link?.project_id && !!(await publicApi.get<{ minecraft_server?: unknown }>(`/v3/project/${encodeURIComponent(link.project_id)}`).catch(() => null))?.minecraft_server

export async function fetchDependents(app: ReadyApi, page: Page, instance: Instance | null): Promise<Dependents | null> {
  if (!page.project_types.includes('mod') || app.t(FILTER_NAME) === FILTER_NAME) return null
  const hidden = hiddenIn('mod')
  const at = instance?.loader === 'vanilla' ? null : instance
  const filter = [
    `required_dependency_project_ids = \`${page.id}\``,
    'project_types = `mod`',
    ...(at ? [`game_versions = \`${at.game_version}\``, `categories = \`${at.loader}\``] : []),
    ...(at && (at.shared_instance?.role === 'member' || (await isOfServer(app, at))) ? [`(${ON_A_CLIENT.map((one) => `environment = \`${one}\``).join(' OR ')})`] : []),
    ...(hidden.length ? [hiddenFilter(hidden)] : []),
  ].join(' AND ')
  const { total_hits: count } = await app.publicApi.get<{ total_hits: number }>(`/v3/search?limit=1&new_filters=${encodeURIComponent(filter)}`)
  if (typeof count !== 'number') throw new Error('search answer without a number')
  return count ? { count, fitting: !!at, target: { path: '/browse/mod', query: { ...(at ? { i: at.id } : {}), dep: `required:${page.id}`, a: hiddenQuery(hidden, false) } } } : null
}
