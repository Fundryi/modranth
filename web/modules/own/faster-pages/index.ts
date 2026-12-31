import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { projectTitle } from '../../shared/project-title.ts'
import { endWithLibrary, withoutFade } from './start-screen.ts'
import { guardIncompatible, versionList } from './version-list.ts'

interface Project {
  id: string
  slug?: string | null
  title: string
  versions?: string[]
  team?: string | null
  organization?: string | null
}

const CACHE = 'plugin:cache|get_'
const FRESH = 'must_revalidate'
const AGAIN_MS = 5000
const FIXED_WAIT_MS = 200
const LEAST_BETWEEN_MS = 400
const LONGEST_HOLD_MS = 3000

const report = { asked: 0, hurried: 0 }

const projectIn = (path: string): string | null => {
  try {
    return decodeURIComponent(path.match(/^\/project\/([^/?#]+)/)?.[1] ?? '') || null
  } catch {
    return null
  }
}

const setsRequest = (target: Element): boolean => !!target.closest('.app-sidebar') || !!target.closest('.tabular-nums')?.querySelector('.page-number-container')

const content: StrategyHooks = {
  documentStart(api) {
    if (api.option('start')) withoutFade(api)
    if (api.option('projects')) guardIncompatible(api)
  },
  ready(api) {
    let isLive = true
    let asked: string | null = null
    let askedAt = 0
    let hurriedAt = -LEAST_BETWEEN_MS
    let stopWatching: (() => void) | null = null
    let coming: { id: string; at: number } | null = null
    const projects = new Map<string, Pick<Project, 'id' | 'slug' | 'title'> | null>()
    const list = api.option('projects') ? versionList(api) : null

    const ask = async (id: string) => {
      if (id === asked && performance.now() - askedAt < AGAIN_MS) return
      asked = id
      askedAt = performance.now()
      report.asked++
      const [project] = await Promise.all([api.askEarly<Project>(`${CACHE}project`, { id, cacheBehaviour: FRESH }, true), api.askEarly(`${CACHE}project_v3`, { id, cacheBehaviour: FRESH })])
      projects.set(id, project ? { id: project.id, slug: project.slug, title: project.title } : projects.get(id) ?? null)
      if (!project || !isLive || asked !== id) return
      const { versions } = project
      await Promise.all([
        versions?.length && list?.isUsable(id, versions).then((isUsable) => isUsable || api.askEarly(`${CACHE}version_many`, { ids: versions, cacheBehaviour: FRESH })),
        project.team && api.askEarly(`${CACHE}team`, { id: project.team }),
        project.organization && api.askEarly(`${CACHE}organization`, { id: project.organization }),
      ])
    }
    const isSame = (from: string | null, to: string) => {
      const project = from === null ? null : projects.get(from)
      return from === to || project?.id === to || project?.slug === to
    }
    const askFor = (address: string) => {
      const id = projectIn(address)
      if (!id || isSame(projectIn(api.route().path), id)) return
      list?.expect(address)
      ask(id).catch(() => projects.set(id, projects.get(id) ?? null))
    }
    const firstPage = async (): Promise<void> => {
      const first = coming
      const left = first ? first.at + LONGEST_HOLD_MS - performance.now() : 0
      const stands = () => {
        const project = projects.get(first?.id ?? '')
        return project === null || (!!project && !!projectTitle(project.title))
      }
      if (left > 0 && !stands()) await new Promise<void>((resolve) => {
        const stops = [api.onDomChange(() => stands() && done()), api.after(left, () => done())]
        const done = () => {
          for (const stop of stops) stop()
          resolve()
        }
      })
      if (coming === first) coming = null
    }

    const skipWait = () => {
      const now = performance.now()
      if (stopWatching || now - hurriedAt < LEAST_BETWEEN_MS) return
      const real = window.setTimeout
      let isActive = true
      const quick = ((run: () => void, ms?: number, ...rest: []) => {
        const isHurried = isActive && ms === FIXED_WAIT_MS
        if (isHurried) {
          hurriedAt = now
          report.hurried++
        }
        return real.call(window, run, isHurried ? 0 : ms, ...rest)
      }) as typeof window.setTimeout
      const stop = () => {
        isActive = false
        if (window.setTimeout === quick) window.setTimeout = real
        if (stopWatching === stop) stopWatching = null
      }
      real.call(window, stop, 0)
      stopWatching = stop
      window.setTimeout = quick
    }

    const listen = <K extends keyof DocumentEventMap>(type: K, fn: (event: DocumentEventMap[K]) => void) => {
      document.addEventListener(type, fn, { capture: true, passive: true })
      api.onDispose(() => document.removeEventListener(type, fn, { capture: true }))
    }
    if (api.option('start')) endWithLibrary(api)
    if (api.option('projects')) {
      api.router.beforeEach(({ fullPath }) => {
        const from = projectIn(api.route().path)
        const to = projectIn(fullPath)
        askFor(fullPath)
        if (!from || !to) coming = to ? { id: to, at: performance.now() } : null
        return Promise.all([from && to && !isSame(from, to) && firstPage(), list?.prepare(fullPath)]).then(() => {})
      })
      listen('pointerdown', (event) => {
        if (event.button !== 0 || event.pointerType !== 'mouse' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="/project/"]') : null
        if (!link || link.target === '_blank') return
        askFor(link.pathname + link.search)
        list?.prepare(link.pathname)
      })
    }
    if (api.option('discover')) {
      listen('click', ({ target }) => {
        if (api.route().path.startsWith('/browse/') && target instanceof Element && setsRequest(target)) skipWait()
      })
    }
    api.onDispose(() => {
      isLive = false
      stopWatching?.()
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
