import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { likeButton } from '../../shared/add.ts'
import { openChoices } from '../../shared/choices.ts'
import { isComputed, renew, sources, type Computed } from '../../shared/computed.ts'
import { downloads } from '../../shared/downloads.ts'
import { button, useStyles } from '../../shared/window.ts'
import { withLeast } from './search.ts'
import { strings } from './strings.ts'

interface Ref<T> {
  value: T
}

interface View {
  page: Ref<number>
  sort: Ref<{ display: string }>
  isServerType: Ref<boolean>
  refreshing: Ref<boolean>
  onFilterChange(): void
}

interface Found {
  results: Element
  view: View
  request: Computed<{ params: string }>
}

interface Answer {
  result?: { hits?: Array<{ project_id?: string; slug?: string }>; total_hits?: number }
}

const MANAGER = 'modrinth:browseManagerContext'
const SEARCH = 'plugin:cache|get_search_results_v3'
const KEY = ['search', 'v3']
const LEVELS = [0, 1e3, 1e4, 1e5, 1e6]
const DOWNLOAD: Shape[] = [['path', { d: 'M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5' }]]
const UP_DOWN: Shape[] = [['path', { d: 'm7 15 5 5 5-5M7 9l5-5 5 5' }]]

const report = { least: 0, asked: 0, failed: 0 }

const nameOf = (least: number) => (least === 1e6 ? strings.million : least ? strings.atLeast({ count: least }) : strings.any)

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    let found: Found | null = null
    let model: HTMLElement | null = null
    let isSeen = false
    let isRenewed = false
    const failed = new Set<string>()

    const find = (): Found | null => {
      const results = document.querySelector('.search.mt-2')
      if (found?.results === results) return found
      found = null
      const view = results && api.componentProvide<{ view?: View }>(MANAGER)?.view
      if (!view || typeof view.page?.value !== 'number' || typeof view.sort?.value?.display !== 'string' || typeof view.isServerType?.value !== 'boolean' || typeof view.refreshing?.value !== 'boolean' || typeof view.onFilterChange !== 'function') return null
      const request = isComputed(view.refreshing) && sources(view.refreshing).find((source): source is Found['request'] => typeof (source.value as { params?: unknown } | undefined)?.params === 'string')
      if (request) found = { results, view, request }
      return found
    }

    const stopChanging = api.changeQueries((query, keep) => {
      const [search, version, params, projectType] = query.queryKey ?? []
      if (search !== KEY[0] || version !== KEY[1] || typeof params !== 'string' || typeof projectType !== 'string' || projectType === 'server') return query
      if (!isSeen) {
        isSeen = true
        api.after(0, () => control.refresh())
      }
      if (!downloads.least) return query
      const id = withLeast(params, downloads.least)
      const queryFn = async () => {
        report.asked++
        failed.delete(id)
        const answer = await api.appCommand<Answer | null>(SEARCH, { id, cacheBehaviour: 'must_revalidate' }).catch(() => null)
        const hits = answer?.result?.hits
        if (!Array.isArray(hits)) {
          report.failed++
          failed.add(id)
          line.refresh()
          throw new Error('no answer to the filter by downloads')
        }
        for (const hit of hits) for (const name of [hit.project_id, hit.slug]) if (name) keep(['projects', 'summary', name], hit)
        return { hits, total_hits: answer?.result?.total_hits ?? 0, projectType }
      }
      return { ...query, queryKey: [...KEY, id, projectType], queryFn, retry: false }
    })

    const set = (least: number) => {
      if (least === downloads.least) return
      downloads.least = report.least = least
      failed.clear()
      const shown = find()
      if (shown) {
        shown.view.page.value = 1
        renew(shown.request)
        shown.view.onFilterChange()
      }
      control.refresh()
      line.refresh()
    }
    downloads.clear = () => set(0)

    const control = api.island({
      id: 'downloads-filter',
      pages: /^\/browse\//,
      place() {
        const shown = find()
        if (!shown || shown.view.isServerType.value) return null
        if (!isSeen) {
          if (!isRenewed) api.after(0, () => renew(shown.request))
          isRenewed = true
          return null
        }
        const sort = shown.view.sort.value.display
        model = [...(shown.results.parentElement?.querySelectorAll<HTMLElement>('button[aria-haspopup=menu]') ?? [])].find((one) => !shown.results.contains(one) && one.textContent?.trim() === sort) ?? null
        return model?.parentElement ? { parent: model.parentElement, before: model.nextSibling } : { missing: 'the sorting in Discover' }
      },
      render(element, onUnmount) {
        if (!model) return
        const { least } = downloads
        const label = least ? strings.on({ least: nameOf(least) }) : strings.off
        let close = () => {}
        const open = () => {
          if (opener.getAttribute('aria-expanded') === 'true') return close()
          close = openChoices(api, opener, 'modranth-downloads-menu', strings.tip, LEVELS.map((level) => ({
            label: nameOf(level),
            chosen: level === least,
            choose() {
              set(level)
              document.querySelector<HTMLElement>('.modranth-downloads>button')?.focus({ preventScroll: true })
            },
          })))
        }
        const opener = likeButton(model, DOWNLOAD, '', open)
        opener.append(el(document, 'span', { class: 'wide', text: label }), el(document, 'span', { class: 'narrow', text: nameOf(least) }), icon(document, 20, UP_DOWN))
        opener.removeAttribute('aria-controls')
        opener.setAttribute('aria-label', label)
        opener.setAttribute('aria-expanded', 'false')
        opener.addEventListener('keydown', (event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          open()
        })
        api.tooltip(opener, least ? strings.hides({ count: least }) : strings.tip, onUnmount)
        onUnmount(() => close())
        element.className = `modranth-downloads${least ? ' on' : ''}`
        element.append(opener)
      },
    })

    const line = api.island({
      id: 'downloads-filter-failed',
      pages: /^\/browse\//,
      place() {
        const shown = failed.size && downloads.least && navigator.onLine ? find() : null
        if (!shown?.results.parentElement || shown.view.isServerType.value || !failed.has(withLeast(shown.request.value.params, downloads.least))) return null
        return { parent: shown.results.parentElement, before: shown.results, marks: { 'data-modranth-downloads-failed': shown.results } }
      },
      render(element) {
        element.className = 'modranth-downloads-failed'
        element.append(
          el(document, 'p', { text: strings.failed, attrs: { role: 'status' } }),
          button(strings.again, () => {
            const shown = find()
            if (shown) api.refreshQuery([...KEY, withLeast(shown.request.value.params, downloads.least)])
          }),
          button(strings.showAny, () => set(0)),
        )
      },
    })

    api.onRoute(({ path }) => {
      if (!path.startsWith('/browse/')) found = model = null
    })
    api.onDispose(() => {
      stopChanging()
      set(0)
      downloads.clear = () => {}
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
