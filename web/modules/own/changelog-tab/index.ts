import type { AppRoute, ModuleCode, RouteTarget, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { loaderName, loadersFor, type Version } from '../../shared/content.ts'
import { drawMarkdown } from '../../shared/markdown.ts'
import { button, useStyles } from '../../shared/window.ts'
import { day, strings } from './strings.ts'

interface Instance {
  id: string
  name: string
  loader: string
  game_version: string
}

interface Page {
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

interface Feed {
  key: string
  project: string
  instance: Instance | null
  fitting: boolean
  versions: Version[]
  pages: number
  more: boolean
  state: 'loading' | 'ready' | 'failed'
}

const HASH = '#modranth-changelog'
const TAB = 'changelog-tab'
const LIST = 'changelog-tab-list'
const OPEN = 'data-modranth-changelog-open'
const TO_THE_LEFT = 'data-modranth-changelog-left'
const SLIDE_MS = 400
const PAGE_SIZE = 10
const SPARE = 5
const MOST_TAGS = 3
const WITHOUT_LOADER = ['datapack', 'minecraft', 'vanilla', 'canvas', 'iris', 'optifine']
const RELEASE = /^\d+(\.\d+)+$/

const report = { open: false, shown: 0, lastError: null as string | null }

function readPage({ path, params, query, hash }: AppRoute): Page | null {
  const project = /^\/project\/[^/]+/.test(path) ? params.id : undefined
  return project ? { project, path: `/project/${encodeURIComponent(project)}`, query, open: hash === HASH && /^\/project\/[^/]+\/?$/.test(path) } : null
}

function findTabs(): Tabs | null {
  const versions = document.querySelector<HTMLElement>('.app-viewport nav>a[data-tab][href^="/project/"][href*="/versions"]')
  const nav = versions?.parentElement
  const description = nav?.querySelector<HTMLElement>(':scope>a[data-tab]')
  const row = nav?.parentElement
  return versions && nav && description && row?.classList.contains('contents') && row.parentElement ? { nav, row, description, versions } : null
}

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    let page = readPage(api.route())
    let lit: Tabs | null = null
    let feed: Feed | null = null
    let everything = false

    const link = (element: HTMLElement, target: RouteTarget & { query: AppRoute['query'] }) => {
      const query = new URLSearchParams(Object.entries(target.query).flatMap(([name, value]) => [value].flat().map((one) => [name, one]))).toString()
      element.setAttribute('href', `${target.path}${query && `?${query}`}${target.hash ?? ''}`)
      element.addEventListener('click', (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        api.push(target)
      })
    }

    api.island({
      id: TAB,
      tag: 'a',
      key: () => JSON.stringify([page?.path, page?.query]),
      place() {
        const tabs = page && findTabs()
        if (!tabs) return null
        const { nav, versions } = tabs
        const own = nav.querySelector(`:scope>[data-modranth-island=${TAB}]`)
        if (own && own.compareDocumentPosition(versions) & Node.DOCUMENT_POSITION_FOLLOWING) versions.after(own)
        return { parent: nav, before: versions.nextSibling }
      },
      render(element) {
        const tabs = findTabs()
        const label = tabs?.versions.querySelector('.tab-color')
        if (!page || !tabs || !label) throw new Error('the tabs look different')
        const { versions } = tabs
        element.className = [...versions.classList].filter((name) => !/^(router-link|bg-|rounded-full$)/.test(name)).join(' ')
        for (const { name } of versions.attributes) if (name.startsWith('data-v-')) element.setAttribute(name, '')
        const text = label.cloneNode(false) as Element
        text.classList.remove('text-button-textSelected')
        text.classList.add('text-contrast')
        text.textContent = strings.tab
        element.append(text)
        link(element, { path: page.path, query: page.query, hash: HASH })
      },
    })

    const slider = ({ nav }: Tabs, tab: HTMLElement) => {
      const edges = { left: tab.offsetLeft, top: tab.offsetTop, right: nav.clientWidth - tab.offsetLeft - tab.offsetWidth, bottom: nav.clientHeight - tab.offsetTop - tab.offsetHeight }
      for (const [edge, px] of Object.entries(edges)) nav.style.setProperty(`--modranth-tab-${edge}`, `${px}px`)
    }
    const light = (tabs: Tabs) => {
      const tab = tabs.nav.querySelector<HTMLElement>(`:scope>[data-modranth-island=${TAB}]`)
      if (!tab) return dim()
      if (lit?.nav !== tabs.nav) dim()
      lit = tabs
      slider(tabs, tab)
      tabs.nav.removeAttribute(TO_THE_LEFT)
      tabs.nav.setAttribute(OPEN, '')
      tab.setAttribute('aria-current', 'page')
      if (tabs.description.getAttribute('aria-current') === 'page') tabs.description.setAttribute('aria-current', 'false')
    }
    const dim = (left = false) => {
      if (!lit) return
      const { nav, description } = lit
      lit = null
      nav.removeAttribute(OPEN)
      for (const edge of ['left', 'top', 'right', 'bottom']) nav.style.removeProperty(`--modranth-tab-${edge}`)
      nav.querySelector(`:scope>[data-modranth-island=${TAB}]`)?.removeAttribute('aria-current')
      if (description.getAttribute('aria-current') === 'false') description.setAttribute('aria-current', 'page')
      if (!left) return
      nav.setAttribute(TO_THE_LEFT, '')
      api.after(SLIDE_MS, () => nav.removeAttribute(TO_THE_LEFT))
    }
    api.onDispose(() => {
      dim()
      page = feed = null
    })

    const instance = (): Instance | null => {
      const { i, sid } = page?.query ?? {}
      if (typeof i !== 'string' || sid) return null
      const all = api.contentQuery<Instance[]>(['instances', 'list'])
      const found = Array.isArray(all) ? all.find(({ id }) => id === i) : undefined
      return typeof found?.game_version === 'string' && typeof found.loader === 'string' ? found : null
    }
    const load = async (from: Feed, before = from.versions.length) => {
      from.state = 'loading'
      try {
        const query = new URLSearchParams({ limit: String(PAGE_SIZE + SPARE), offset: String(from.pages * PAGE_SIZE) })
        if (from.instance && from.fitting) {
          query.set('game_versions', JSON.stringify([from.instance.game_version]))
          query.set('loaders', JSON.stringify([...new Set([...loadersFor(from.instance.loader), ...WITHOUT_LOADER])]))
        }
        const answer = await api.publicApi.get<Version[]>(`/v2/project/${encodeURIComponent(from.project)}/version?${query}`)
        const known = new Set(from.versions.map(({ id }) => id))
        const fresh = answer.filter(({ id, game_versions, loaders }) => !known.has(id) && Array.isArray(game_versions) && Array.isArray(loaders))
        from.versions.push(...fresh.slice(0, PAGE_SIZE))
        from.more = fresh.length > PAGE_SIZE
        from.pages++
        from.state = 'ready'
      } catch (e) {
        from.state = 'failed'
        report.lastError = message(e)
        api.loadFailed('changelogs', e)
      }
      if (feed !== from) return
      report.shown = from.versions.length
      redraw(before)
    }
    const redraw = (before: number) => {
      const own = `[data-modranth-island=${LIST}]`
      const next = [`${own}>.modranth-line button`, `${own}>button`].findIndex((button) => document.activeElement?.matches(button))
      list.refresh()
      const wanted = [`${own}>.modranth-line button`, `${own} article:nth-of-type(${before + 1}) h3 a,${own}>button`][next]
      if (wanted) document.querySelector<HTMLElement>(wanted)?.focus({ preventScroll: true })
    }
    const feedNow = (): Feed | null => {
      if (!page?.open) return null
      const fits = instance()
      const key = JSON.stringify([page.project, fits?.id, fits?.game_version, fits?.loader, everything])
      if (feed?.key !== key) {
        feed = { key, project: page.project, instance: fits, fitting: !everything, versions: [], pages: 0, more: false, state: 'loading' }
        void load(feed)
      }
      return feed
    }

    const tagsOf = (version: Version, loaders: boolean): HTMLElement[] => {
      const releases = version.game_versions.filter((one) => RELEASE.test(one))
      const all = releases.length ? releases : version.game_versions
      const names = all.length > MOST_TAGS ? [strings.range({ first: all[0] ?? '', last: all.at(-1) ?? '' })] : all
      const runs = loaders ? version.loaders.filter((loader) => loader !== 'minecraft').map(loaderName) : []
      return [...names, ...runs].map((text) => el(document, 'span', { class: 'modranth-tag', text }))
    }
    const card = (version: Version, { path, query }: Page, loaders: boolean): HTMLElement => {
      const number = el(document, 'a', { text: version.version_number })
      link(number, { path: `${path}/version/${encodeURIComponent(version.id)}`, query })
      const text = drawMarkdown(api, version.changelog ?? '')
      return el(document, 'article', { class: 'modranth-changelog-card' }, [
        el(document, 'div', { class: 'modranth-changelog-head' }, [
          el(document, 'h3', {}, [number]),
          ...tagsOf(version, loaders),
          el(document, 'time', { text: day(version.date_published), attrs: { datetime: version.date_published } }),
        ]),
        el(document, 'div', { class: 'modranth-text' }, text.length ? text : [el(document, 'p', { text: strings.noText })]),
      ])
    }
    const list = api.island({
      id: LIST,
      key: () => feed?.key ?? '',
      place() {
        const tabs = feedNow() && findTabs()
        return tabs?.row.parentElement ? { parent: tabs.row.parentElement, before: tabs.row.nextSibling } : null
      },
      render(element) {
        if (!feed || !page) return
        const from = feed
        const at = page
        const { versions, state, fitting } = from
        element.className = 'modranth-changelog-tab'
        element.setAttribute('role', 'region')
        element.setAttribute('aria-label', strings.tab)
        const none = state === 'ready' && !versions.length
        if (from.instance) {
          const sentence = !fitting ? strings.allShown : none ? strings.noneFits : strings.onlyFitting
          const swap = button(
            fitting ? strings.showAll : strings.showFitting,
            () => {
              everything = fitting
              redraw(0)
            },
            'small',
          )
          element.append(el(document, 'div', { class: 'modranth-line' }, [el(document, 'span', { class: 'grow' }, sentence.parts({ instance: el(document, 'b', { text: from.instance.name }) })), swap]))
        }
        const loaders = new Set(versions.map((version) => [...version.loaders].sort().join())).size > 1
        element.append(...versions.map((version) => card(version, at, loaders)))
        if (none && !(from.instance && fitting)) element.append(el(document, 'p', { text: strings.noVersions }))
        if (state === 'loading' && !versions.length) element.append(el(document, 'p', { text: strings.loading }))
        if (state === 'failed') element.append(el(document, 'p', { text: strings.failed, attrs: { role: 'alert' } }))
        if (state !== 'failed' && !from.more) return
        const next = button(state === 'failed' ? strings.again : strings.more, () => {
          next.setAttribute('aria-disabled', 'true')
          if (from.state !== 'loading') void load(from)
        })
        element.append(next)
      },
    })
    api.markHidden(() => {
      const row = page?.open && document.querySelector(`[data-modranth-island=${LIST}]`) ? findTabs()?.row : null
      const all = [...(row?.parentElement?.children ?? [])]
      return row ? all.slice(all.indexOf(row) + 1).filter((element) => element.getAttribute('data-modranth-island') !== LIST) : []
    }, TAB)

    const sync = () => {
      const tabs = page?.open ? findTabs() : null
      if (tabs) light(tabs)
      else dim()
    }
    api.onDomChange(sync)
    api.onRoute((route) => {
      const before = page
      page = readPage(route)
      if (page?.project !== before?.project) {
        feed = null
        everything = false
      }
      report.open = !!page?.open
      if (!page?.open) dim(!route.hash && !route.path.endsWith('/gallery'))
      if (page?.open === before?.open) return
      list.refresh()
      sync()
      if (page?.project === before?.project) document.querySelector('.app-viewport')?.scrollTo(0, 0)
    })
    sync()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
