import type { StartApi } from '../../loader/src/api.ts'

export function sidebarViewport(): Element | null {
  const host = document.querySelector('.app-sidebar .app-sidebar-scrollable')
  if (!host) return null
  return host.querySelector('[data-overlayscrollbars-viewport]') || host
}

export function bottomFadeNeeded(viewport: Element): boolean {
  const scrollHeight = viewport.scrollHeight
  const clientHeight = viewport.clientHeight
  return scrollHeight > clientHeight + 1 && viewport.scrollTop < scrollHeight - clientHeight - 1
}

export function trackBottomFade(api: StartApi, name: string): void {
  api.markData(name, () => {
    const fade = document.querySelector('.app-sidebar .sidebar-scroll-fade.bottom-0')
    const viewport = sidebarViewport()
    if (!fade || !viewport) return null
    const watch = viewport.firstElementChild ? [viewport, viewport.firstElementChild] : [viewport]
    return { element: fade, value: bottomFadeNeeded(viewport) ? '1' : '0', watch }
  })
}
