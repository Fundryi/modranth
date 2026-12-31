import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { projectTitle } from '../../shared/project-title.ts'
import { endWithLibrary, withoutFade } from './start-screen.ts'
import { guardIncompatible, placeIn, versionList, type Place, type Project } from './version-list.ts'

const CACHE = 'plugin:cache|get_'
const FRESH = 'must_revalidate'
const AGAIN_MS = 5000
const FIXED_WAIT_MS = 200
const LEAST_BETWEEN_MS = 400
const LONGEST_HOLD_MS = 3000

const report = { asked: 0, hurried: 0 }

const setsRequest = (target: Element): boolean => !!target.closest('.app-sidebar') || !!target.closest('.tabular-nums')?.querySelector('.page-number-container')

const content: StrategyHooks = {
  documentStart(api) {
    if (api.option('start')) withoutFade(api)
    if (api.option('projects')) guardIncompatible(api)
  },
  ready(api) {
    let asked: { id: string; at: number; project: Promise<Project | null> } | null = null
    let hurriedAt = -LEAST_BETWEEN_MS
    let stopWatching: (() => void) | null = null
    let coming: { id: string; at: number } | null = null
    const projects = new Map<string, Pick<Project, 'id' | 'title'> | null>()

    const ask = (id: string): Promise<Project | null> => {
      if (asked?.id === id && performance.now() - asked.at < AGAIN_MS) return asked.project
      report.asked++
      const project = api.askEarly<Project>(`${CACHE}project`, { id, cacheBehaviour: FRESH }, true).catch(() => null)
      asked = { id, at: performance.now(), project }
      const askForRest = async () => {
        const [found] = await Promise.all([project, api.askEarly(`${CACHE}project_v3`, { id, cacheBehaviour: FRESH })])
        if (!found || asked?.project !== project) return
        await Promise.all([
          found.team && api.askEarly(`${CACHE}team`, { id: found.team }),
          found.organization && api.askEarly(`${CACHE}organization`, { id: found.organization }),
        ])
      }
      askForRest().catch(() => {})
      return project.then((found) => {
        const known = found ? { id: found.id, title: found.title } : projects.get(id) ?? null
        for (const name of [id, found?.id, found?.slug]) if (name) projects.set(name, known)
        return found
      })
    }
    const isSame = (from: Place, to: Place) => from.id === to.id || (!!projects.get(from.id) && projects.get(from.id)?.id === projects.get(to.id)?.id)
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
      const list = versionList(api)
      const askFor = (from: Place | null, to: Place) => {
        if (from && (from.id === to.id || (isSame(from, to) && from.instance === to.instance && from.isServer === to.isServer))) return
        list.expect(to, ask(to.id), /^\/browse\/(?!server)/.test(api.route().path))
      }
      api.router.beforeEach(({ fullPath }) => {
        const from = list.here()
        const to = placeIn(fullPath)
        if (!from || !to) coming = to && { id: to.id, at: performance.now() }
        if (!to) return
        askFor(from, to)
        return Promise.all([from && !isSame(from, to) && firstPage(), list.prepare(to)]).then(() => {})
      })
      listen('pointerdown', (event) => {
        if (event.button !== 0 || event.pointerType !== 'mouse' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="/project/"]') : null
        const to = link && link.target !== '_blank' ? placeIn(link.pathname + link.search) : null
        if (!to) return
        askFor(list.here(), to)
        void list.prepare(to)
      })
    }
    if (api.option('discover')) {
      listen('click', ({ target }) => {
        if (target instanceof Element && setsRequest(target) && api.route().path.startsWith('/browse/')) skipWait()
      })
    }
    api.onDispose(() => stopWatching?.())
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
