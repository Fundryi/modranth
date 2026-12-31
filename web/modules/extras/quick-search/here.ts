import type { ReadyApi } from '../../../loader/src/api.ts'
import type { Shape } from '../../../loader/src/ui/dom.ts'
import { iconUrl, onCdn } from '../../shared/cdn.ts'
import { loaderName } from '../../shared/content.ts'
import { strings, typeName } from './strings.ts'
import { hitType } from './tags.ts'

interface Instance {
  id: string
  name: string
  loader?: string
  game_version?: string
  icon_path?: string | null
  last_played?: string | null
}

interface SettingsActions {
  openSettings?(): void
  openProfile?(): void
  openSyncedOptions?(): void
  openInstanceDefaults?(tab: string): void
}

export interface Place {
  key: string
  title: string
  kind: string
  picture: { url: string } | { shapes: Shape[] } | null
  open(): void
}

type Version = { id: string; project_id: string; version_number: string }
type Project = { id: string; name: string; icon_url?: string | null; project_types?: string[] }

export type Link =
  | { kind: 'instance'; id: string }
  | { kind: 'user'; name: string; page: string }
  | { kind: 'version'; id: string }
  | { kind: 'project'; slug: string; type: string | null; page: string; version: string | null; query: Record<string, string[]> }

export type RemoteLink = Extract<Link, { kind: 'version' | 'project' }>

const INSTANCES = 3
const PAGES = 2
const FRAMES = 60
const PROJECT_TYPES = ['project', 'mod', 'modpack', 'resourcepack', 'datapack', 'plugin', 'shader', 'server']
const PROJECT_PAGES = ['versions', 'gallery']
const USER_PAGES = /^(mod|modpack|resourcepack|datapack|shader|plugin|server|collection)s$/i

const d = (...paths: string[]): Shape[] => paths.map((path) => ['path', { d: path }])

const SETTINGS: Array<{ name: string; shapes: Shape[]; open?(actions: SettingsActions): void }> = [
  { name: 'app.settings.tabs.appearance', shapes: d('M18.37 2.63 14 7l-1.59-1.59a2 2 0 0 0-2.82 0L8 7l9 9 1.59-1.59a2 2 0 0 0 0-2.82L17 10l4.37-4.37a2.12 2.12 0 1 0-3-3Z', 'M9 8c-2 3-4 3.5-7 4l8 10c2-1 6-5 6-7', 'M14.5 17.5 4.5 15') },
  { name: 'app.settings.tabs.features', shapes: d('M9 18h6', 'M10 22h4', 'M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14') },
  { name: 'app.settings.tabs.behavior', shapes: [...d('M14 17H5', 'M19 7h-9'), ['circle', { cx: '17', cy: '17', r: '3' }], ['circle', { cx: '7', cy: '7', r: '3' }]] },
  { name: 'app.settings.tabs.language', shapes: d('m5 8 6 6', 'm4 14 6-6 2-3', 'M2 5h12', 'M7 2h1', 'm22 22-5-10-5 10', 'M14 18h6') },
  { name: 'settings.profile.navigation-title', shapes: [...d('M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2'), ['circle', { cx: '12', cy: '7', r: '4' }]], open: (actions) => actions.openProfile?.() },
  { name: 'settings.social.title', shapes: d('M20.42 4.58a5.4 5.4 0 0 0-7.65 0l-.77.78-.77-.78a5.4 5.4 0 0 0-7.65 0C1.46 6.7 1.33 10.28 4 13l8 8 8-8c2.67-2.72 2.54-6.3.42-8.42z') },
  { name: 'app.settings.tabs.privacy', shapes: d('M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24', 'M1 1l22 22') },
  { name: 'app.settings.tabs.sandbox', shapes: d('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'), open: (actions) => actions.openInstanceDefaults?.('sandbox') },
  { name: 'app.settings.tabs.java-and-memory', shapes: d('M10 2v2', 'M14 2v2', 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1', 'M6 2v2'), open: (actions) => actions.openInstanceDefaults?.('java') },
  { name: 'app.settings.tabs.window', shapes: [['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2' }], ...d('M10 4v4', 'M2 8h20', 'M6 4v4')], open: (actions) => actions.openInstanceDefaults?.('window') },
  { name: 'app.settings.tabs.launch-hooks', shapes: d('m16 18 6-6-6-6', 'm8 6-6 6 6 6'), open: (actions) => actions.openInstanceDefaults?.('hooks') },
  { name: 'app.settings.tabs.syncing', shapes: d('M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'), open: (actions) => actions.openSyncedOptions?.() },
  { name: 'app.settings.tabs.resources', shapes: d('m12 14 4-4', 'M3.34 19a10 10 0 1 1 17.32 0') },
  { name: 'app.settings.tabs.troubleshooting', shapes: d('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z') },
]

const wordsOf = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}.]+/u)
    .filter(Boolean)

