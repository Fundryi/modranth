import type { Marks, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { forIntl } from '../../../loader/src/texts.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, type Item } from '../../shared/content.ts'
import { listFilters, tagFilter } from '../../shared/filters.ts'
import { markedLine } from '../../shared/places.ts'
import { useStyles } from '../../shared/window.ts'
import { strings } from './strings.ts'

interface Project {
  id: string
  updated: string
  versions: string[]
}

interface Mark {
  archived: boolean
  last: Date | null
  years: number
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
  const years = last ? Math.floor((Date.now() - last.getTime()) / YEAR_MS) : 0
  return archived || years >= OLD_YEARS ? { archived, last, years } : null
}

const reasonOf = ({ archived, last }: Mark): string =>
  [archived && strings.noMoreUpdates, last && strings.lastVersion({ month: last.toLocaleDateString(forIntl(), { month: 'long', year: 'numeric' }) }), strings.mayStillWork].filter(Boolean).join(' ')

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
        filter.refresh()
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

    const markFor = (item: Item) => (KINDS.includes(item.project_type) ? marks.get(item.project?.id ?? '') : undefined)
    const filter = listFilters(
      api,
      page,
      tagFilter({ archived: () => strings.archived, old: () => strings.noUpdate }, (item) => {
        const mark = markFor(item)
        return mark ? [mark.archived ? 'archived' : 'old'] : []
      }),
    )

    const tags = api.islands({
      id: 'old-mods-mark',
      places() {
        learn(page.items())
        if (!marks.size) return []
        const places = page.rows().flatMap(({ item, title }) => {
          const mark = markFor(item)
          if (!mark || !title.parentElement) return []
          const below = mark.archived && title.parentElement.querySelector('[data-modranth-island=version-check-mark]') ? title.parentElement.nextElementSibling : null
          let before = below ? null : title.nextSibling
          while (before instanceof Element && before.hasAttribute('data-modranth-island')) before = before.nextSibling
          const parent = below ?? title.parentElement
          const around: Marks = below ? { 'data-modranth-marked-below': below } : { ...markedLine(parent), ...(mark.archived && { 'data-modranth-marked-archived': parent }) }
          return [{ parent, before, key: JSON.stringify([!!below, mark]), marks: around, mark, below: !!below }]
        })
        report.marked = places.length
        return places
      },
      render(element, { mark, below }, onUnmount) {
        const label = mark.archived ? strings.archived : strings.noUpdateFor({ years: mark.years })
        const reason = reasonOf(mark)
        element.className = `modranth-tag modranth-old-mods-tag ${mark.archived ? 'warn' : ''}${below ? ' below' : ''}`
        element.tabIndex = 0
        element.setAttribute('role', 'img')
        element.setAttribute('aria-label', `${label}. ${reason}`)
        element.append(el(document, 'span', { class: 'modranth-cut', text: label }))
        api.tooltip(element, reason, onUnmount)
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
