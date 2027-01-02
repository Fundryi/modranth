import type { ReadyApi } from '../../../loader/src/api.ts'
import { onCdn } from '../../shared/cdn.ts'
import type { IconName } from './icons.ts'
import { strings } from './strings.ts'

const SITE = 'https://modrinth.com'
export const INBOX_PAGE = `${SITE}/dashboard/notifications`

export interface RawNotification {
  id: string
  type: string | null
  title: string
  text: string
  link: string
  read: boolean
  created: string
  body?: {
    type?: string
    project_id?: string
    version_id?: string
    report_id?: string
    organization_id?: string
    invited_by?: string
    role?: string
    server_name?: string
    shared_instance_name?: string
  } | null
}

export interface Entry {
  key: string
  items: RawNotification[]
}

type Target = { route: string } | { url: string }

export interface EntryView {
  title: string
  text: string
  image: string | null
  round: boolean
  icon: IconName
  tone: 'plain' | 'invite' | 'staff'
  target: Target
  answerable: boolean
}

interface Named {
  id: string
  slug: string
  name: string
  icon_url: string | null
}
interface Version {
  id: string
  project_id: string
  name: string
  version_number: string
}
interface User {
  id: string
  username: string
  avatar_url: string | null
}
interface Report {
  id: string
  item_id: string
  item_type: string
}

export interface Names {
  asked: Set<string>
  projects: Map<string, Named>
  organizations: Map<string, Named>
  versions: Map<string, Version>
  users: Map<string, User>
  reports: Map<string, Report>
}

export const createNames = (): Names => ({ asked: new Set(), projects: new Map(), organizations: new Map(), versions: new Map(), users: new Map(), reports: new Map() })

const typeOf = (n: RawNotification) => n.body?.type ?? n.type ?? ''

export function toEntries(notifications: readonly RawNotification[]): Entry[] {
  const updates = new Map<string, Entry>()
  const entries: Entry[] = []
  for (const n of [...notifications].sort((a, b) => Date.parse(b.created) - Date.parse(a.created))) {
    const project = typeOf(n) === 'project_update' ? n.body?.project_id : undefined
    const group = project ? updates.get(project) : undefined
    if (group) {
      group.items.push(n)
      continue
    }
    const entry = { key: n.id, items: [n] }
    if (project) updates.set(project, entry)
    entries.push(entry)
  }
  return entries
}

const VERSIONS_NAMED = 3
const IDS_PER_REQUEST = 50

export const inChunks = (ids: readonly string[]) => Array.from({ length: Math.ceil(ids.length / IDS_PER_REQUEST) }, (_, i) => ids.slice(i * IDS_PER_REQUEST, (i + 1) * IDS_PER_REQUEST))

export async function loadNames(app: ReadyApi, names: Names, entries: readonly Entry[]): Promise<void> {
  const api = app.publicApi
  const reports = async (ids: string[]) => {
    const found: Report[] = []
    for (const chunk of inChunks(ids)) found.push(...(await app.callClient<Report[]>('reports_v3', 'getMultiple', chunk)))
    return found
  }
  const fill = async <T extends { id: string }>(kind: string, into: Map<string, T>, ids: Array<string | undefined>, get: (ids: string[]) => Promise<T[]>) => {
    const missing = [...new Set(ids)].filter((id): id is string => !!id && !names.asked.has(`${kind}:${id}`))
    if (!missing.length) return
    for (const id of missing) names.asked.add(`${kind}:${id}`)
    try {
      for (const item of await get(missing)) if (item?.id) into.set(item.id, item)
    } catch (e) {
      app.loadFailed(`${kind} names`, e)
      for (const id of missing) names.asked.delete(`${kind}:${id}`)
    }
  }
  const bodies = entries.flatMap((entry) => entry.items.slice(0, VERSIONS_NAMED)).map((n) => n.body ?? {})
  await fill('report', names.reports, bodies.map((b) => b.report_id), reports)
  const reported = (type: string) => bodies.map((b) => names.reports.get(b.report_id ?? '')).map((r) => (r?.item_type === type ? r.item_id : undefined))
  const versions = fill('version', names.versions, [...bodies.map((b) => b.version_id), ...reported('version')], (ids) => api.getMany<Version>('/v3/versions?include_changelog=false', ids))
  if (reported('version').some(Boolean)) await versions
  const ofReportedVersions = reported('version').map((id) => names.versions.get(id ?? '')?.project_id)
  await Promise.all([
    versions,
    fill('project', names.projects, [...bodies.map((b) => b.project_id), ...reported('project'), ...ofReportedVersions], (ids) => api.getMany<Named>('/v3/projects', ids)),
    fill('user', names.users, [...bodies.map((b) => b.invited_by), ...reported('user')], (ids) => api.getMany<User>('/v3/users', ids)),
    fill('organization', names.organizations, bodies.map((b) => b.organization_id), (ids) => api.getMany<Named>('/v3/organizations', ids)),
  ])
}