function fit(name: string, wanted: string[]): number {
  const words = wordsOf(name)
  if (!wanted.length || !wanted.every((part) => words.some((word) => word.startsWith(part)))) return 0
  const [whole, start] = [words.join(' '), wanted.join(' ')]
  return whole === start ? 3 : whole.startsWith(start) ? 2 : 1
}

const instancesOf = (app: ReadyApi) => app.contentQuery<Instance[]>(['instances', 'list']) ?? []

function instancePlace(app: ReadyApi, instance: Instance): Place {
  const url = iconUrl(instance.icon_path)
  return {
    key: `instance:${instance.id}`,
    title: instance.name,
    kind: strings.instance({ loader: loaderName(instance.loader ?? 'vanilla'), version: instance.game_version ?? '' }).trim(),
    picture: url ? { url } : null,
    open: () => app.push({ path: `/instance/${encodeURIComponent(instance.id)}` }),
  }
}

function clickTab(app: ReadyApi, name: string): void {
  let frames = 0
  const look = () => {
    const tab = [...document.querySelectorAll<HTMLElement>('[data-modal-root] button')].find((button) => (button.getAttribute('aria-label') ?? button.textContent)?.trim() === name)
    if (tab) tab.click()
    else if (++frames < FRAMES) requestAnimationFrame(look)
    else app.report('page of the settings not found')
  }
  requestAnimationFrame(look)
}

export function placesHere(app: ReadyApi, text: string): Place[] {
  const wanted = wordsOf(text)
  const best = <T>(all: T[], nameOf: (one: T) => string, count: number, later: (a: T, b: T) => number) =>
    all
      .map((one) => ({ one, fits: fit(nameOf(one), wanted) }))
      .filter(({ fits }) => fits)
      .sort((a, b) => b.fits - a.fits || later(a.one, b.one))
      .slice(0, count)
  const instances = best(instancesOf(app), ({ name }) => name, INSTANCES, (a, b) => (b.last_played ?? '').localeCompare(a.last_played ?? ''))
  const actions = app.rootProvide<SettingsActions>('modrinth:settingsActions')
  const named = SETTINGS.map((page) => ({ ...page, id: page.name, name: app.t(page.name) })).filter(({ id, name }) => id !== name)
  const pages = actions?.openSettings ? best(named, ({ name }) => name, PAGES, () => 0) : []
  return [
    ...instances.map(({ one, fits }) => ({ fits, place: instancePlace(app, one) })),
    ...pages.map(({ one: { id, name, shapes, open }, fits }) => ({
      fits,
      place: {
        key: `settings:${id}`,
        title: name,
        kind: strings.settingsPage,
        picture: { shapes },
        open() {
          if (open) return open(actions!)
          actions!.openSettings!()
          clickTab(app, name)
        },
      },
    })),
  ]
    .sort((a, b) => b.fits - a.fits)
    .map(({ place }) => place)
}

