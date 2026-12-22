import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { el, icon } from '../../loader/src/ui/dom.ts'
import type { FeatureApi } from '../shared/features/contract.ts'
import { createPublicApi } from '../shared/features/public-api.ts'
import { type Version, type VersionLinks, versionLinks } from './compare.ts'
import { appTooltip, featureApi } from './host.ts'
import { strings } from './strings.ts'

type Shapes = Parameters<typeof icon>[2]

const BACK_LINK = 'a.text-link[href^="/project/"][href*="/versions"]'
const BUTTON = 'modranth-version-links-button inline-flex shrink-0 items-center justify-center whitespace-nowrap h-8 gap-1.5 rounded-[10px] px-3 text-sm font-medium text-primary'

const COMPARE: Shapes = [['path', { d: 'M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4' }]]
const DECOMPILE: Shapes = [
  ['path', { d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z' }],
  ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5M10 12.5 8 15l2 2.5M14 12.5l2 2.5-2 2.5' }],
]
const EXTERNAL: Shapes = [['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3' }]]

const report = { lastError: null as string | null, shown: false, compare: false }

function drawLink(app: FeatureApi, shapes: Shapes, label: string, tooltip: string, url: string, onUnmount: (fn: () => void) => void): HTMLElement {
  const link = el(document, 'a', { class: BUTTON, attrs: { href: url, target: '_blank', rel: 'noopener', 'aria-label': tooltip } }, [icon(document, 16, shapes), label, icon(document, 16, EXTERNAL)])
  link.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    app.openExternal(url)
  })
  appTooltip(link, tooltip, onUnmount)
  return link
}

const versionPage: StrategyHooks = {
  ready(api) {
    const app = featureApi(api)
    const publicApi = createPublicApi()
    let shown = { project: '', version: '' }
    let links: VersionLinks | null = null
    let missingReported = false

    const island = app.island({
      id: 'version-links',
      key: () => shown.version,
      place() {
        if (!links) return null
        const back = document.querySelector(BACK_LINK)
        const heading = [...document.querySelectorAll('h2')].find((h) => h.textContent?.trim() === links?.versionNumber.trim())
        if (heading && back?.parentElement?.contains(heading)) return { parent: back.parentElement, before: back.nextSibling }
        const besideBack = [...(back?.parentElement?.children ?? [])].some((e) => e !== back && !e.hasAttribute('data-modranth-island'))
        const loaded = heading || besideBack || [...document.querySelectorAll('h3')].some((h) => h.textContent?.trim() === app.t('version.section.compatibility'))
        if (loaded && !missingReported) {
          missingReported = true
          report.lastError = heading ? 'link to all versions not found on the version page' : 'heading with the version number not found on the version page'
          app.report(report.lastError)
        }
        return null
      },
      render(element, onUnmount) {
        if (!links) return
        const { compare, decompile } = links
        const bar = el(document, 'div', { class: 'modranth-version-links-bar' })
        if (compare) bar.append(drawLink(app, COMPARE, strings.compare, strings.compareWith(compare.previous), compare.url, onUnmount))
        bar.append(drawLink(app, DECOMPILE, strings.decompile, strings.decompileIn, decompile, onUnmount))
        element.className = 'modranth-version-links-slot'
        element.append(bar)
        report.shown = true
        report.compare = !!compare
        onUnmount(() => {
          report.shown = false
          report.compare = false
        })
      },
    })

    const load = async (mine: typeof shown) => {
      try {
        const versions = await publicApi.get<Version[]>(`/v2/project/${encodeURIComponent(mine.project)}/version?include_changelog=false`)
        if (shown !== mine) return
        links = versionLinks(versions, mine.version)
        island.refresh()
      } catch (e) {
        report.lastError = e instanceof Error ? e.message : String(e)
      }
    }
    const sync = () => {
      const { path, params } = app.route()
      const version = path.startsWith('/project/') ? (params.version ?? '') : ''
      const project = version ? (params.id ?? '') : ''
      if (version === shown.version && project === shown.project) return
      shown = { project, version }
      links = null
      missingReported = false
      island.refresh()
      if (version) void load(shown)
    }
    app.onRoute(sync)
    sync()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { 'version-page': versionPage }

export default code
