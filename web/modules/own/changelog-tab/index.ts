import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { loaderName, loadersFor, type Version } from '../../shared/content.ts'
import { drawMarkdown } from '../../shared/markdown.ts'
import { findTabs, link, projectTab, readPage, type Page } from '../../shared/project-tab.ts'
import { button, useStyles } from '../../shared/window.ts'
import { day, strings } from './strings.ts'

interface Instance {
  id: string
  name: string
  loader: string
  game_version: string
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
const PAGE_SIZE = 10
const SPARE = 5
const MOST_TAGS = 3
const WITHOUT_LOADER = ['datapack', 'minecraft', 'vanilla', 'canvas', 'iris', 'optifine']
const RELEASE = /^\d+(\.\d+)+$/

const report = { open: false, shown: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    let page = readPage(api.route(), HASH)
    let feed: Feed | null = null
    let everything = false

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
      link(api, number, { path: `${path}/version/${encodeURIComponent(version.id)}`, query })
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
    const tab = projectTab(api, { name: 'changelog', id: TAB, list: LIST, hash: HASH, afterVersions: true, page: () => page, label: () => [strings.tab], isLeft: (path) => !path.endsWith('/gallery') })
    api.onRoute((route) => {
      const before = page
      page = readPage(route, HASH)
      if (page?.project !== before?.project) {
        feed = null
        everything = false
      }
      report.open = !!page?.open
      if (!page?.open) tab.leave(route)
      if (page?.open === before?.open) return
      list.refresh()
      tab.sync()
      if (page?.project === before?.project) document.querySelector('.app-viewport')?.scrollTo(0, 0)
    })
    tab.sync()
    api.onDispose(() => {
      page = feed = null
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
