import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, loadVersions, type Item, type Target, type Version } from '../../shared/content.ts'
import { useStyles } from '../../shared/window.ts'
import { markdown, type Piece } from './markdown.ts'
import { change, skipped } from './skipped.ts'
import { daysAgo, strings } from './strings.ts'

interface View {
  item: Item
  number: string
  title: Element
  body: Element
}

interface Found {
  shown: Version[]
  total: number
}

const MOST_SHOWN = 20
const ROW = '[data-content-card-item]'
const ALSO_RUNS: Record<string, string[]> = { quilt: ['fabric'] }

const report = { lastError: null as string | null, version: null as string | null, shown: 0 }

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    const texts = new Map<string, Version>()
    let clicked: string | null = null
    let view: View | null = null
    let key = ''
    let found: Found | null = null

    const page = contentPage(api, {
      leave() {
        clicked = null
        texts.clear()
      },
    })

    const onClick = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null
      const row = target?.closest<HTMLElement>(ROW)
      if (row) clicked = row.dataset.contentCardItem ?? null
      else if (target?.closest('.app-viewport')) clicked = null
    }
    document.addEventListener('click', onClick, true)
    api.onDispose(() => document.removeEventListener('click', onClick, true))

    const onlyOne = (items: Item[]): Item | undefined => (items.length === 1 ? items[0] : undefined)
    const allUpdates = (): View | null => {
      const panel = document.querySelector('.update-all-modal section[aria-labelledby]')
      const title = panel?.querySelector('h3')
      const body = panel?.querySelector(':scope>[role=region]')
      const number = [...(title?.parentElement?.nextElementSibling?.querySelectorAll('.truncate') ?? [])].at(-1)?.textContent?.trim()
      if (!title || !body || !number) return null
      const item = onlyOne(page.items().filter((entry) => entry.has_update && entry.project?.title.trim() === title.textContent?.trim()))
      return item ? { item, number, title, body } : null
    }
    const clickedItem = (): Item | undefined => {
      if (clicked) return page.item(clicked)
      return page.manager()?.managed?.value ? undefined : onlyOne(page.items().filter((entry) => entry.has_update && !entry.locked && !entry.installing))
    }
    const oneUpdate = (): View | null => {
      const pane = document.querySelector('[data-modal-root] [role=listbox]')?.closest('[data-modal-root]')?.querySelector('[aria-live=polite]')
      const heading = pane?.querySelector('.text-xl')
      const title = heading?.parentElement?.parentElement?.nextElementSibling?.lastElementChild
      const body = pane?.querySelector('.overflow-y-auto')
      const number = heading?.textContent?.trim()
      if (!title || !body || !number) return null
      const item = clickedItem()
      return item ? { item, number, title, body } : null
    }

    const find = async ({ item, number }: View, target: Target): Promise<Found | null> => {
      const { project, version } = item
      if (!project || !version?.date_published) return null
      const loaders = item.project_type === 'mod' ? [target.loader, ...(ALSO_RUNS[target.loader] ?? [])] : item.project_type === 'datapack' ? ['datapack'] : null
      const list = (values: string[]) => encodeURIComponent(JSON.stringify(values))
      const versions = await api.publicApi.get<Version[]>(`/v2/project/${encodeURIComponent(project.id)}/version?${loaders ? `loaders=${list(loaders)}&` : ''}game_versions=${list([target.gameVersion])}&include_changelog=false`)
      const newer = skipped(versions, version.date_published, number, item.update_version_id)
      if (!newer.length) return null
      const missing = [version, ...newer.slice(0, MOST_SHOWN)].map(({ id }) => id).filter((id) => !texts.has(id))
      if (missing.length) for (const [id, loaded] of await loadVersions(api, missing, true)) texts.set(id, loaded)
      const own = texts.get(version.id)
      const between = own ? newer.filter((entry) => change(entry) !== change(own)) : newer
      const shown = between.slice(0, MOST_SHOWN).flatMap((entry) => texts.get(entry.id) ?? [])
      return shown.length ? { shown, total: between.length } : null
    }
    const load = async (from: View, target: Target, wanted: string) => {
      try {
        const answer = await find(from, target)
        if (key !== wanted) return
        found = answer
        report.shown = answer?.shown.length ?? 0
        tag.refresh()
        changes.refresh()
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('changelogs', e)
      }
    }

    api.onDomChange(() => {
      const target = document.querySelector('[data-modal-root]') && page.manager()?.target.value
      view = target ? (allUpdates() ?? oneUpdate()) : null
      const next = view ? JSON.stringify([view.item.id, view.item.version?.id, view.number]) : ''
      if (next === key) return
      key = next
      found = null
      report.version = view && view.number
      report.shown = 0
      if (view && target) void load(view, target, next)
    })

    const tag = api.island({
      id: 'changelogs-tag',
      key: () => key,
      place: () => (found && view?.title.parentElement ? { parent: view.title.parentElement, before: view.title.nextSibling } : null),
      render(element) {
        if (!found) return
        element.className = 'modranth-tag good'
        element.textContent = strings.since(found.total + 1)
      },
    })

    const draw = (piece: Piece): Node | string => {
      if (typeof piece === 'string') return piece
      const { tag: name, href, inside } = piece
      const node = el(document, name, {}, inside.map(draw))
      if (href) {
        for (const [attribute, value] of Object.entries({ href, title: href, rel: 'noopener nofollow ugc' })) node.setAttribute(attribute, value)
        node.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          api.openExternal(href)
        })
      }
      return node
    }
    const changes = api.island({
      id: 'changelogs',
      key: () => key,
      place: () => (found && view?.body.firstElementChild?.matches('.markdown-body,p,.italic') ? { parent: view.body } : null),
      render(element) {
        if (!found) return
        const { shown, total } = found
        element.className = 'modranth-changelogs'
        element.setAttribute('aria-live', 'off')
        for (const version of shown) {
          const date = el(document, 'time', { text: daysAgo(version.date_published), attrs: { datetime: version.date_published } })
          const text = markdown(version.changelog ?? '').map(draw)
          element.append(el(document, 'section', {}, [el(document, 'h4', {}, [version.version_number, ' ', date]), ...(text.length ? text : [el(document, 'p', { text: strings.noText })])]))
        }
        if (total > shown.length) element.append(el(document, 'p', { class: 'older', text: strings.older(total - shown.length) }))
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
