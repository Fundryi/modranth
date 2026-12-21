import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { el, icon } from '../../loader/src/ui/dom.ts'
import type { FeatureApi, IslandPlace } from '../shared/features/contract.ts'
import { createPublicApi } from '../shared/features/public-api.ts'
import { embedUrl, fetchDecompilerLinks, fetchModpacks, installCommands, monetization, type Links, type Modpack, type Project } from './data.ts'
import { featureApi } from './host.ts'
import { strings } from './strings.ts'

type Shapes = Parameters<typeof icon>[2]

interface View {
  route: string
  project: Project | null
  modpacks: Modpack[]
  tools: { links: Links | null } | null
}

const SIDEBAR = '#sidebar-teleport-target'
const DETAILS = `${SIDEBAR}>[has-versions]`
const PAGE_TITLE = 'h1.text-2xl.font-semibold'
const TOOLS_ISLAND = 'project-cards-tools'
const ICON_ORIGIN = 'https://cdn.modrinth.com'
const VISIBLE_MODPACKS = 5
const COPIED_MS = 1500

const ICONS = {
  currency: [['path', { d: 'M12 2v20' }], ['path', { d: 'M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' }]],
  package: [
    ['path', { d: 'M16.5 9.4 7.55 4.24' }],
    ['path', { d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }],
    ['path', { d: 'M3.29 7 12 12l8.71-5M12 22V12' }],
  ],
  terminal: [['path', { d: 'm7 11 2-2-2-2M11 13h4' }], ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }]],
  fileCode: [
    ['path', { d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z' }],
    ['path', { d: 'M14 2v5a1 1 0 0 0 1 1h5M10 12.5 8 15l2 2.5M14 12.5l2 2.5-2 2.5' }],
  ],
  code: [['path', { d: 'm16 18 6-6-6-6M8 6l-6 6 6 6' }]],
  copy: [['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2' }], ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }]],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  external: [['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3' }]],
} satisfies Record<string, Shapes>

const ROW = 'flex gap-2 items-center w-fit text-primary leading-[1.2] hover:underline'

const report = { lastError: null as string | null, modpacks: 0, tools: false, monetization: false }

function drawIcon(shapes: Shapes): SVGSVGElement {
  const svg = icon(document, 16, shapes)
  svg.setAttribute('class', 'size-4 shrink-0')
  return svg
}

function drawCard(card: HTMLElement, title: string, details: Element): HTMLElement {
  const redesigned = details.classList.contains('project-sidebar-section')
  const heading = details.querySelector(':scope>h2,:scope>h3')
  card.className = `${details.className} modranth-project-cards-section`
  const list = el(document, 'div', { class: `flex flex-col gap-3 font-semibold${redesigned ? ' text-sm' : ''}` })
  card.append(el(document, redesigned ? 'h3' : 'h2', { class: heading?.className ?? '', text: title }), list)
  return list
}

function modpackIcon(url: string | null | undefined): Element {
  if (!url || !URL.canParse(url) || new URL(url).origin !== ICON_ORIGIN) return drawIcon(ICONS.package)
  return el(document, 'img', { class: 'modranth-project-cards-icon shrink-0', attrs: { src: url, alt: '', loading: 'lazy' } })
}

function modpackRow(app: FeatureApi, modpack: Modpack): HTMLElement {
  const path = `/project/${encodeURIComponent(modpack.project_id)}`
  const row = el(document, 'a', { class: ROW, attrs: { href: path } }, [modpackIcon(modpack.icon_url), el(document, 'span', { class: 'min-w-0 break-words', text: modpack.title })])
  row.addEventListener('click', (event) => {
    event.preventDefault()
    app.push({ path })
  })
  return row
}

function drawModpacks(app: FeatureApi, list: HTMLElement, modpacks: Modpack[]): void {
  const rows = modpacks.map((modpack) => modpackRow(app, modpack))
  list.append(...rows)
  const extra = rows.slice(VISIBLE_MODPACKS)
  if (!extra.length) return
  const toggle = el(document, 'button', { class: 'w-fit text-sm font-semibold text-secondary hover:underline', attrs: { type: 'button' } })
  const show = (all: boolean) => {
    for (const row of extra) row.classList.toggle('hidden', !all)
    toggle.textContent = all ? strings.showLess : strings.showMore(extra.length)
    toggle.setAttribute('aria-expanded', String(all))
  }
  toggle.addEventListener('click', () => show(toggle.getAttribute('aria-expanded') !== 'true'))
  show(false)
  list.append(toggle)
}

function externalRow(app: FeatureApi, shapes: Shapes, label: string, url: string): HTMLElement {
  const row = el(document, 'a', { class: ROW, attrs: { href: url, target: '_blank', rel: 'noopener' } }, [drawIcon(shapes), label, drawIcon(ICONS.external)])
  row.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    app.openExternal(url)
  })
  return row
}

