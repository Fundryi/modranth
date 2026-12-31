import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { strings } from './strings.ts'

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

interface Shared {
  command_history?: boolean
}

const ANSWER = 'modranth:calm-history'
const ANSWER_LIMIT_MS = 3000
const SHARED = 'plugin:instance|instance_get_global_synced_options'
const SHARE = 'plugin:instance|instance_set_global_synced_option'
const ROUND = 'plugin:instance|instance_list_synced_packs'
const BUSY = { rounds: 15, withinMs: 25_000, pauseMs: 2500 }
const QUIET_AFTER_MS = 5000
const FIRST_ROUNDS_MS = 10_000

const report = { answer: null as string | null, isShared: null as boolean | null, isBusy: false }

const content: StrategyHooks = {
  ready(api) {
    Object.assign(report, { answer: null, isShared: null, isBusy: false })
    if (api.facts.os !== 'windows') return api.unavailable(strings.onlyWindows)
    const webview = (window as NativeWindow).chrome?.webview
    if (!webview) return api.report('the page cannot reach the program of the app')
    const send = (word: 'on' | 'off') => webview.postMessage([`${ANSWER}:${word}`])

    const tell = () => {
      if (report.isBusy) api.unavailable(strings.goesOn)
      else if (report.isShared === false) api.unavailable(strings.notShared)
      else api.unavailable(report.answer === 'links' ? strings.notNeeded : null)
    }

    const heard = (event: Event) => {
      stopWaiting()
      report.answer = (event as CustomEvent<string>).detail
      if (report.answer === 'missing') api.report('this version of the app works with its files in another way, so nothing is changed')
      tell()
    }

    let isLive = true
    let countsFrom = 0
    window.addEventListener(ANSWER, heard)
    let stopWaiting = () => {}
    const learn = (answer: unknown) => {
      const isShared = (answer as Shared | null)?.command_history
      if (!isLive || isShared === report.isShared) return
      if (typeof isShared !== 'boolean') return api.report('the app does not say if it shares the command history, so nothing is changed')
      report.isShared = isShared
      stopWaiting()
      if (isShared) stopWaiting = api.after(ANSWER_LIMIT_MS, () => api.report('the app gave no answer, so nothing is changed'))
      countsFrom = performance.now() + FIRST_ROUNDS_MS
      send(isShared ? 'on' : 'off')
      tell()
    }
    api.appCommand<Shared>(SHARED, {}).then(learn, () => learn(null))
    api.afterCommand(SHARE, () => learn)

    let rounds: number[] = []
    let forgetLater = () => {}
    api.afterCommand(ROUND, () => {
      const now = performance.now()
      if (now < countsFrom) return
      if (now - (rounds.at(-1) ?? now) > BUSY.pauseMs) rounds = []
      rounds = [...rounds.filter((at) => now - at < BUSY.withinMs), now]
      if (rounds.length >= BUSY.rounds && !report.isBusy) {
        report.isBusy = true
        tell()
      }
      forgetLater()
      forgetLater = api.after(QUIET_AFTER_MS, () => {
        rounds = []
        report.isBusy = false
        tell()
      })
    })

    api.onDispose(() => {
      isLive = false
      window.removeEventListener(ANSWER, heard)
      send('off')
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
