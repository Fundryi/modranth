import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { RequestError } from '../../../loader/src/public-api.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { loadVersions, type Version } from '../../shared/content.ts'
import { findTabs, projectTab, readPage } from '../../shared/project-tab.ts'
import { button, useStyles } from '../../shared/window.ts'
import { contentsOf, type Contents } from './contents.ts'
import { drawList, searchField, type Visit } from './list.ts'
import { createNames } from './names.ts'
import { createPack, type Picked } from './pack.ts'
import { strings } from './strings.ts'
import { showUpdates } from './update.ts'

interface Feed {
  version: string
  known: Version | undefined
  contents: Contents | undefined
  state: 'loading' | 'ready' | 'failed'
  lacking: boolean
}

const HASH = '#modranth-content'
const LIST = 'pack-content'
const SKELETONS = 8
const RESTORE_MS = 2000
const STEADY_FRAMES = 8
const INTERRUPTIONS = ['wheel', 'touchstart', 'mousedown', 'keydown']

const report = { open: false, version: null as string | null, projects: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    const names = createNames(api)
    const pack = createPack()
    const feeds = new Map<string, Feed>()
    const visits = new Map<string, Visit>()
    let page = readPage(api.route(), HASH)
    let visit: Visit | null = null
    let stopRestore = () => {}
    const viewport = () => document.querySelector<HTMLElement>('.app-viewport')

    const failed = (e: unknown) => {
      report.lastError = message(e)
      api.loadFailed('modpack content', e)
    }
    const picked = (): Picked | null => {
      const nav = page && findTabs()?.nav
      return page && nav ? pack.picked(page, nav) : null
    }
    const contentsNow = (from: Picked) => from.contents ?? feeds.get(from.version)?.contents
    const listed = ({ projects }: Contents) => [...projects.keys()].filter((id) => !names.isGone(id)).length
    const count = (): number | null => {
      const now = picked()
      if (!now) return null
      const contents = contentsNow(now)
      return contents ? listed(contents) : 0
    }

    const load = async (feed: Feed) => {
      const from = page?.project
      feed.state = 'loading'
      feed.lacking = false
      const lack = (e: unknown) => {
        feed.lacking = true
        failed(e)
      }
      try {
        feed.known ??= (await loadVersions(api, [feed.version])).get(feed.version)
        if (!feed.known) throw new RequestError(404, `version ${feed.version} not found`)
        if (!page?.open || page.project !== from) return void feeds.delete(feed.version)
        feed.contents = contentsOf(feed.known)
        const { projects } = feed.contents
        await Promise.all([names.loadProjects([...projects.keys()]), names.loadNumbers([...projects.values()].flatMap(({ versions }) => versions)).catch(lack)])
        feed.state = 'ready'
      } catch (e) {
        feed.state = 'failed'
        lack(e)
      }
      if (page?.open && picked()?.version === feed.version) redraw()
    }
    const feedOf = ({ version, known, contents }: Picked): Feed => {
      const feed: Feed = feeds.get(version) ?? { version, known, contents, state: 'loading', lacking: false }
      if (!feeds.has(version)) {
        feeds.set(version, feed)
        void load(feed)
      }
      return feed
    }

    const arrive = (): Visit => {
      for (const [version, { lacking }] of feeds) if (lacking) feeds.delete(version)
      const { position, current } = (history.state ?? {}) as { position?: number; current?: string }
      const place = `${position} ${current}`
      const here = (position === undefined ? undefined : visits.get(place)) ?? { kind: null, query: '', top: 0 }
      visits.set(place, here)
      visit = here
      return here
    }
    const restore = ({ top }: Visit) => {
      stopRestore()
      const scroller = viewport()
      if (!top || !scroller) return
      const until = performance.now() + RESTORE_MS
      let steady = 0
      let frame = 0
      stopRestore = () => {
        cancelAnimationFrame(frame)
        for (const name of INTERRUPTIONS) removeEventListener(name, stopRestore, true)
        stopRestore = () => {}
      }
      for (const name of INTERRUPTIONS) addEventListener(name, stopRestore, { capture: true, passive: true })
      const attempt = () => {
        steady = Math.abs(scroller.scrollTop - top) <= 1 ? steady + 1 : 0
        if (!steady) scroller.scrollTo(0, top)
        if (steady > STEADY_FRAMES || performance.now() > until) stopRestore()
        else frame = requestAnimationFrame(attempt)
      }
      queueMicrotask(() => scroller.scrollTo(0, top))
      frame = requestAnimationFrame(attempt)
    }
    api.onDispose(() => stopRestore())

    const about = ({ fits }: Picked, { known, contents }: Feed): HTMLElement | null => {
      if (!known || !contents) return null
      const version = el(document, 'b', { text: known.version_number })
      const inside = listed(contents)
      const unnamed = contents.files.length + contents.projects.size - inside
      const empty = !contents.projects.size && !contents.files.length
      return el(document, 'p', { class: 'modranth-content-about' }, [
        ...((fits ? strings.fitting.parts({ version, instance: el(document, 'b', { text: fits.name }) }) : strings.newest.parts({ version })) as Array<Node | string>),
        ...(empty ? [' ', strings.noList] : contents.complete ? [] : [' ', strings.byAuthor]),
        ...(unnamed ? [' ', (inside ? strings.alsoFiles : strings.onlyFiles)({ count: unnamed })] : []),
      ])
    }

    const list = api.island({
      id: LIST,
      key: () => `${picked()?.version} ${visit ? [...visits.values()].indexOf(visit) : ''}`,
      place() {
        const now = picked()
        if (pack.missing()) return { missing: 'the data of the project page was not found' }
        const row = page?.open && now ? findTabs()?.row : null
        return row?.parentElement ? { parent: row.parentElement, before: row.nextSibling } : null
      },
      render(element, onUnmount) {
        const now = picked()
        if (!now || !page) return
        const at = visit ?? arrive()
        const feed = feedOf(now)
        const { contents, state } = feed
        report.version = feed.known?.version_number ?? null
        report.projects = contents?.projects.size ?? 0
        element.className = 'modranth-content'
        element.setAttribute('role', 'region')
        element.setAttribute('aria-label', strings.tab)
        const inside = contents && listed(contents)
        const head = el(document, 'div', { class: 'modranth-content-head' })
        const top = el(document, 'div', { class: 'modranth-content-top' }, [...(inside === 0 ? [] : [head]), about(now, feed) ?? ''])
        element.append(top)
        if (state === 'failed') {
          head.remove()
          const retry = button(strings.again, () => {
            void load(feed)
            redraw()
          })
          element.append(el(document, 'div', { class: 'modranth-content-message', attrs: { role: 'alert' } }, [el(document, 'p', { text: strings.failed }), retry]))
        } else if (state === 'loading') {
          const blank = (name: string) => el(document, 'span', { class: `modranth-content-blank ${name}` })
          head.append(searchField(inside ?? 0, at.query, (value) => (at.query = value)), blank('kinds'))
          const rows = Array.from({ length: Math.min(inside ?? SKELETONS, SKELETONS) }, () => el(document, 'div', { class: 'modranth-content-row' }, [blank('big'), el(document, 'span', { class: 'grow' }, [blank('line'), blank('line long')])]))
          element.append(el(document, 'div', { attrs: { role: 'status', 'aria-label': strings.loading } }, rows))
        } else if (contents && inside) {
          const { i } = page.query
          element.append(drawList(api, { contents, names, visit: at, query: typeof i === 'string' ? { i } : {}, head, onUnmount }))
          restore(at)
        }
        if (!top.childElementCount) top.remove()
      },
    })
    const tab = projectTab(api, {
      name: 'content',
      id: 'pack-content-tab',
      list: LIST,
      hash: HASH,
      afterVersions: false,
      page: () => page,
      key: count,
      label: () => [strings.tab, ...(count() ? [' ', el(document, 'span', { class: 'modranth-content-count', text: String(count()) })] : [])],
      isLeft: (path) => /^\/project\/[^/]+\/?$/.test(path),
    })
    const redraw = () => {
      const own = `[data-modranth-island=${LIST}]`
      const active = document.activeElement
      const before = active?.matches(`${own} input,${own} [role=alert] button`) ? active : null
      const caret = before instanceof HTMLInputElement ? before.selectionStart : null
      list.refresh()
      if (!before) return
      const next = document.querySelector<HTMLElement>(`${own} input,${own} [role=alert] button`)
      next?.focus({ preventScroll: true })
      if (next instanceof HTMLInputElement && caret !== null) next.setSelectionRange(caret, caret)
    }
    api.router.beforeEach(() => {
      if (visit) visit.top = viewport()?.scrollTop ?? 0
    })
    api.onRoute((route) => {
      const before = page
      page = readPage(route, HASH)
      report.open = !!page?.open
      stopRestore()
      visit = null
      const top = page?.open ? arrive().top : 0
      if (page?.project !== before?.project) pack.forget()
      if (!page?.open) tab.leave(route)
      if (!page?.open && !before?.open) return
      list.refresh()
      tab.sync()
      queueMicrotask(tab.sync)
      if (page?.project === before?.project && page?.open !== before?.open && !top) viewport()?.scrollTo(0, 0)
    })
    api.onDispose(() => {
      page = visit = null
      pack.forget()
    })
    if (page?.open) arrive()
    tab.sync()
    showUpdates(api, names, failed)
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
