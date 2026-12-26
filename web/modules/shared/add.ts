import type { ReadyApi } from '../../loader/src/api.ts'
import { loadersFor, type Target, type Version } from './content.ts'

export const INSTALL = 'plugin:instance|instance_install_project_with_dependencies'

export interface Wanted {
  project: string
  type: string
}

interface InstanceEvent {
  event: string
  instance_id: string
  project_ids?: string[]
}

interface AppEvents {
  on(type: 'instance', handler: (event: InstanceEvent) => void): () => void
}

const MAX_PROJECTS = 100
const SLOWEST_MS = 5 * 60 * 1000

const fits = (version: Version, { gameVersion }: Target, loaders: string[], type: string): boolean =>
  version.game_versions.includes(gameVersion) && (!['mod', 'datapack'].includes(type) || version.loaders.some((loader) => loaders.includes(loader)))

export async function fittingVersions(api: ReadyApi, wanted: Wanted[], target: Target): Promise<Map<string, Version>> {
  const best = new Map<string, Version>()
  for (const type of new Set(wanted.map((entry) => entry.type))) {
    const ids = [...new Set(wanted.flatMap((entry) => (entry.type === type ? [entry.project] : [])))].sort()
    const loaders = loadersFor(target.loader, type)
    for (let i = 0; i < ids.length; i += MAX_PROJECTS) {
      const lists = { project_ids: ids.slice(i, i + MAX_PROJECTS), game_versions: [target.gameVersion], ...(['mod', 'datapack'].includes(type) ? { loaders } : {}) }
      const query = Object.entries(lists).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
      const found = (await api.publicApi.get<Version[]>(`/v2/versions?${query.join('&')}&include_changelog=false`)).filter((version) => fits(version, target, loaders, type))
      for (const version of found.sort((a, b) => b.date_published.localeCompare(a.date_published))) {
        const known = best.get(version.project_id)
        if (!known || (known.version_type !== 'release' && version.version_type === 'release')) best.set(version.project_id, version)
      }
    }
  }
  return best
}

export async function addProject(api: ReadyApi, instance: string, { project, type }: Wanted, version: Version): Promise<boolean> {
  const events = api.rootProvide<AppEvents>('modrinth:appEvents')
  if (typeof events?.on !== 'function') throw new Error('the events of the app are not reachable')
  let stop = () => {}
  let cancel = () => {}
  const finished = new Promise<boolean>((resolve) => {
    stop = events.on('instance', (event) => {
      if (event.instance_id !== instance || event.project_ids?.[0] !== project) return
      if (event.event === 'content_install_finished') resolve(true)
      if (event.event === 'content_install_failed') resolve(false)
    })
    cancel = api.after(SLOWEST_MS, () => resolve(false))
  })
  try {
    await api.appCommand(INSTALL, { instanceId: instance, request: { project_id: project, version_id: version.id, content_type: type } })
    return await finished
  } finally {
    stop()
    cancel()
  }
}
