import type { StartApi } from '../../loader/src/api.ts'

export function sidebarViewport(sidebar = document.querySelector('.app-sidebar')): Element | null {
  const host = sidebar?.querySelector('.app-sidebar-scrollable')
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
    const sidebar = document.querySelector('.app-sidebar')
    const fade = sidebar?.querySelector('.sidebar-scroll-fade.bottom-0')
    const viewport = sidebarViewport(sidebar)
    if (!sidebar || !fade || !viewport) return null
    return { element: fade, value: bottomFadeNeeded(viewport) ? '1' : '0', within: sidebar, watch: [viewport, ...viewport.children] }
  })
}
