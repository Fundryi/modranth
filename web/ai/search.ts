import { compareVersions } from '../loader/src/facts.ts'
import { loadersOf } from '../modules/shared/add.ts'
import type { Version } from '../modules/shared/content.ts'
import { hiddenFilter, hiddenIn } from '../modules/shared/hidden.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { readInstance, readItems } from './instances.ts'
import { kindOf, readProject, type Project } from './plan.ts'
import { readGames, readLoaders } from './releases.ts'

interface Hit {
  project_id: string
  slug: string
  title: string
  author: string
  description: string
  downloads: number
}

interface Page extends Project {
  body: string
  downloads: number
  updated: string
  game_versions: string[]
  license?: { id: string; name?: string }
  source_url?: string | null
  issues_url?: string | null
  wiki_url?: string | null
  discord_url?: string | null
}

const TYPES = ['mod', 'modpack', 'resourcepack', 'shader', 'datapack']
const WITH_LOADER = ['mod', 'modpack']
const MOST = 10
const MOST_VERSIONS = 12
const MOST_OTHERS = 5
const MOST_TEXT = 4000
const MOST_CHANGELOG = 2000
const MOST_RELEASES = 20

const clip = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most)}…` : text)

const plain = (markdown: string): string =>
  markdown
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/^#{1,6} +/gm, '')
    .replace(/\*\*|__|`{1,3}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

async function readTarget(app: App, args: Args) {
  const instance = args.id ? await readInstance(app, args) : null
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null)
  return { instance, minecraft: text(args.minecraft) ?? instance?.game_version ?? null, loader: text(args.loader) ?? instance?.loader ?? null }
}

async function readReleases(app: App, args: Args): Promise<string[]> {
  if (args.of === 'minecraft') return (await readGames(app)).filter(({ type }) => type === 'release').map(({ id }) => id).slice(0, MOST_RELEASES)
  if (args.of !== 'loader') throw new Refusal('BAD_REQUEST', '"of" is minecraft or loader.')
  const { minecraft, loader } = await readTarget(app, args)
  if (!minecraft || !loader) throw new Refusal('BAD_REQUEST', '"minecraft" and "loader" are needed.')
  return (await readLoaders(app, loader, minecraft)).map(({ id }) => id).slice(0, MOST_RELEASES)
}

