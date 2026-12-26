import type { Item } from '../../shared/content.ts'

export interface ContentFile {
  enabled: boolean
  locked: boolean
  project_type: string
  source_kind?: string | null
  metadata?: { project_id: string } | null
}

export interface Instance {
  id: string
  install_stage: string
  content_locked?: boolean
  quarantined?: boolean
  link?: unknown
  shared_instance?: unknown
  synced_options?: { resource_packs?: boolean; data_packs?: boolean }
}

export interface Installed {
  path: string
  enabled: boolean
  free: boolean
}

export const idle = (instance: Instance): boolean => instance.install_stage === 'installed' && !instance.content_locked && !instance.quarantined

export function readInstalled(files: Record<string, ContentFile>, instance: Instance, listed: Item[] | null): Map<string, Installed> {
  const managed = !!(instance.link || instance.shared_instance)
  const syncs: Record<string, boolean | undefined> = { resourcepack: instance.synced_options?.resource_packs, datapack: instance.synced_options?.data_packs }
  const installed = new Map<string, Installed>()
  for (const [path, file] of Object.entries(files)) {
    const project = file.metadata?.project_id
    if (!project) continue
    const twin = installed.get(project)
    const own = !managed || file.source_kind === 'local'
    const synced = !!syncs[file.project_type] && !listed?.some((item) => item.project?.id === project && !item.synced_pack)
    installed.set(project, { path, enabled: file.enabled || !!twin?.enabled, free: !twin && own && !synced && !file.locked })
  }
  return installed
}
