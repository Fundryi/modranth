import type { LoaderStats } from './api.ts'
import { installFetchFilter, type FetchFilter } from './fetch-filter.ts'

const INITIALIZE = 'initialize_state'
const OPENING = 'plugin:utils|get_opening_command'
const HANDLED = 'modranth:opened'
const WITH_SOMETHING = 'something'
const ASKED_BY_THEN = '.app-grid-navbar'

export interface Opening {
  follow(filter: FetchFilter): void
  answerAlone(): void
  stopAnswering(): void
  given(): 'unknown' | 'nothing' | 'something'
  isUntouched(): boolean
  onceAsked(fn: () => void): void
  beforeReload(): void
}

function isOpeningHandled(win: Window): boolean {
  try {
    return win.sessionStorage.getItem(HANDLED) !== null
  } catch {
    return false
  }
}

export function noteOpening(win: Window, command: unknown = null): void {
  try {
    if (command !== null) win.sessionStorage.setItem(HANDLED, WITH_SOMETHING)
    else if (!isOpeningHandled(win)) win.sessionStorage.setItem(HANDLED, '1')
  } catch {}
}

export function isOpenedWithSomething(win: Window): boolean {
  try {
    return win.sessionStorage.getItem(HANDLED) === WITH_SOMETHING
  } catch {
    return false
  }
}

export function watchOpening(win: Window, stats: LoaderStats, report: (line: string) => void): Opening {
  const isHandled = isOpeningHandled(win)
  let given: ReturnType<Opening['given']> = isHandled ? 'nothing' : 'unknown'
  let isFollowed = false
  let isUntouched = true
  let isAsked = false
  let waiting: Array<() => void> = []
  let stopAnswering = () => {}
  const asked = () => {
    isAsked = true
    for (const fn of waiting.splice(0)) fn()
  }

  return {
    follow(filter) {
      isFollowed ||= stats.mountedAt === null
      if (isHandled) {
        filter.answerIpc(OPENING, () => {
          asked()
          return { value: null }
        }, 'loader')
        return
      }
      filter.followIpc(INITIALIZE, () => () => {
        isUntouched = false
      }, 'loader')
      filter.followIpc(OPENING, () => (command) => {
        given = command === null ? 'nothing' : 'something'
        noteOpening(win, command)
        asked()
      }, 'loader')
    },
    answerAlone() {
      const filter = isHandled ? installFetchFilter(win, stats, report) : null
      if (!filter) return
      stopAnswering = filter.uninstall
      filter.answerIpc(OPENING, () => {
        filter.uninstall()
        asked()
        return { value: null }
      }, 'loader')
    },
    stopAnswering: () => stopAnswering(),
    given: () => given,
    isUntouched: () => isUntouched,
    onceAsked(fn) {
      if (isAsked || !isFollowed) fn()
      else waiting.push(fn)
    },
    beforeReload() {
      const isSeen = isFollowed && !stats.fallbackWarningSeen
      if (!isSeen && win.document.querySelector(ASKED_BY_THEN)) noteOpening(win)
    },
  }
}