function drawTools(app: FeatureApi, list: HTMLElement, project: Project, links: Links | null, onUnmount: (fn: () => void) => void): void {
  const status = el(document, 'span', { class: 'sr-only', attrs: { role: 'status', 'aria-live': 'polite' } })
  let restore: (() => void) | null = null
  let timer = 0
  onUnmount(() => clearTimeout(timer))
  for (const command of installCommands(project)) {
    const label = strings.copyCommand(command.manager)
    const text = el(document, 'span', { text: label })
    const row = el(document, 'button', { class: ROW, attrs: { type: 'button', 'aria-label': label } }, [drawIcon(ICONS.terminal), text, drawIcon(ICONS.copy)])
    row.addEventListener('click', () => {
      navigator.clipboard.writeText(command.text).then(
        () => {
          clearTimeout(timer)
          restore?.()
          text.textContent = strings.copied
          row.lastElementChild?.replaceWith(drawIcon(ICONS.check))
          status.textContent = strings.copied
          restore = () => {
            text.textContent = label
            row.lastElementChild?.replaceWith(drawIcon(ICONS.copy))
            status.textContent = ''
            restore = null
          }
          timer = window.setTimeout(restore, COPIED_MS)
        },
        (e: unknown) => app.report(`command not copied (${String(e)})`),
      )
    })
    list.append(row)
  }
  if (links) list.append(externalRow(app, ICONS.fileCode, strings.decompileWith('slicer'), links.slicer))
  if (links?.modsrc) list.append(externalRow(app, ICONS.fileCode, strings.decompileWith('modsrc'), links.modsrc))
  const embed = embedUrl(project)
  if (embed) list.append(externalRow(app, ICONS.code, strings.embed, embed))
  list.after(status)
}

function monetizationText(project: Project | null): string | null {
  const state = project && monetization(project)
  return state ? strings[state] : null
}

function pageShows(project: Project | null): project is Project {
  const title = document.querySelector(PAGE_TITLE)
  return !!project && (!title || title.textContent?.trim() === project.name.trim())
}

const sidebar: StrategyHooks = {
  ready(api) {
    const app = featureApi(api)
    const publicApi = createPublicApi()
    const emptyView = (route: string): View => ({ route, project: null, modpacks: [], tools: null })
    let view = emptyView('')
    let missingReported = false

    const details = (): Element | null => {
      const found = document.querySelector(DETAILS)
      if (!found && !missingReported && document.querySelector(`${SIDEBAR}>.project-sidebar-section-legacy,${SIDEBAR}>.project-sidebar-section`)) {
        missingReported = true
        app.report('details section not found in the project sidebar')
      }
      return found
    }
    const atEnd = (before: Element | null): IslandPlace | null => {
      const parent = details()?.parentElement
      return parent ? { parent, before } : null
    }
    const key = () => `${view.project?.id} ${document.querySelector(DETAILS)?.className}`

    const islands = [
      app.option('monetization') &&
        app.island({
          id: 'project-cards-monetization',
          key,
          place() {
            const parent = pageShows(view.project) && monetizationText(view.project) ? details()?.lastElementChild : null
            return parent ? { parent } : null
          },
          render(line, onUnmount) {
            line.append(icon(document, 16, ICONS.currency), el(document, 'div', { text: monetizationText(view.project) ?? '' }))
            report.monetization = true
            onUnmount(() => (report.monetization = false))
          },
        }),
      app.option('tools') &&
        app.island({
          id: TOOLS_ISLAND,
          key,
          place: () => (pageShows(view.project) && view.tools && embedUrl(view.project) ? atEnd(null) : null),
          render(card, onUnmount) {
            const section = details()
            if (!section || !view.project || !view.tools) return
            drawTools(app, drawCard(card, strings.tools, section), view.project, view.tools.links, onUnmount)
            report.tools = true
            onUnmount(() => (report.tools = false))
          },
        }),
      app.option('modpacks') &&
        app.island({
          id: 'project-cards-modpacks',
          key,
          place: () => (pageShows(view.project) && view.modpacks.length ? atEnd(document.querySelector(`${SIDEBAR}>[data-modranth-island="${TOOLS_ISLAND}"]`)) : null),
          render(card, onUnmount) {
            const section = details()
            if (!section) return
            drawModpacks(app, drawCard(card, strings.modpacks, section), view.modpacks)
            report.modpacks = view.modpacks.length
            onUnmount(() => (report.modpacks = 0))
          },
        }),
    ]
    const refresh = () => {
      for (const island of islands) if (island) island.refresh()
    }

    const load = async (mine: View) => {
      const failed = (e: unknown) => {
        report.lastError = e instanceof Error ? e.message : String(e)
      }
      try {
        const project = await publicApi.get<Project>(`/v3/project/${encodeURIComponent(mine.route)}`)
        mine.project = project
        if (view === mine) refresh()
        await Promise.all([
          app.option('modpacks') &&
            fetchModpacks(publicApi, project).then((modpacks) => {
              mine.modpacks = modpacks
            }, failed),
          app.option('tools') &&
            fetchDecompilerLinks(publicApi, project).then(
              (links) => {
                mine.tools = { links }
              },
              (e: unknown) => {
                mine.tools = { links: null }
                failed(e)
              },
            ),
        ])
        if (view === mine) refresh()
      } catch (e) {
        failed(e)
      }
    }
    const sync = () => {
      const { path, params } = app.route()
      const route = path.startsWith('/project/') ? (params.id ?? '') : ''
      if (route === view.route || (view.project && (route === view.project.id || route === view.project.slug))) return
      view = emptyView(route)
      refresh()
      if (route) void load(view)
    }
    app.onRoute(sync)
    sync()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { sidebar }

export default code
