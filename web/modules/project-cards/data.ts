import type { PublicApi } from '../../loader/src/api.ts'

export interface Project {
  id: string
  slug: string
  name: string
  project_types: string[]
  monetization_status?: string
}

export interface Modpack {
  project_id: string
  title: string
  icon_url?: string | null
}

export interface Command {
  manager: string
  text: string
}

export interface Links {
  slicer: string | null
  modsrc: string | null
}

interface VersionFile {
  id?: string | null
  url: string
  filename: string
  primary: boolean
}

interface Version {
  files: VersionFile[]
}

const MODPACK_LIMIT = 20
const PAGE_TYPES = ['mod', 'plugin', 'datapack', 'shader', 'resourcepack', 'modpack']
const PACKABLE_TYPES = ['mod', 'datapack', 'shader', 'resourcepack']
const JAR_TYPES = ['mod', 'plugin']
const COMMAND_SAFE = /^[a-zA-Z0-9_][a-zA-Z0-9._-]*$/
const CDN = 'https://cdn.modrinth.com'

const hasType = (project: Project, types: string[]) => project.project_types.some((type) => types.includes(type))

export const onCdn = (url: string | null | undefined): url is string => !!url && URL.canParse(url) && new URL(url).origin === CDN

export async function fetchModpacks(api: PublicApi, project: Project): Promise<Modpack[]> {
  if (!hasType(project, PACKABLE_TYPES)) return []
  const filter = `compatible_dependency_project_ids = \`${project.id}\` AND project_types = \`modpack\``
  const answer = await api.get<{ hits: Modpack[] }>(`/v2/search?index=downloads&limit=${MODPACK_LIMIT}&new_filters=${encodeURIComponent(filter)}`)
  if (!Array.isArray(answer.hits)) throw new Error('search answer without hits')
  return answer.hits
}

export async function fetchDecompilerLinks(api: PublicApi, project: Project, route: string, versionId: string): Promise<Links | null> {
  if (!hasType(project, JAR_TYPES)) return null
  const base = `/v2/project/${encodeURIComponent(route)}/version`
  const [version] = versionId ? [await api.get<Version>(`${base}/${encodeURIComponent(versionId)}`)] : await api.get<Version[]>(`${base}?include_changelog=false&limit=1`)
  const file = version?.files.find((f) => f.primary) ?? version?.files[0]
  if (!file || !file.filename.toLowerCase().endsWith('.jar')) return null
  return {
    slicer: onCdn(file.url) ? `https://slicer.run/?url=${encodeURIComponent(file.url)}` : null,
    modsrc: file.id ? `https://modsrc.dev/1/${encodeURIComponent(project.id)}/${encodeURIComponent(file.id)}` : null,
  }
}

export function installCommands(project: Project): Command[] {
  const name = [project.slug, project.id].find((value) => COMMAND_SAFE.test(value))
  if (!name) return []
  const commands: Command[] = []
  if (hasType(project, PACKABLE_TYPES)) commands.push({ manager: 'packwiz', text: `packwiz mr add ${name}` })
  if (hasType(project, ['mod'])) commands.push({ manager: 'Ferium', text: `ferium add ${name}` })
  if (hasType(project, ['modpack'])) commands.push({ manager: 'Ferium', text: `ferium modpack add ${name}` })
  if (hasType(project, PACKABLE_TYPES)) commands.push({ manager: 'Pakku', text: `pakku add prj --mr ${name}` })
  return commands
}

export function monetization(project: Project): 'monetized' | 'notMonetized' | 'monetizationDisabled' | null {
  if (!hasType(project, PAGE_TYPES)) return null
  if (project.monetization_status === 'monetized') return 'monetized'
  if (project.monetization_status === 'force-demonetized') return 'monetizationDisabled'
  return project.monetization_status === 'demonetized' ? 'notMonetized' : null
}

export function embedUrl(project: Project): string | null {
  const type = project.project_types.find((t) => PAGE_TYPES.includes(t))
  return type ? `https://modfolio.creeperkatze.dev/?url=${encodeURIComponent(`https://modrinth.com/${type}/${encodeURIComponent(project.slug)}`)}` : null
}
