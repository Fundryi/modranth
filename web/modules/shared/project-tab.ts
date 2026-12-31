import type { AppRoute, ReadyApi, RouteTarget } from '../../loader/src/api.ts'
import { perTurn } from './turn.ts'

export interface Page {
  project: string
  path: string
  query: AppRoute['query']
  open: boolean
}

interface Tabs {
  nav: HTMLElement
  row: Element
  description: HTMLElement
  versions: HTMLElement
}

export interface ProjectTab {
  sync(): void
  leave(route: AppRoute): void
}

const EDGES = ['left', 'top', 'right', 'bottom']
const SLIDE_MS = 400
const START_PAGE = /^\/project\/[^/]+\/?$/

export function readPage({ path, params, query, hash }: AppRoute, own: string): Page | null {
  const project = /^\/project\/[^/]+/.test(path) ? params.id : undefined
  return project ? { project, path: `/project/${encodeURIComponent(project)}`, query, open: hash === own && START_PAGE.test(path) } : null
}

const first = perTurn((css: string) => document.querySelector<HTMLElement>(css))

export function findTabs(): Tabs | null {
  const versions = first('.app-viewport nav>a[data-tab][href^="/project/"][href*="/versions"]')
  const nav = versions?.parentElement
  const description = nav?.querySelector<HTMLElement>(':scope>a[data-tab]')
  const row = nav?.parentElement
  return versions && nav && description && row?.classList.contains('contents') && row.parentElement ? { nav, row, description, versions } : null
}

export function link(api: ReadyApi, element: HTMLElement, target: RouteTarget & { query: AppRoute['query'] }): void {
  const query = new URLSearchParams(Object.entries(target.query).flatMap(([name, value]) => [value].flat().map((one) => [name, one]))).toString()
  element.setAttribute('href', `${target.path}${query && `?${query}`}${target.hash ?? ''}`)
  element.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    api.push(target)
  })
}

export function projectTab(api: ReadyApi, spec: { name: string; id: string; list: string; hash: string; afterVersions: boolean; page(): Page | null; key?(): unknown; label(): Array<Node | string>; isLeft(path: string): boolean }): ProjectTab {
  const { name, id, list, hash } = spec
  const open = `data-modranth-${name}-open`
  const toTheLeft = `data-modranth-${name}-left`
  const ownTab = (nav: Element) => nav.querySelector<HTMLElement>(`:scope>[data-modranth-island=${id}]`)
  let lit: Tabs | null = null

  api.island({
    id,
    tag: 'a',
    key: () => JSON.stringify([spec.page()?.path, spec.page()?.query, spec.key?.()]),
    place() {
      const tabs = spec.page() && spec.key?.() !== null ? findTabs() : null
      if (!tabs) return null
      const { nav, versions } = tabs
      if (!spec.afterVersions) return { parent: nav, before: versions }
      const own = ownTab(nav)
      if (own && own.compareDocumentPosition(versions) & Node.DOCUMENT_POSITION_FOLLOWING) versions.after(own)
      return { parent: nav, before: versions.nextSibling }
    },
    render(element) {
      const page = spec.page()
      const versions = findTabs()?.versions
      const label = versions?.querySelector('.tab-color')
      if (!page || !versions || !label) throw new Error('the tabs look different')
      element.className = [...versions.classList].filter((one) => !/^(router-link|bg-|rounded-full$)/.test(one)).join(' ')
      for (const attribute of versions.attributes) if (attribute.name.startsWith('data-v-')) element.setAttribute(attribute.name, '')
      const text = label.cloneNode(false) as Element
      text.classList.remove('text-button-textSelected')
      text.classList.add('text-contrast')
      text.append(...spec.label())
      element.append(text)
      link(api, element, { path: page.path, query: page.query, hash })
    },
  })

  const dim = (left = false, restore = true) => {
    if (!lit) return
    const { nav, description } = lit
    lit = null
    nav.removeAttribute(open)
    for (const edge of EDGES) nav.style.removeProperty(`--modranth-${name}-${edge}`)
    ownTab(nav)?.removeAttribute('aria-current')
    if (restore && description.getAttribute('aria-current') === 'false') description.setAttribute('aria-current', 'page')
    if (!left) return
    nav.setAttribute(toTheLeft, '')
    api.after(SLIDE_MS, () => nav.removeAttribute(toTheLeft))
  }
  const sync = () => {
    const tabs = spec.page()?.open ? findTabs() : null
    const tab = tabs && ownTab(tabs.nav)
    if (!tabs || !tab) return dim()
    const { nav, description } = tabs
    if (lit?.nav !== nav) dim()
    if (!lit) {
      const slider = nav.querySelector<HTMLElement>(':scope>[aria-hidden=true].absolute')
      nav.setAttribute(open, slider && slider.offsetLeft > tab.offsetLeft ? 'left' : 'right')
    }
    lit = tabs
    const edges = [tab.offsetLeft, tab.offsetTop, nav.clientWidth - tab.offsetLeft - tab.offsetWidth, nav.clientHeight - tab.offsetTop - tab.offsetHeight]
    EDGES.forEach((edge, i) => nav.style.setProperty(`--modranth-${name}-${edge}`, `${edges[i]}px`))
    nav.removeAttribute(toTheLeft)
    tab.setAttribute('aria-current', 'page')
    if (description.getAttribute('aria-current') === 'page') description.setAttribute('aria-current', 'false')
  }
  api.onDomChange(sync)
  api.onDispose(() => dim())
  api.markHidden(() => {
    const row = spec.page()?.open && document.querySelector(`[data-modranth-island=${list}]`) ? findTabs()?.row : null
    const all = [...(row?.parentElement?.children ?? [])]
    return row ? all.slice(all.indexOf(row) + 1).filter((element) => element.getAttribute('data-modranth-island') !== list) : []
  }, list)
  return {
    sync,
    leave: (route) => dim(!route.hash && spec.isLeft(route.path), !route.hash),
  }
}