export const searchHands = (app: App): Record<string, Hand> => ({
  async search(args) {
    const query = typeof args.query === 'string' ? args.query : ''
    const type = args.type ?? 'mod'
    if (typeof type !== 'string' || !TYPES.includes(type)) throw new Refusal('BAD_REQUEST', `"type" is one of ${TYPES.join(', ')}.`)
    const { instance, minecraft, loader } = await readTarget(app, args)
    const limit = typeof args.limit === 'number' ? Math.min(Math.max(Math.floor(args.limit), 1), MOST) : MOST
    const fitting = [...(minecraft ? [[`versions:${minecraft}`]] : []), ...(loader && WITH_LOADER.includes(type) ? [loadersOf(type, loader).map((one) => `categories:${one}`)] : [])]
    const hidden = hiddenIn(type)
    const leftOut = hidden.length ? `&new_filters=${encodeURIComponent(hiddenFilter(hidden))}` : ''
    const find = async (facets: string[][]) => (await app.api().publicApi.get<{ hits: Hit[] }>(`/v2/search?query=${encodeURIComponent(query)}&index=${query ? 'relevance' : 'downloads'}&limit=${limit}&facets=${encodeURIComponent(JSON.stringify([[`project_type:${type}`], ...facets]))}${leftOut}`)).hits
    const [items, good] = await Promise.all([instance ? readItems(app, instance) : [], find(fitting)])
    const known = new Set(good.map((hit) => hit.project_id))
    const others = fitting.length && good.length < limit ? (await find([])).filter((hit) => !known.has(hit.project_id)) : []
    const installed = new Set(items.flatMap((item) => item.project?.id ?? []))
    return {
      ...(hidden.length && { hidden_by_the_user: hidden }),
      projects: [...good, ...others].slice(0, limit).map((hit) => ({ project: hit.project_id, slug: hit.slug, name: hit.title, author: hit.author, about: hit.description, downloads: hit.downloads, ...(fitting.length && { fits: known.has(hit.project_id) }), ...(instance && { installed: installed.has(hit.project_id) }) })),
    }
  },
  async versions(args) {
    if (args.of !== undefined && args.of !== null) return { versions: await readReleases(app, args) }
    if (args.version) {
      const id = textOf(args, 'version')
      const one = (await app.api().publicApi.getMany<Version>('/v2/versions?include_changelog=true', [id]))[0]
      if (!one) throw new Refusal('NOT_FOUND', `There is no version with the id "${id}".`)
      return { version: one.id, project: one.project_id, number: one.version_number, at: one.date_published, channel: one.version_type, changelog: clip(plain(one.changelog ?? ''), MOST_CHANGELOG) }
    }
    const { publicApi } = app.api()
    const { minecraft, loader } = await readTarget(app, args)
    const project = await readProject(app, textOf(args, 'project'))
    if (!project) throw new Refusal('NOT_FOUND', 'There is no such project on Modrinth.')
    const loaders = loader ? loadersOf(kindOf(project), loader) : null
    const fits = (version: Version) => (!minecraft || version.game_versions.includes(minecraft)) && (!loaders || version.loaders.some((one) => loaders.includes(one)))
    const lists = Object.entries({ game_versions: minecraft && [minecraft], loaders }).flatMap(([name, list]) => (list ? [`${name}=${encodeURIComponent(JSON.stringify(list))}&`] : []))
    const fitting = (await publicApi.get<Version[]>(`/v2/project/${project.id}/version?${lists.join('')}include_changelog=false`))
      .filter(fits)
      .sort((a, b) => b.date_published.localeCompare(a.date_published))
    const others = fitting.length || !lists.length ? [] : [...(await publicApi.get<Version[]>(`/v2/project/${project.id}/version?include_changelog=false`))].sort((a, b) => b.date_published.localeCompare(a.date_published)).slice(0, MOST_OTHERS)
    const found = fitting.length ? fitting.slice(0, MOST) : others
    const needed = [...new Set(found.flatMap((version) => (version.dependencies ?? []).flatMap((need) => need.project_id ?? [])))]
    const names = new Map((needed.length ? await publicApi.getMany<Project>('/v2/projects', needed) : []).map(({ id, title }) => [id, title]))
    return {
      found: fitting.length,
      versions: found.map((version) => ({
        version: version.id,
        number: version.version_number,
        at: version.date_published,
        channel: version.version_type,
        ...(others.length && { fits: false, minecraft: version.game_versions.slice(-MOST_OTHERS), loaders: version.loaders }),
        needs: (version.dependencies ?? []).map((need) => ({ project: need.project_id ?? null, name: names.get(need.project_id ?? '') ?? need.file_name ?? null, kind: need.dependency_type })),
      })),
      ...(others.length && { notes: ['No version is made for this Minecraft and loader. These are the newest for others. manage_mods takes one anyway when it is named as version, but the game may not start with it.'] }),
    }
  },
  async project(args) {
    const page = (await readProject(app, textOf(args, 'project'))) as Page | undefined
    if (!page) throw new Refusal('NOT_FOUND', 'There is no such project on Modrinth.')
    const facets = encodeURIComponent(JSON.stringify([[`project_id:${page.id}`]]))
    const author = await app.api().publicApi.get<{ hits: Hit[] }>(`/v2/search?limit=1&facets=${facets}`).then(({ hits }) => hits[0]?.author ?? null, () => null)
    const links = Object.fromEntries(Object.entries({ source: page.source_url, issues: page.issues_url, wiki: page.wiki_url, discord: page.discord_url }).filter(([, url]) => url))
    return {
      project: page.id,
      slug: page.slug,
      name: page.title,
      type: kindOf(page),
      author,
      about: page.description,
      text: clip(plain(page.body ?? ''), MOST_TEXT),
      downloads: page.downloads,
      updated: page.updated,
      minecraft: page.game_versions.filter((version) => /^\d+(?:\.\d+)+$/.test(version)).sort((a, b) => compareVersions(b, a)).slice(0, MOST_VERSIONS),
      loaders: page.loaders ?? [],
      license: page.license?.id ?? null,
      links,
    }
  },
})
