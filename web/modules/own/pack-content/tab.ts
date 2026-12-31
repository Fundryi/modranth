import type { AppRoute, ReadyApi, RouteTarget } from '../../../loader/src/api.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { perTurn } from '../../shared/turn.ts'
import { strings } from './strings.ts'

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

export interface Tab {
  refresh(): void
  sync(): void
  leave(route: AppRoute): void
}

const HASH = '#modranth-content'
const TAB = 'pack-content-tab'
const OPEN = 'data-modranth-content-open'
const TO_THE_LEFT = 'data-modranth-content-left'
const EDGES = ['left', 'top', 'right', 'bottom']
const SLIDE_MS = 400
const START_PAGE = /^\/project\/[^/]+\/?$/

export function readPage({ path, params, query, hash }: AppRoute): Page | null {
  const project = /^\/project\/[^/]+/.test(path) ? params.id : undefined
  return project ? { project, path: `/project/${encodeURIComponent(project)}`, query, open: hash === HASH && START_PAGE.test(path) } : null
}

const versionsTab = perTurn((css: string) => document.querySelector<HTMLElement>(css))

export function findTabs(): Tabs | null {
  const versions = versionsTab('.app-viewport nav>a[data-tab][href^="/project/"][href*="/versions"]')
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

export function createTab(api: ReadyApi, page: () => Page | null, count: () => number | null): Tab {
  let lit: Tabs | null = null

  const island = api.island({
    id: TAB,
    tag: 'a',
    key: () => JSON.stringify([page()?.path, page()?.query, count()]),
    place() {
      const tabs = count() === null ? null : findTabs()
      return tabs && { parent: tabs.nav, before: tabs.versions }
    },
    render(element) {
      const now = page()
      const versions = findTabs()?.versions
      const label = versions?.querySelector('.tab-color')
      if (!now || !versions || !label) throw new Error('the tabs look different')
      element.className = [...versions.classList].filter((name) => !/^(router-link|bg-|rounded-full$)/.test(name)).join(' ')
      for (const { name } of versions.attributes) if (name.startsWith('data-v-')) element.setAttribute(name, '')
      const text = label.cloneNode(false) as Element
      text.classList.remove('text-button-textSelected')
      text.classList.add('text-contrast')
      const inside = count()
      text.append(strings.tab, ...(inside ? [' ', el(document, 'span', { class: 'modranth-content-count', text: String(inside) })] : []))
      element.append(text)
      link(api, element, { path: now.path, query: now.query, hash: HASH })
    },
  })

  const ownTab = (nav: Element) => nav.querySelector<HTMLElement>(`:scope>[data-modranth-island=${TAB}]`)
  const dim = (left = false, restore = true) => {
    if (!lit) return
    const { nav, description } = lit
    lit = null
    nav.removeAttribute(OPEN)
    for (const edge of EDGES) nav.style.removeProperty(`--modranth-content-${edge}`)
    ownTab(nav)?.removeAttribute('aria-current')
    if (restore && description.getAttribute('aria-current') === 'false') description.setAttribute('aria-current', 'page')
    if (!left) return
    nav.setAttribute(TO_THE_LEFT, '')
    api.after(SLIDE_MS, () => nav.removeAttribute(TO_THE_LEFT))
  }
  const sync = () => {
    const tabs = page()?.open ? findTabs() : null
    const tab = tabs && ownTab(tabs.nav)
    if (!tabs || !tab) return dim()
    const { nav, description } = tabs
    if (lit?.nav !== nav) dim()
    if (!lit) {
      const slider = nav.querySelector<HTMLElement>(':scope>[aria-hidden=true].absolute')
      nav.setAttribute(OPEN, slider && slider.offsetLeft > tab.offsetLeft ? 'left' : 'right')
    }
    lit = tabs
    const edges = [tab.offsetLeft, tab.offsetTop, nav.clientWidth - tab.offsetLeft - tab.offsetWidth, nav.clientHeight - tab.offsetTop - tab.offsetHeight]
    EDGES.forEach((edge, i) => nav.style.setProperty(`--modranth-content-${edge}`, `${edges[i]}px`))
    nav.removeAttribute(TO_THE_LEFT)
    tab.setAttribute('aria-current', 'page')
    if (description.getAttribute('aria-current') === 'page') description.setAttribute('aria-current', 'false')
  }
  api.onDomChange(sync)
  api.onDispose(() => dim())
  return {
    refresh: island.refresh,
    sync,
    leave({ path, hash }) {
      dim(START_PAGE.test(path) && !hash, !hash)
    },
  }
}
