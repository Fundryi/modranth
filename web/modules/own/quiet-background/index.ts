import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { strings } from './strings.ts'

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

const ANSWER = 'modranth:calm-history'
const ANSWER_LIMIT_MS = 3000
const ROUND = 'plugin:instance|instance_list_synced_packs'
const ROUND_MS = { least: 900, most: 1800 }
const ROUNDS_IN_A_ROW = 20
const QUIET_AFTER_MS = 5000

const report = { answer: null as string | null, inARow: 0 }

const content: StrategyHooks = {
  ready(api) {
    if (api.facts.os !== 'windows') return api.unavailable(strings.onlyWindows)
    const webview = (window as NativeWindow).chrome?.webview
    if (!webview) return api.report('the page cannot reach the program of the app')
    const send = (word: 'on' | 'off') => webview.postMessage([`${ANSWER}:${word}`])
    const stop = () => send('off')

    const heard = (event: Event) => {
      const { detail } = event as CustomEvent<string>
      if (detail === 'off') return
      stopWaiting()
      report.answer = detail
      if (detail === 'links') api.unavailable(strings.notNeeded)
      else if (detail !== 'on') api.report('this version of the app watches its files in another way, so nothing is changed')
    }
    const stopWaiting = api.after(ANSWER_LIMIT_MS, () => api.report('the app gave no answer, so nothing is changed'))

    let last = 0
    let goesOn = false
    let forgetLater = () => {}
    api.afterCommand(ROUND, () => {
      if (report.answer !== 'on') return
      const now = performance.now()
      const isRound = now - last >= ROUND_MS.least && now - last <= ROUND_MS.most
      last = now
      report.inARow = isRound ? report.inARow + 1 : 0
      if (report.inARow === ROUNDS_IN_A_ROW) {
        goesOn = true
        api.unavailable(strings.goesOn)
      }
      forgetLater()
      forgetLater = api.after(QUIET_AFTER_MS, () => {
        if (goesOn) api.unavailable(null)
        goesOn = false
        report.inARow = 0
      })
    })

    window.addEventListener(ANSWER, heard)
    window.addEventListener('pagehide', stop)
    api.onDispose(() => {
      window.removeEventListener(ANSWER, heard)
      window.removeEventListener('pagehide', stop)
      stop()
    })
    send('on')
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
