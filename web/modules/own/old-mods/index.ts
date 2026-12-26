import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, type Item } from '../../shared/content.ts'
import { useStyles } from '../../shared/window.ts'
import { strings } from './strings.ts'

interface Project {
  id: string
  updated: string
  versions: string[]
}

interface State {
  archived: boolean
  last: Date | null
}

interface Mark {
  kind: 'bad' | 'warn'
  label: string[]
  why: string
}

const KINDS = ['mod', 'datapack', 'resourcepack', 'shader']
const OLD_YEARS = 2
const YEAR_MS = 365.25 * 24 * 3600 * 1000
const MAX_HITS = 100

const report = { lastError: null as string | null, marked: 0 }

async function loadArchived(api: ReadyApi, ids: string[]): Promise<Set<string>> {
  const archived = new Set<string>()
  for (let i = 0; i < ids.length; i += MAX_HITS) {
    const filter = `disclosure_types = "archived" AND project_id IN ${JSON.stringify(ids.slice(i, i + MAX_HITS))}`
    const { hits } = await api.publicApi.get<{ hits: Array<{ project_id: string }> }>(`/v3/search?limit=${MAX_HITS}&new_filters=${encodeURIComponent(filter)}`)
    for (const hit of hits) archived.add(hit.project_id)
  }
  return archived
}

function markOf({ archived, last }: State): Mark | null {
  if (archived) return { kind: 'bad', label: strings.archived, why: strings.archivedWhy(last) }
  const years = last ? Math.floor((Date.now() - last.getTime()) / YEAR_MS) : 0
  return last && years >= OLD_YEARS ? { kind: 'warn', label: strings.old(years), why: strings.oldWhy(last) } : null
}

const content: StrategyHooks = {
  ready(api) {
    const states = new Map<string, State | null>()
    let seen: Item[] | null = null

    useStyles(api)
    const page = contentPage(api, {
      leave() {
        seen = null
        report.marked = 0
        for (const [id, state] of states) if (!state) states.delete(id)
      },
    })

    const load = async (ids: string[]) => {
      for (const id of ids) states.set(id, null)
      try {
        const [projects, archived] = await Promise.all([api.publicApi.getMany<Project>('/v2/projects', ids), loadArchived(api, ids)])
        for (const { id, updated, versions } of projects) states.set(id, { archived: archived.has(id), last: versions.length ? new Date(updated) : null })
        marks.refresh()
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('state of the projects', e)
      }
    }
    const learn = (items: Item[]) => {
      if (items === seen) return
      seen = items
      const unknown = new Set(items.flatMap(({ project, project_type }) => (project && KINDS.includes(project_type) && !states.has(project.id) ? [project.id] : [])))
      if (unknown.size) void load([...unknown].sort())
    }

    const marks = api.islands({
      id: 'old-mods-mark',
      places() {
        learn(page.items())
        const places = page.rows().flatMap(({ item, title }) => {
          const state = item.project && KINDS.includes(item.project_type) && states.get(item.project.id)
          const mark = state ? markOf(state) : null
          if (!mark || !title.parentElement) return []
          let before = title.nextSibling
          while (before instanceof Element && before.hasAttribute('data-modranth-island')) before = before.nextSibling
          return [{ parent: title.parentElement, before, key: mark.label.join('') + mark.why, mark }]
        })
        report.marked = places.length
        return places
      },
      render(element, { mark }, onUnmount) {
        element.className = `modranth-tag modranth-old-mods-tag ${mark.kind}`
        element.tabIndex = 0
        element.setAttribute('role', 'img')
        element.setAttribute('aria-label', `${mark.label.join('')}. ${mark.why}`)
        element.append(...mark.label.map((text) => el(document, 'span', { class: 'modranth-cut', text })))
        api.tooltip(element, mark.why, onUnmount)
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
