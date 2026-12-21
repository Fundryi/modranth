export interface Version {
  id: string
  project_id: string
  version_number: string
  date_published: string
  loaders: string[]
  game_versions: string[]
  files: Array<{ id?: string | null; filename: string; primary: boolean }>
}

export interface VersionLinks {
  versionNumber: string
  decompile: string
  compare: { url: string; previous: string } | null
}

const overlaps = (a: string[], b: string[]) => a.some((value) => b.includes(value))

function primaryJarId(version: Version): string | null {
  const file = version.files.find((f) => f.primary) ?? version.files[0]
  return file?.id && file.filename.toLowerCase().endsWith('.jar') ? file.id : null
}

function modsrcUrl(projectId: string, ...fileIds: string[]): string {
  return `https://modsrc.dev/1/${[projectId, ...fileIds].map(encodeURIComponent).join('/')}`
}

export function versionLinks(versions: Version[], id: string): VersionLinks | null {
  const current = versions.find((v) => v.id === id)
  const fileId = current && primaryJarId(current)
  if (!fileId) return null
  const published = Date.parse(current.date_published)
  const [previous] = versions
    .filter((v) => Date.parse(v.date_published) < published && overlaps(v.loaders, current.loaders) && overlaps(v.game_versions, current.game_versions) && primaryJarId(v))
    .sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))
  const previousFileId = previous && primaryJarId(previous)
  return {
    versionNumber: current.version_number,
    decompile: modsrcUrl(current.project_id, fileId),
    compare: previousFileId ? { url: modsrcUrl(current.project_id, previousFileId, fileId), previous: previous.version_number } : null,
  }
}
