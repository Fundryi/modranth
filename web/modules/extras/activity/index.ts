import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { drawing } from '../../../loader/src/ui/dom.ts'
import { projectTitle } from '../../shared/project-title.ts'
import { lessMotion } from '../../shared/motion.ts'
import { type Activity, fetchActivity, linePath, TOO_MANY } from './releases.ts'
import { strings } from './strings.ts'

interface View {
  route: string
  title: string | null
  activity: Activity | null
  drawn: boolean
}

const DAYS = 90
const HEADER_ROW = '.relative.flex.flex-wrap.items-start'
const CHART_HEIGHT = 36
const CHART_GAP = 8
const MIN_WIDTH = 112
const MAX_WIDTH = 176
const TOOLTIP = 'modranth-activity-tooltip'

const report = { lastError: null as string | null, releases: null as number | null, shown: false }

function drawChart(activity: Activity): SVGSVGElement {
  const line = linePath(activity.daily, MAX_WIDTH, CHART_HEIGHT)
  return drawing(document, { viewBox: `0 0 ${MAX_WIDTH} ${CHART_HEIGHT}`, preserveAspectRatio: 'none' }, [
    ['path', { class: 'modranth-activity-area', d: `${line}V${CHART_HEIGHT}H0Z` }],
    ['path', { class: 'modranth-activity-line', d: line }],
  ])
}

function drawIn(chart: SVGSVGElement): void {
  if (lessMotion()) return
  chart.animate({ clipPath: ['inset(-4px 100% -4px 0)', 'inset(-4px 0% -4px 0)'] }, { duration: 900, easing: 'cubic-bezier(.22,.9,.3,1)' })
  chart.animate({ opacity: ['0', '1'] }, { duration: 200, easing: 'ease' })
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
    const emptyView = (route: string): View => ({ route, title: null, activity: null, drawn: false })
    let view = emptyView('')
    let row: Element | null = null
    let rowNumber = 0

    const island = api.island({
      id: 'activity',
      key: () => `${view.route} ${rowNumber}`,
      place() {
        if (!view.activity?.total || view.title === null) return null
        const title = projectTitle(view.title)
        if (!title) return { missing: 'title of the project not found on its page' }
        const next = title.closest(HEADER_ROW)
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
        const text = strings.releases({ count: view.activity.total, days: DAYS })
        element.className = 'modranth-activity-chart'
        element.hidden = true
        element.setAttribute('role', 'img')
        element.setAttribute('aria-label', text)
        const shown = view
        const chart = drawChart(view.activity)
        element.append(chart)
        api.tooltip(element, text, onUnmount, TOOLTIP)
        let removeTooltipStyle = () => {}
        let drawnWidth = 0
        const parent = row
        const fit = () => {
          const width = fitWidth(parent, actions)
          element.hidden = width === null
          report.shown = width !== null
          if (width === null || width === drawnWidth) return
          if (!shown.drawn) drawIn(chart)
          shown.drawn = true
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
        const [project, activity] = await Promise.all([api.publicApi.get<{ name: string }>(`/v3/project/${id}`), fetchActivity(api.publicApi, mine.route, DAYS, () => view === mine)])
        if (view !== mine || !activity) return
        mine.title = project.name.trim()
        mine.activity = activity
        report.releases = activity.total
        island.refresh()
      } catch (e) {
        report.lastError = message(e)
        if (report.lastError !== TOO_MANY) api.loadFailed('releases', e)
      }
    }
    const sync = () => {
      const { path, params } = api.route()
      const route = path.startsWith('/project/') ? (params.id ?? '') : ''
      if (route === view.route) return
      view = emptyView(route)
      row = null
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