export function readLink(text: string): Link | null {
  if (/\s/.test(text)) return null
  try {
    const own = /^modrinth:\/\/(mod|modpack|server|version|launch\/instance)\/([^/?#]+)/i.exec(text)
    if (own) {
      const [, kind, id] = own.map(decodeURIComponent) as [string, string, string]
      if (kind.toLowerCase() === 'launch/instance') return { kind: 'instance', id }
      if (kind.toLowerCase() === 'version') return { kind: 'version', id }
      return { kind: 'project', slug: id, type: kind.toLowerCase(), page: '', version: null, query: {} }
    }
    const url = new URL(/^(www\.)?modrinth\.com\//i.test(text) ? `https://${text}` : text)
    if (!/^https?:$/.test(url.protocol) || !/^(www\.)?modrinth\.com$/.test(url.hostname)) return null
    const [first = '', slug, page = '', version] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    const type = first.toLowerCase()
    if (!slug) return null
    if (type === 'user') return { kind: 'user', name: slug, page: USER_PAGES.test(page) ? `/${page.toLowerCase()}` : '' }
    if (!PROJECT_TYPES.includes(type)) return null
    const query: Record<string, string[]> = {}
    for (const [name, value] of url.searchParams) (query[name] ??= []).push(value)
    return { kind: 'project', slug, type: type === 'project' ? null : type, page: PROJECT_PAGES.includes(page.toLowerCase()) ? page.toLowerCase() : '', version: page.toLowerCase() === 'version' && version ? version : null, query }
  } catch {
    return null
  }
}

const kindOf = (type: string | null): string => (type && type in typeName ? strings.fromLinkAs({ type: typeName[type as keyof typeof typeName] }) : strings.fromLink)

const linkPlace = (title: string, kind: string, url: string | null | undefined, open: () => void): Place => ({ key: 'link', title, kind, picture: onCdn(url) ? { url } : null, open })

export function placeSoon(app: ReadyApi, link: Link): Place | null {
  if (link.kind === 'instance') {
    const instance = instancesOf(app).find(({ id }) => id === link.id)
    return instance ? instancePlace(app, instance) : null
  }
  if (link.kind === 'user') return linkPlace(link.name, strings.userFromLink, null, () => app.push({ path: `/user/${encodeURIComponent(link.name)}${link.page}` }))
  if (link.kind === 'version') return linkPlace(link.id, strings.versionFromLink, null, () => {})
  return linkPlace(link.version ? `${link.slug} ${link.version}` : link.slug, link.version ? strings.versionFromLink : kindOf(link.type), null, () => {})
}

export async function placeOf(app: ReadyApi, link: RemoteLink): Promise<Place> {
  const read = <T>(path: string) => app.publicApi.get<T>(path)
  const version =
    link.kind === 'version'
      ? await read<Version>(`/v2/version/${encodeURIComponent(link.id)}`)
      : link.version
        ? await read<Version>(`/v2/project/${encodeURIComponent(link.slug)}/version/${encodeURIComponent(link.version)}`)
        : null
  if (version && !(version.id && version.project_id && version.version_number)) throw new TypeError('version without id, project or number')
  const project = await read<Project>(`/v3/project/${encodeURIComponent(version?.project_id ?? (link.kind === 'project' ? link.slug : ''))}`)
  if (!project.id || !project.name) throw new TypeError('project without id or name')
  const path = `/project/${encodeURIComponent(project.id)}`
  if (version) return linkPlace(`${project.name} ${version.version_number}`, strings.versionFromLink, project.icon_url, () => app.push({ path: `${path}/version/${encodeURIComponent(version.id)}` }))
  const { type, page, query } = link as Extract<Link, { kind: 'project' }>
  return linkPlace(project.name, kindOf(hitType({ project_type: type ?? '', all_project_types: project.project_types }, null)), project.icon_url, () => app.push({ path: page ? `${path}/${page}` : path, query }))
}
