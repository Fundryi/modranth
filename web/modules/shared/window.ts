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

export function useStyles(api: ReadyApi): void {
  if (styled.has(api)) return
  styled.add(api)
  api.addStyle(css)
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
  const depth = Math.max(-1, ...[...document.querySelectorAll<HTMLElement>('[data-modal-root]')].map((e) => Number(e.dataset.modalDepth) || 0)) + 1
  const body = el(document, 'div', { class: 'modranth-window-body' })
  const footer = el(document, 'div', { class: 'modranth-window-footer' })
  const heading = el(document, 'h2', { text: spec.title, attrs: { id: `modranth-window-title-${depth}` } })
  const cross = el(document, 'button', { class: 'modranth-window-close', attrs: { type: 'button', 'aria-label': words.close }, onClick: () => close() }, [icon(document, 20, CROSS)])
  const panel = el(document, 'div', { class: `modranth-window${spec.wide ? ' wide' : ''}`, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': heading.id, tabindex: '-1' } }, [
    el(document, 'div', { class: 'modranth-window-head', attrs: { 'data-tauri-drag-region': '' } }, [heading, cross]),
    body,
    footer,
  ])
  const root = el(document, 'div', { class: 'modranth-window-root', attrs: { 'data-modal-root': '', 'data-modal-depth': String(depth) } }, [
    el(document, 'div', { class: 'modranth-window-back', onClick: () => close() }),
    el(document, 'div', { class: 'modranth-window-grip', attrs: { 'data-tauri-drag-region': '' } }),
    panel,
  ])
  root.style.setProperty('--modranth-layer', String(119 + depth * 10))

  let open = true
  const topmost = () => [...document.querySelectorAll<HTMLElement>('[data-modal-root]')].every((e) => e === root || (Number(e.dataset.modalDepth) || 0) < depth)
  const onKey = (event: KeyboardEvent) => {
    if (!topmost()) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      const stops = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.getClientRects().length)
      const edge = event.shiftKey ? stops[0] : stops.at(-1)
      const inside = panel.contains(document.activeElement)
      if (inside && document.activeElement !== edge && document.activeElement !== panel) return
      event.preventDefault()
      ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
    }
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
    root.remove()
    if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    spec.onClose?.()
  })
  document.addEventListener('keydown', onKey, true)
  document.body.append(root)
  panel.focus({ preventScroll: true })
  return { element: root, body, footer, close }
}
