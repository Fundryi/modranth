import type { LoaderStats } from './api.ts'
import { installFetchFilter, type FetchFilter } from './fetch-filter.ts'

const OPENING = 'plugin:utils|get_opening_command'
const HANDLED = 'modranth:opened'

export function isOpeningHandled(win: Window): boolean {
  try {
    return win.sessionStorage.getItem(HANDLED) !== null
  } catch {
    return false
  }
}

export function noteOpening(win: Window): void {
  try {
    win.sessionStorage.setItem(HANDLED, '1')
  } catch {}
}

export function followOpening(win: Window, filter: FetchFilter): () => boolean {
  let isOpening = false
  if (isOpeningHandled(win)) filter.answerIpc(OPENING, () => ({ value: null }), 'loader')
  else {
    filter.followIpc(OPENING, () => {
      isOpening = true
      return (command) => {
        if (command !== null) return
        isOpening = false
        noteOpening(win)
      }
    }, 'loader')
  }
  return () => isOpening
}

export function answerOpening(win: Window, stats: LoaderStats, report: (line: string) => void): void {
  const filter = installFetchFilter(win, stats, report)
  filter?.answerIpc(OPENING, () => {
    filter.uninstall()
    return { value: null }
  }, 'loader')
}
