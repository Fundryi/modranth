import type { LoaderStats } from './api.ts'
import { installFetchFilter, type FetchFilter } from './fetch-filter.ts'

const INITIALIZE = 'initialize_state'
const OPENING = 'plugin:utils|get_opening_command'
const HANDLED = 'modranth:opened'
const ASKED_BY_THEN = '.app-grid-navbar'

export interface Opening {
  follow(filter: FetchFilter): void
  answerAlone(): void
  stopAnswering(): void
  given(): 'unknown' | 'nothing' | 'something'
  isUntouched(): boolean
  beforeReload(): void
}

function isOpeningHandled(win: Window): boolean {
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

export function watchOpening(win: Window, stats: LoaderStats, report: (line: string) => void): Opening {
  const isHandled = isOpeningHandled(win)
  let given: ReturnType<Opening['given']> = isHandled ? 'nothing' : 'unknown'
  let isFollowed = false
  let isUntouched = true
  let stopAnswering = () => {}

  return {
    follow(filter) {
      isFollowed ||= stats.mountedAt === null
      if (isHandled) {
        filter.answerIpc(OPENING, () => ({ value: null }), 'loader')
        return
      }
      filter.followIpc(INITIALIZE, () => () => {
        isUntouched = false
      }, 'loader')
      filter.followIpc(OPENING, () => (command) => {
        given = command === null ? 'nothing' : 'something'
        noteOpening(win)
      }, 'loader')
    },
    answerAlone() {
      const filter = isHandled ? installFetchFilter(win, stats, report) : null
      if (!filter) return
      stopAnswering = filter.uninstall
      filter.answerIpc(OPENING, () => {
        filter.uninstall()
        return { value: null }
      }, 'loader')
    },
    stopAnswering: () => stopAnswering(),
    given: () => given,
    isUntouched: () => isUntouched,
    beforeReload() {
      const isSeen = isFollowed && !stats.fallbackWarningSeen
      if (!isSeen && win.document.querySelector(ASKED_BY_THEN)) noteOpening(win)
    },
  }
}
