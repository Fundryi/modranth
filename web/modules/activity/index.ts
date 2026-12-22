import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { type Activity, fetchActivity, linePath, TOO_MANY } from './releases.ts'
import { strings } from './strings.ts'

interface View {
  route: string
  title: string | null
  activity: Activity | null
}

const DAYS = 90
const PAGE_TITLE = 'h1.text-2xl.font-semibold'
const HEADER_ROW = '.relative.flex.flex-wrap.items-start'
const SVG = 'http://www.w3.org/2000/svg'
const CHART_HEIGHT = 36
const CHART_GAP = 8
const MIN_WIDTH = 112
const MAX_WIDTH = 176
const TOOLTIP = 'modranth-activity-tooltip'

const report = { lastError: null as string | null, releases: null as number | null, shown: false }

const headerRow = () => document.querySelector(PAGE_TITLE)?.closest(HEADER_ROW) ?? null

function drawChart(activity: Activity): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${MAX_WIDTH} ${CHART_HEIGHT}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  const line = linePath(activity.daily, MAX_WIDTH, CHART_HEIGHT)
  for (const [name, d] of [
    ['modranth-activity-area', `${line}V${CHART_HEIGHT}H0Z`],
    ['modranth-activity-line', line],
  ] as const) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('class', name)
    path.setAttribute('d', d)
    svg.append(path)
  }
  return svg
}

function fitWidth(row: Element, actions: Element): number | null {
  const outer = row.getBoundingClientRect()
  const inner = actions.getBoundingClientRect()
  const besideTitle = Math.abs(outer.top - inner.top) < 2 && Math.abs(outer.right - inner.right) < 2
  const fits = besideTitle && inner.width >= MIN_WIDTH && outer.bottom - inner.bottom >= CHART_HEIGHT + CHART_GAP
  return fits ? Math.min(inner.width, MAX_WIDTH) : null
}

const header: StrategyHooks = {
  ready(api) {
    const emptyView = (route: string): View => ({ route, title: null, activity: null })
    let view = emptyView('')
    let row: Element | null = null
    let rowNumber = 0

    const island = api.island({
      id: 'activity',
      key: () => `${view.route} ${rowNumber}`,
      place() {
        if (!view.activity?.total) return null
        const title = document.querySelector(PAGE_TITLE)
        if (!title || title.textContent?.trim() !== view.title) return { missing: 'title of the project not found on its page' }
        const next = headerRow()
        if (!next?.children[1]) return { missing: 'project header has no action area' }
        if (next !== row) {
          row = next
          rowNumber++
        }
        return { parent: next }
      },
      render(element, onUnmount) {
        const actions = row?.children[1]
        if (!view.activity || !row || !actions) return
        const text = strings.releases(view.activity.total, DAYS)
        element.className = 'modranth-activity-chart'
        element.hidden = true
        element.setAttribute('role', 'img')
        element.setAttribute('aria-label', text)
        element.append(drawChart(view.activity))
        api.tooltip(element, text, onUnmount, TOOLTIP)
        let removeTooltipStyle = () => {}
        let drawnWidth = 0
        const parent = row
        const fit = () => {
          const width = fitWidth(parent, actions)
          element.hidden = width === null
          report.shown = width !== null
          if (width === null || width === drawnWidth) return
          drawnWidth = width
          element.style.width = `${width}px`
          removeTooltipStyle()
          removeTooltipStyle = api.addStyle(`.${TOOLTIP}{translate:calc(${width / 2}px - 50%)}`)
        }
        const sizes = new ResizeObserver(fit)
        sizes.observe(parent)
        sizes.observe(actions)
        onUnmount(() => {
          sizes.disconnect()
          removeTooltipStyle()
          report.shown = false
        })
      },
    })

    const load = async (mine: View) => {
      try {
        const id = encodeURIComponent(mine.route)
        const [project, activity] = await Promise.all([api.publicApi.get<{ title: string }>(`/v2/project/${id}`), fetchActivity(api.publicApi, mine.route, DAYS, () => view === mine)])
        if (view !== mine || !activity) return
        mine.title = project.title.trim()
        mine.activity = activity
        report.releases = activity.total
        island.refresh()
      } catch (e) {
        report.lastError = e instanceof Error ? e.message : String(e)
        if (report.lastError !== TOO_MANY) api.loadFailed('releases', e)
      }
    }
    const sync = () => {
      const { path, params } = api.route()
      const route = path.startsWith('/project/') ? (params.id ?? '') : ''
      if (route === view.route) return
      view = emptyView(route)
      report.releases = null
      island.refresh()
      if (route) void load(view)
    }
    api.onRoute(sync)
    api.onDispose(() => {
      view = emptyView('')
    })
    sync()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { header }

export default code
