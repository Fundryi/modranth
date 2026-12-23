import { compareVersions } from './facts.ts'
import type { Store } from './settings.ts'

export interface AutoUpdate {
  on: boolean
  set(on: boolean): Promise<boolean>
}

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

const ANSWER = 'modranth:auto-update'
const ANSWER_LIMIT_MS = 3000
const CHANGED_KEY = 'modranth:auto-update'
const LAST_VERSION_KEY = 'modranth:lastVersion'

type Word = 'on' | 'off'

const isWord = (value: unknown): value is Word => value === 'on' || value === 'off'

function changedSinceStart(win: Window): Word | null {
  try {
    const value = win.sessionStorage.getItem(CHANGED_KEY)
    return isWord(value) ? value : null
  } catch {
    return null
  }
}

function send(win: NativeWindow, word: Word) {
  const webview = win.chrome?.webview
  if (webview) webview.postMessage([`modranth:auto-update:${word}`])
  else win.dispatchEvent(new CustomEvent(`modranth:auto-update:${word}`))
}

export function autoUpdate(win: Window, facts: unknown): AutoUpdate | null {
  const atStart = facts && typeof facts === 'object' ? (facts as Record<string, unknown>).autoUpdate : null
  if (!isWord(atStart)) return null
  const state: AutoUpdate = {
    on: (changedSinceStart(win) ?? atStart) === 'on',
    set: (on) => new Promise((resolve) => {
      const finish = () => {
        win.clearTimeout(timer)
        win.removeEventListener(ANSWER, answered)
        resolve(state.on)
      }
      const answered = (event: Event) => {
        const word: unknown = (event as CustomEvent).detail
        if (!isWord(word)) return
        state.on = word === 'on'
        try {
          win.sessionStorage.setItem(CHANGED_KEY, word)
        } catch {}
        finish()
      }
      const timer = win.setTimeout(finish, ANSWER_LIMIT_MS)
      win.addEventListener(ANSWER, answered)
      send(win, on ? 'on' : 'off')
    }),
  }
  return state
}

export function updatedTo(store: Store, version: string): string | null {
  const last = store.get(LAST_VERSION_KEY)
  if (last !== version) store.set(LAST_VERSION_KEY, version)
  return last !== null && compareVersions(last, version) < 0 ? `Updated to ${version}` : null
}