function linkTarget(link: string): Target {
  let url: URL
  try {
    url = new URL(link, SITE)
  } catch {
    return { url: INBOX_PAGE }
  }
  if (url.origin !== SITE || url.pathname === '/') return { url: INBOX_PAGE }
  if (/^\/(project\/[^/]+(\/version\/[^/]+)?|user\/[^/]+)$/.test(url.pathname)) return { route: url.pathname }
  return { url: url.href }
}

function newVersions(count: number, versions: Version[]): string {
  const names = versions.map((v) => v.version_number).join(', ')
  const rest = count - versions.length
  if (!names) return strings.newVersions({ count })
  return rest > 0 ? strings.newVersionsNamedAndMore({ count, names, rest }) : strings.newVersionsNamed({ count, names })
}

export function describe(entry: Entry, names: Names): EntryView {
  const n = entry.items[0]!
  const body = n.body ?? {}
  const report = names.reports.get(body.report_id ?? '')
  const reportedVersion = report?.item_type === 'version' ? names.versions.get(report.item_id) : undefined
  const reportedUser = report?.item_type === 'user' ? names.users.get(report.item_id) : undefined
  const project = names.projects.get(body.project_id ?? reportedVersion?.project_id ?? (report?.item_type === 'project' ? report.item_id : ''))
  const organization = names.organizations.get(body.organization_id ?? '')
  const inviter = names.users.get(body.invited_by ?? '')?.username ?? null
  const pictured = project ?? organization
  const image = pictured?.icon_url ?? reportedUser?.avatar_url ?? null
  const onSite = (path: string): Target => ({ url: SITE + path })
  const projectPage = (rest = ''): Target => {
    if (!body.project_id) return linkTarget(n.link)
    const path = `/project/${encodeURIComponent(body.project_id)}${rest}`
    return project ? { route: path } : onSite(path)
  }
  const reportPage = body.report_id ? onSite(`/dashboard/report/${encodeURIComponent(body.report_id)}`) : null
  const view: EntryView = {
    title: n.title || strings.untitled,
    text: n.text || '',
    image: onCdn(image) ? image : null,
    round: !pictured && !!reportedUser,
    icon: 'bell',
    tone: 'plain',
    target: linkTarget(n.link),
    answerable: false,
  }

  switch (typeOf(n)) {
    case 'project_update': {
      const count = entry.items.length
      const versions = entry.items.slice(0, VERSIONS_NAMED).flatMap((item) => names.versions.get(item.body?.version_id ?? '') ?? [])
      const single = count === 1
      return {
        ...view,
        title: project ? strings.projectUpdated({ project: project.name }) : view.title,
        text: single ? (versions[0]?.name ?? strings.newVersion) : newVersions(count, versions),
        icon: 'version',
        target: projectPage(!single ? '/versions' : versions[0] ? `/version/${encodeURIComponent(versions[0].id)}` : ''),
      }
    }
    case 'team_invite':
    case 'organization_invite': {
      const target = typeOf(n) === 'team_invite' ? project : organization
      return {
        ...view,
        title: target ? (inviter ? strings.invitedBy({ inviter, target: target.name }) : strings.invited({ target: target.name })) : view.title,
        text: target && body.role ? strings.role({ role: body.role }) : view.text,
        icon: 'userPlus',
        tone: 'invite',
        target: organization ? onSite(`/organization/${encodeURIComponent(organization.slug)}`) : projectPage(),
        answerable: true,
      }
    }
    case 'server_invite':
      return { ...view, title: body.server_name ? strings.serverInvite({ server: body.server_name }) : view.title, text: strings.serverInviteAnswer, icon: 'userPlus', tone: 'invite' }
    case 'shared_instance_invite':
      return { ...view, title: body.shared_instance_name ? strings.instanceInvite({ instance: body.shared_instance_name }) : view.title, text: strings.instanceInviteAnswer, icon: 'userPlus', tone: 'invite' }
    case 'status_change':
    case 'project_status_approved':
    case 'project_status_neutral':
      return { ...view, title: project ? strings.statusChanged({ project: project.name }) : view.title, icon: 'scale', tone: 'staff', target: projectPage() }
    case 'moderator_message':
    case 'moderation_message_received':
      return {
        ...view,
        title: reportPage ? strings.moderatorMessageReport : project ? strings.moderatorMessage({ project: project.name }) : view.title,
        text: strings.readOnWebsite,
        icon: 'scale',
        tone: 'staff',
        target: reportPage ?? (body.project_id ? onSite(`/project/${encodeURIComponent(body.project_id)}/moderation#messages`) : { url: INBOX_PAGE }),
      }
    case 'report_status_updated':
    case 'report_submitted': {
      const item = project?.name ?? reportedUser?.username
      return { ...view, title: item ? strings.reportAbout({ item }) : view.title, icon: 'scale', tone: 'staff', target: reportPage ?? view.target }
    }
    case 'project_transferred':
      return { ...view, text: project ? `${project.name}: ${view.text}` : view.text, target: projectPage() }
    default:
      return view
  }
}
