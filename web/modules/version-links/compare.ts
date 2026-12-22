import type { PublicApi } from '../../loader/src/api.ts'

interface Version {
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

const PAGE_SIZE = 50
const MAX_PAGES = 5

const overlaps = (a: string[], b: string[]) => a.some((value) => b.includes(value))

function primaryJarId(version: Version): string | null {
  const file = version.files.find((f) => f.primary) ?? version.files[0]
  return file?.id && file.filename.toLowerCase().endsWith('.jar') ? file.id : null
}

function modsrcUrl(projectId: string, ...fileIds: string[]): string {
  return `https://modsrc.dev/1/${[projectId, ...fileIds].map(encodeURIComponent).join('/')}`
}

async function fetchPrevious(api: PublicApi, base: string, current: Version, alive: () => boolean): Promise<Version | null> {
  const published = Date.parse(current.date_published)
  const isPrevious = (v: Version) => Date.parse(v.date_published) < published && overlaps(v.loaders, current.loaders) && overlaps(v.game_versions, current.game_versions) && primaryJarId(v) !== null
  const list = (value: string[]) => encodeURIComponent(JSON.stringify(value))
  const filtered = `${base}?include_changelog=false&loaders=${list(current.loaders)}&game_versions=${list(current.game_versions)}&limit=${PAGE_SIZE}`
  for (let number = 0; number < MAX_PAGES; number++) {
    const page = await api.get<Version[]>(number ? `${filtered}&offset=${number * PAGE_SIZE}` : filtered)
    const [previous] = page.filter(isPrevious).sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))
    if (previous) return previous
    if (page.length < PAGE_SIZE || !alive()) return null
  }
  return null
}

export async function fetchVersionLinks(api: PublicApi, project: string, id: string, alive: () => boolean): Promise<VersionLinks | null> {
  const base = `/v2/project/${encodeURIComponent(project)}/version`
  const current = await api.get<Version>(`${base}/${encodeURIComponent(id)}`)
  const fileId = primaryJarId(current)
  if (!fileId || !alive()) return null
  const previous = await fetchPrevious(api, base, current, alive)
  const previousFileId = previous && primaryJarId(previous)
  return {
    versionNumber: current.version_number,
    decompile: modsrcUrl(current.project_id, fileId),
    compare: previousFileId ? { url: modsrcUrl(current.project_id, previousFileId, fileId), previous: previous.version_number } : null,
  }
}
