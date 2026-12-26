import type { Item } from '../../shared/content.ts'
import { strings } from './strings.ts'

export type Format = 'versions' | 'links' | 'files'

export type Listed = Pick<Item, 'project_type' | 'file_name' | 'enabled' | 'project' | 'version'> & { embedded_metadata?: { name?: string | null; version?: string | null } | null }

export interface About {
  name: string
  minecraft: string
  loader: string
  loaderVersion: string | null
}

const KINDS = ['mod', 'resourcepack', 'datapack', 'shaderpack'] as const
const LOADERS: Record<string, string> = { neoforge: 'NeoForge', vanilla: '' }

const marked = (text: string): string => text.replace(/[\\`*_~|[\]<>]/g, '\\$&')
const loaderName = (loader: string): string => LOADERS[loader] ?? loader.charAt(0).toUpperCase() + loader.slice(1)
const fileName = (item: Listed): string => item.file_name.replace(/\.disabled$/, '')
const nameOf = (item: Listed): string => item.project?.title ?? item.embedded_metadata?.name ?? fileName(item)

function lineOf(item: Listed, format: Format): string {
  const version = item.version?.version_number ?? item.embedded_metadata?.version ?? ''
  const link = item.project && `https://modrinth.com/project/${item.project.slug ?? item.project.id}`
  const name = format === 'files' ? fileName(item) : format === 'links' ? (link ? `[${marked(nameOf(item))}](<${link}>)` : marked(nameOf(item))) : nameOf(item)
  const line = format === 'files' || !version ? name : `${name} ${format === 'links' ? marked(version) : version}`
  return `${format === 'links' ? '- ' : ''}${item.enabled ? line : strings.disabled({ line })}`
}

export function listText(about: About, items: readonly Listed[], format: Format): string {
  const loader = [loaderName(about.loader), about.loaderVersion].filter(Boolean).join(' ')
  const bold = (text: string) => (format === 'links' ? `**${marked(text)}**` : text)
  const head = LOADERS[about.loader] === '' ? strings.headVanilla({ name: about.name, minecraft: about.minecraft }) : strings.head({ name: about.name, minecraft: about.minecraft, loader })
  const kinds = { mod: strings.mods, resourcepack: strings.resourcePacks, datapack: strings.dataPacks, shaderpack: strings.shaders }
  const kindOf = (item: Listed) => KINDS.find((kind) => kind === item.project_type) ?? (item.project_type === 'shader' ? 'shaderpack' : 'mod')
  const groups = KINDS.flatMap((kind) => {
    const own = items.filter((item) => kindOf(item) === kind).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    return own.length ? [{ kind, lines: own.map((item) => lineOf(item, format)) }] : []
  })
  const titled = groups.some(({ kind }) => kind !== 'mod')
  return [bold(head), ...groups.map(({ kind, lines }) => [...(titled ? [bold(kinds[kind])] : []), ...lines].join('\n'))].join('\n\n')
}
