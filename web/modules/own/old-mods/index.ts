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

interface Mark {
  kind: 'warn' | ''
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

function markOf(archived: boolean, last: Date | null): Mark | null {
  if (archived) return { kind: 'warn', label: strings.archived, why: strings.archivedWhy(last) }
  const years = last ? Math.floor((Date.now() - last.getTime()) / YEAR_MS) : 0
  return last && years >= OLD_YEARS ? { kind: '', label: strings.old(years), why: strings.oldWhy(last) } : null
}

const content: StrategyHooks = {
  ready(api) {
    const asked = new Set<string>()
    const marks = new Map<string, Mark>()
    let seen: Item[] | null = null

    useStyles(api)
    const page = contentPage(api, {
      leave() {
        seen = null
        report.marked = 0
      },
    })

    const load = async (ids: string[]) => {
      for (const id of ids) asked.add(id)
      try {
        const [projects, archived] = await Promise.all([api.publicApi.getMany<Project>('/v2/projects', ids), loadArchived(api, ids)])
        for (const { id, updated, versions } of projects) {
          const mark = markOf(archived.has(id), versions.length ? new Date(updated) : null)
          if (mark) marks.set(id, mark)
        }
        tags.refresh()
      } catch (e) {
        for (const id of ids) asked.delete(id)
        report.lastError = message(e)
        api.loadFailed('state of the projects', e)
      }
    }
    const learn = (items: Item[]) => {
      if (items === seen) return
      seen = items
      const unknown = new Set(items.flatMap(({ project, project_type }) => (project && KINDS.includes(project_type) && !asked.has(project.id) ? [project.id] : [])))
      if (unknown.size) void load([...unknown].sort())
    }

    const tags = api.islands({
      id: 'old-mods-mark',
      places() {
        learn(page.items())
        if (!marks.size) return []
        const places = page.rows().flatMap(({ item, title }) => {
          const mark = KINDS.includes(item.project_type) && marks.get(item.project?.id ?? '')
          if (!mark || !title.parentElement) return []
          const below = mark.kind === 'warn' && title.parentElement.querySelector('[data-modranth-island=version-check-mark]') ? title.parentElement.nextElementSibling : null
          let before = below ? null : title.nextSibling
          while (before instanceof Element && before.hasAttribute('data-modranth-island')) before = before.nextSibling
          return [{ parent: below ?? title.parentElement, before, key: `${!!below}${mark.label.join('')}${mark.why}`, mark, below: !!below }]
        })
        report.marked = places.length
        return places
      },
      render(element, { mark, below }, onUnmount) {
        element.className = `modranth-tag modranth-old-mods-tag ${mark.kind}${below ? ' below' : ''}`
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
