import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'

interface Project {
  versions?: string[]
  team?: string | null
  organization?: string | null
}

const CACHE = 'plugin:cache|get_'
const FRESH = 'must_revalidate'
const AGAIN_MS = 5000
const FIXED_WAIT_MS = 200
const LEAST_BETWEEN_MS = 400
const NO_FADE = '.splash-fade-leave-active{transition-duration:0s!important}'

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
    if (api.option('start')) api.addStyle(NO_FADE)
  },
  ready(api) {
    let isLive = true
    let asked: string | null = null
    let askedAt = 0
    let hurriedAt = -LEAST_BETWEEN_MS
    let stopWatching: (() => void) | null = null

    const ask = async (id: string) => {
      if (id === asked && performance.now() - askedAt < AGAIN_MS) return
      asked = id
      askedAt = performance.now()
      report.asked++
      const [project] = await Promise.all([api.askEarly<Project>(`${CACHE}project`, { id, cacheBehaviour: FRESH }, true), api.askEarly(`${CACHE}project_v3`, { id, cacheBehaviour: FRESH })])
      if (!project || !isLive || asked !== id) return
      await Promise.all([
        project.versions?.length && api.askEarly(`${CACHE}version_many`, { ids: project.versions, cacheBehaviour: FRESH }),
        project.team && api.askEarly(`${CACHE}team`, { id: project.team }),
        project.organization && api.askEarly(`${CACHE}organization`, { id: project.organization }),
      ])
    }
    const askFor = (path: string) => {
      const id = projectIn(path)
      if (id && id !== projectIn(api.route().path)) ask(id).catch(() => {})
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
    if (api.option('projects')) {
      api.router.beforeEach(({ path }) => askFor(path))
      listen('pointerdown', (event) => {
        if (event.button !== 0 || event.pointerType !== 'mouse' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="/project/"]') : null
        if (link && link.target !== '_blank') askFor(link.pathname)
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
