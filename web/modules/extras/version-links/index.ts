import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { EXTERNAL, FILE_CODE } from '../../shared/icons.ts'
import { fetchVersionLinks, type VersionLinks } from './compare.ts'
import { strings } from './strings.ts'

const BACK_LINK = 'a.text-link[href^="/project/"][href*="/versions"]'
const BUTTON = 'modranth-version-links-button inline-flex shrink-0 items-center justify-center whitespace-nowrap h-8 gap-1.5 rounded-[10px] px-3 text-sm font-medium text-primary'

const COMPARE: Shape[] = [['path', { d: 'M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4' }]]

const report = { lastError: null as string | null, shown: false, compare: false }

function drawLink(api: ReadyApi, shapes: Shape[], label: string, tooltip: string, url: string, onUnmount: (fn: () => void) => void): HTMLElement {
  const link = el(document, 'a', { class: BUTTON, attrs: { href: url, target: '_blank', rel: 'noopener', 'aria-label': tooltip } }, [icon(document, 16, shapes), label, icon(document, 16, EXTERNAL)])
  link.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    api.openExternal(url)
  })
  api.tooltip(link, tooltip, onUnmount)
  return link
}

const versionPage: StrategyHooks = {
  ready(api) {
    let shown = { project: '', version: '' }
    let links: VersionLinks | null = null

    const island = api.island({
      id: 'version-links',
      key: () => shown.version,
      place() {
        if (!links) return null
        const back = document.querySelector(BACK_LINK)
        const heading = [...document.querySelectorAll('h2')].find((h) => h.textContent?.trim() === links?.versionNumber.trim())
        if (heading && back?.parentElement?.contains(heading)) return { parent: back.parentElement, before: back.nextSibling }
        return { missing: heading ? 'link to all versions not found on the version page' : 'heading with the version number not found on the version page' }
      },
      render(element, onUnmount) {
        if (!links) return
        const { compare, decompile } = links
        const bar = el(document, 'div', { class: 'modranth-version-links-bar' })
        if (compare) bar.append(drawLink(api, COMPARE, strings.compare, strings.compareWith({ version: compare.previous }), compare.url, onUnmount))
        bar.append(drawLink(api, FILE_CODE, strings.decompile, strings.decompileIn, decompile, onUnmount))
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
        const found = await fetchVersionLinks(api.publicApi, mine.project, mine.version, () => shown === mine)
        if (shown !== mine) return
        links = found
        island.refresh()
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('version', e)
      }
    }
    const sync = () => {
      const { path, params } = api.route()
      const version = path.startsWith('/project/') ? (params.version ?? '') : ''
      const project = version ? (params.id ?? '') : ''
      if (version === shown.version && project === shown.project) return
      shown = { project, version }
      links = null
      island.refresh()
      if (version) void load(shown)
    }
    api.onRoute(sync)
    api.onDispose(() => {
      shown = { project: '', version: '' }
    })
    sync()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { 'version-page': versionPage }

export default code
