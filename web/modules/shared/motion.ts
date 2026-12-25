import type { ReadyApi } from '../../loader/src/api.ts'

const LEAVE_MS = 180

export const lessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function fadeAway(api: ReadyApi, dialog: HTMLElement, parts: HTMLElement[], done: () => void): () => void {
  if (lessMotion()) {
    done()
    return () => {}
  }
  const active = document.activeElement
  if (active instanceof HTMLElement && dialog.contains(active)) active.blur()
  dialog.inert = true
  dialog.removeAttribute('data-modal-root')
  for (const part of parts) {
    part.removeAttribute('aria-modal')
    part.animate({ opacity: [getComputedStyle(part).opacity, '0'] }, { duration: LEAVE_MS, easing: 'ease', fill: 'forwards' })
  }
  return api.after(LEAVE_MS, done)
}
