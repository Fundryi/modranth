import type { ReadyApi } from '../../loader/src/api.ts'
import { el, icon } from '../../loader/src/ui/dom.ts'
import { BOX, CROSS } from './icons.ts'
import css from './instance.css'
import { words } from './words.ts'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

export interface AppWindow {
  element: HTMLElement
  body: HTMLElement
  footer: HTMLElement
  close(): void
}

const styled = new WeakSet<ReadyApi>()

interface ModalBehavior {
  noblur?: { value?: boolean }
  onShow?(): void
  onHide?(): void
}

export function useStyles(api: ReadyApi): void {
  if (styled.has(api)) return
  styled.add(api)
  api.addStyle(css, true)
}

export function button(label: string, onClick: () => void, kind: 'plain' | 'main' | 'danger' | 'small' | 'quiet' = 'plain'): HTMLButtonElement {
  return el(document, 'button', { class: `modranth-button ${kind}`, text: label, attrs: { type: 'button' }, onClick })
}

export function cross(label: string, onClick: () => void): HTMLButtonElement {
  return el(document, 'button', { class: 'modranth-cross', attrs: { type: 'button', 'aria-label': label }, onClick }, [icon(document, 16, CROSS)])
}

export function entryIcon(url?: string | null): HTMLElement {
  return url ? el(document, 'img', { class: 'modranth-entry-icon', attrs: { src: url, alt: '', loading: 'lazy' } }) : el(document, 'span', { class: 'modranth-entry-icon' }, [icon(document, 16, BOX)])
}

export function openWindow(api: ReadyApi, spec: { title: string; wide?: boolean; onClose?(): void }): AppWindow {
  useStyles(api)
  const before = document.activeElement
  const behavior = api.rootProvide<ModalBehavior>('modrinth:modalBehavior')
  const depth = Math.max(-1, ...[...document.querySelectorAll<HTMLElement>('[data-modal-root]')].map((e) => Number(e.dataset.modalDepth) || 0)) + 1
  const body = el(document, 'div', { class: 'modranth-window-body' })
  const footer = el(document, 'div', { class: 'modranth-window-footer' })
  const heading = el(document, 'h2', { text: spec.title, attrs: { id: `modranth-window-title-${depth}` } })
  const cross = el(document, 'button', { class: 'modranth-window-close', attrs: { type: 'button', 'aria-label': words.close } }, [icon(document, 20, CROSS)])
  const panel = el(document, 'div', { class: `modranth-window${spec.wide ? ' wide' : ''}`, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': heading.id, tabindex: '-1' } }, [
    el(document, 'div', { class: 'modranth-window-head', attrs: { 'data-tauri-drag-region': '' } }, [heading, cross]),
    body,
    footer,
  ])
  const back = el(document, 'div', { class: `modranth-window-back${behavior?.noblur?.value ? ' noblur' : ''}` })
  const closeByMouse = (event: MouseEvent) => {
    if (event.detail !== 2) close()
  }
  back.addEventListener('click', closeByMouse)
  cross.addEventListener('click', closeByMouse)
  const root = el(document, 'div', { class: 'modranth-window-root', attrs: { 'data-modal-root': '', 'data-modal-depth': String(depth) } }, [
    back,
    el(document, 'div', { class: 'modranth-window-grip', attrs: { 'data-tauri-drag-region': '' } }),
    panel,
  ])
  root.style.setProperty('--modranth-layer', String(119 + depth * 10))

  let open = true
  const topmost = () => [...document.querySelectorAll<HTMLElement>('[data-modal-root]')].every((e) => e === root || (Number(e.dataset.modalDepth) || 0) < Number(root.dataset.modalDepth))
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing || event.defaultPrevented || !topmost()) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      const stops = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.getClientRects().length)
      const edge = event.shiftKey ? stops[0] : stops.at(-1)
      const active = document.activeElement
      const isPast = active && edge && active.compareDocumentPosition(edge) & (event.shiftKey ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING)
      if (panel.contains(active) && active !== edge && !isPast) return
      event.preventDefault()
      ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
    }
  }
  const onClick = (event: MouseEvent) => {
    const beneath = event.target instanceof Element ? event.target.closest('.app-viewport [data-modranth-island],[data-modal-root] [data-modranth-island]') : null
    if (!beneath || root.contains(beneath) || !topmost()) return
    event.preventDefault()
    event.stopPropagation()
    panel.focus({ preventScroll: true })
  }
  const { path } = api.route()
  const stopRoute = api.onRoute((route) => {
    if (route.path !== path) close()
  })
  const close = api.onDispose(() => {
    if (!open) return
    open = false
    stopRoute()
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('click', onClick, true)
    window.removeEventListener('beforeunload', close)
    root.remove()
    behavior?.onHide?.()
    if (document.activeElement === document.body && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    spec.onClose?.()
  })
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('click', onClick, true)
  window.addEventListener('beforeunload', close)
  document.body.append(root)
  behavior?.onShow?.()
  panel.focus({ preventScroll: true })
  return { element: root, body, footer, close }
}
