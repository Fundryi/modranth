import { findComponent, type AppComponent } from '../../shared/components.ts'
import type { Version } from '../../shared/content.ts'
import { contentsOf, type Contents } from './contents.ts'
import type { Page } from './tab.ts'

interface Pack {
  id: string
  slug?: string
  project_type: string
  versions: string[]
}

interface Instance {
  id: string
  name: string
  loader: string
  game_version: string
  update_channel?: string
  link?: { project_id?: string | null; version_id?: string | null } | null
}

export interface Picked {
  version: string
  known: Version | undefined
  contents: Contents | undefined
  fits: Instance | null
}

interface PageData {
  project?: Pack
  versions?: Version[]
  instance?: Instance | null
}

const CHANNELS = ['release', 'beta', 'alpha']
const MOST_SEARCHES = 200

const published = (version: Version) => Date.parse(version.date_published)

function newestFor({ game_version, loader, update_channel, link }: Instance, versions: Version[]): Version | undefined {
  const fitting = versions.filter(({ game_versions, loaders }) => game_versions.includes(game_version) && loaders.includes(loader)).sort((a, b) => published(b) - published(a))
  const first = Math.max(0, CHANNELS.indexOf(update_channel ?? ''))
  const newest = CHANNELS.slice(first).flatMap((_, more) => fitting.find(({ version_type }) => CHANNELS.slice(0, first + more + 1).includes(version_type)) ?? [])[0]
  const installed = versions.find(({ id }) => id === link?.version_id)
  return installed && (!newest || published(installed) > published(newest)) ? installed : newest
}

function pick(pack: Pack, versions: Version[], instance: Instance | null): Picked | null {
  const own = instance?.link?.project_id === pack.id ? instance : null
  const fitting = own && newestFor(own, versions)
  const version = fitting?.id ?? pack.versions.at(-1)
  if (!version) return null
  const known = fitting ?? versions.find(({ id }) => id === version)
  const complete = Array.isArray(known?.dependencies) ? known : undefined
  return { version, known: complete, contents: complete && contentsOf(complete), fits: fitting ? own : null }
}

const isOf = ({ attrs }: AppComponent, { project }: Page): boolean => {
  const { id, slug } = (attrs as PageData).project ?? {}
  return [id, slug].some((name) => name?.toLowerCase() === project.toLowerCase())
}

export function createPack() {
  let source: { nav: Element; component: AppComponent } | null = null
  let searches = 0
  let missing = false
  let last: { inputs: unknown[]; picked: Picked | null } | null = null
  const earlier = new Map<string, Picked | null>()
  return {
    forget() {
      source = last = null
      searches = 0
      missing = false
    },
    missing: () => missing,
    picked(page: Page, nav: Element): Picked | null {
      if (source?.nav !== nav || source.component.isUnmounted || !isOf(source.component, page)) {
        source = null
        if (searches++ > MOST_SEARCHES) return null
        missing = true
        const component = findComponent((one) => {
          if (!Array.isArray((one.attrs as PageData).project?.versions) || !('installed-version' in one.attrs)) return false
          missing = false
          return isOf(one, page)
        })
        if (!component) return null
        source = { nav, component }
      }
      const { project, versions, instance } = source.component.attrs as PageData
      if (project?.project_type !== 'modpack') return null
      const list = Array.isArray(versions) ? versions : []
      const visited = `${project.id} ${page.query.i}`
      if (list[0] && list[0].project_id !== project.id) return earlier.get(visited) ?? null
      const inputs = [project, versions, instance, instance?.link?.version_id, instance?.game_version, instance?.loader, instance?.update_channel]
      if (!last || last.inputs.some((input, i) => input !== inputs[i])) last = { inputs, picked: pick(project, list, instance ?? null) }
      earlier.set(visited, last.picked)
      return last.picked
    },
  }
}
