import type { DomWatch } from '../observer.ts'
import { titleBarBottom } from './dom.ts'

export const PAGE_PATH = '/modranth'
const SHOW_WAIT_MS = 500

export interface AppRouter {
  addRoute(route: { path: string; name: string; component: unknown }): unknown
  push(target: string): Promise<unknown>
  replace(target: string): Promise<unknown>
  back(): void
  afterEach(fn: () => void): () => void
  currentRoute?: { value?: { path?: string } }
}

interface PlaceSpec {
  element(): HTMLElement
  shown(as: 'route' | 'layer'): void
  hidden(): void
}

export interface Place {
  open(): Promise<void>
  leave(): void
  isOpen(): boolean
}

const FILL_CSS = `
.app-contents[data-modranth-open]>.app-viewport{display:flex;flex-direction:column;overflow:hidden;scrollbar-gutter:auto}
.app-contents[data-modranth-open="wide"]{grid-template-columns:minmax(0,1fr)!important}
.app-contents[data-modranth-open="wide"]>.app-sidebar{display:none!important}
`
const OPEN = 'data-modranth-open'

export function fillContent(page: HTMLElement, wide: boolean | null): void {
  const doc = page.ownerDocument
  const contents = page.closest('.app-contents')
  for (const other of doc.querySelectorAll(`[${OPEN}]`)) if (wide === null || other !== contents) other.removeAttribute(OPEN)
  if (wide !== null) contents?.setAttribute(OPEN, wide ? 'wide' : 'beside')
}

export function createPlace(win: Window, watch: DomWatch, router: Partial<AppRouter> | undefined, errors: string[], spec: PlaceSpec): Place {
  const doc = win.document
  let current: 'route' | 'layer' | null = null
  let closeLayer = () => {}

  const style = doc.createElement('style')
  style.textContent = FILL_CSS

  const show = (as: 'route' | 'layer') => {
    current = as
    doc.head.append(style)
    spec.shown(as)
  }
  const hide = () => {
    if (!current) return
    current = null
    style.remove()
    spec.element().remove()
    spec.hidden()
  }

  const page = {
    render: () => null,
    mounted(this: { $el?: Node }) {
      const spot = this.$el
      if (!spot?.parentNode) return
      closeLayer()
      spot.parentNode.insertBefore(spec.element(), spot)
      show('route')
    },
    beforeUnmount() {
      if (current === 'route') hide()
    },
  }

  const isRouter = (r: Partial<AppRouter> | undefined): r is AppRouter => !!r && [r.addRoute, r.push, r.replace, r.back, r.afterEach].every((fn) => typeof fn === 'function')
  let routed: AppRouter | null = null
  if (isRouter(router)) {
    try {
      router.addRoute({ path: PAGE_PATH, name: 'modranth', component: page })
      routed = router
    } catch (e) {
      errors.push('page route: ' + String(e))
    }
  }
  if (routed && win.location.pathname === PAGE_PATH) routed.replace(PAGE_PATH + win.location.search).catch((e: unknown) => errors.push('page route: ' + String(e)))

  const atPage = () => routed?.currentRoute?.value?.path === PAGE_PATH

  const showLayer = () => {
    if (current) return
    const layer = doc.createElement('div')
    layer.setAttribute('data-modranth-layer', '')
    layer.style.cssText = 'position:fixed;z-index:40;overflow:auto;border-top-left-radius:var(--radius-xl,0);background:var(--color-bg,#1d1f23)'
    const fit = () => {
      const area = doc.querySelector('.app-viewport')?.getBoundingClientRect()
      const left = area?.width ? area.left : doc.querySelector('.app-grid-navbar')?.getBoundingClientRect().right ?? 0
      layer.style.left = `${left}px`
      layer.style.top = `${area?.height ? area.top : titleBarBottom(doc) ?? 0}px`
      layer.style.right = `${area?.width ? Math.max(0, win.innerWidth - area.right) : 0}px`
      layer.style.bottom = '0'
    }
    const onClick = (event: Event) => {
      const target = event.target
      if (target instanceof Element && target.closest('.app-grid-navbar,.app-title-bar') && !target.closest('[data-modranth-nav]')) closeLayer()
    }
    const stops = [watch.onFrame(fit), typeof router?.afterEach === 'function' ? router.afterEach(() => closeLayer()) : () => {}]
    doc.addEventListener('click', onClick, true)
    closeLayer = () => {
      closeLayer = () => {}
      doc.removeEventListener('click', onClick, true)
      for (const stop of stops) stop()
      hide()
      layer.remove()
    }
    fit()
    layer.append(spec.element())
    doc.body.append(layer)
    show('layer')
  }

  const appeared = async () => {
    const until = win.performance.now() + SHOW_WAIT_MS
    while (!current && win.performance.now() < until) await new Promise((resolve) => win.setTimeout(resolve, 16))
    return current !== null
  }

  return {
    async open() {
      if (current) return
      if (routed) {
        try {
          const refused = await routed.push(PAGE_PATH)
          if (refused && !atPage()) return
          if (await appeared()) return
          errors.push('page route: the page did not appear, shown as a layer')
        } catch (e) {
          errors.push('page route: ' + String(e))
        }
      }
      showLayer()
    },
    leave() {
      if (current === 'layer') closeLayer()
      if (!routed || !atPage()) return
      if (win.history.state?.back) routed.back()
      else routed.push('/').catch((e: unknown) => errors.push('page route: ' + String(e)))
    },
    isOpen: () => current !== null,
  }
}
