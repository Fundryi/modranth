import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { drawing, el } from '../../../loader/src/ui/dom.ts'
import { canTell, readLog, type LogReader } from './log.ts'
import { strings } from './strings.ts'
import { duration, expected, KEPT_STARTS, timeLeft } from './time.ts'

interface Instance {
  id: string
  name: string
  game_version: string
}

interface AppEvents {
  on(type: 'process', handler: (event: { instance_id: string; event: string }) => void): () => void
  on(type: 'log', handler: (event: { instance_id: string; message?: string | null }) => void): () => void
}

interface Popups {
  addPopupNotification(popup: { contentType: 'standard'; type: 'success'; title: string; text: string; autoCloseMs: number }): unknown
}

interface Start {
  id: string
  name: string
  log: LogReader
  at: number
  whole: number | null
  isToMenu: boolean
}

const RUN = 'plugin:instance|instance_run'
const GAME_STARTS = [RUN, 'plugin:worlds|start_join_singleplayer_world', 'plugin:worlds|start_join_server']
const STARTS = 'starts'
const HEADER = '.page-header-metadata'
const ITEM = '[data-page-header-metadata-item]'
const LAST_PLAYED = 'path[d="M12 6v6l4 2"]'
const TICK_MS = 500
const POPUP_MS = 15_000
const CHIME_MS = 2000
const RING = 50.3

const report = { starts: 0, ready: 0, gaveUp: 0 }

function chime(): void {
  const audio = new AudioContext()
  for (const [pitch, from] of [
    [659.25, 0],
    [987.77, 0.16],
  ] as const) {
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    const at = audio.currentTime + from
    tone.frequency.value = pitch
    volume.gain.setValueAtTime(0, at)
    volume.gain.linearRampToValueAtTime(0.18, at + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.7)
    tone.connect(volume).connect(audio.destination)
    tone.start(at)
    tone.stop(at + 0.75)
  }
  setTimeout(() => void audio.close(), CHIME_MS)
}

function keepStart(api: ReadyApi, id: string, seconds: number): void {
  const all = api.stored<Record<string, number[]>>(STARTS) ?? {}
  const instances = api.contentQuery<Instance[]>(['instances', 'list'])
  const known = Object.entries(all).filter(([one]) => one !== id && (!instances || instances.some((instance) => instance.id === one)))
  api.store(STARTS, { ...Object.fromEntries(known), [id]: [...(all[id] ?? []), Math.round(seconds)].slice(-KEPT_STARTS) })
}

const content: StrategyHooks = {
  ready(api) {
    const events = api.rootProvide<AppEvents>('modrinth:appEvents')
    if (typeof events?.on !== 'function') throw new Error('events of the app not reachable')
    const starts = new Map<string, Start>()
    const toMenu = new Set<string>()
    let stopLog: (() => void) | null = null
    let stopTick: (() => void) | null = null
    let show: (() => void) | null = null

    const redraw = (id: string) => {
      if (api.route().params.id === id) loading.refresh()
    }
    const forget = (id: string) => {
      if (!starts.delete(id)) return
      if (!starts.size) {
        stopLog?.()
        stopTick?.()
        stopLog = stopTick = null
      }
      redraw(id)
    }

    const play = () => {
      try {
        chime()
      } catch (e) {
        api.report(`sound not played (${message(e)})`)
      }
    }
    const tell = (name: string, seconds: number) => {
      if (api.option('sound')) play()
      if (document.hidden) return
      api.rootProvide<Popups>('modrinth:popupNotificationManager')?.addPopupNotification({ contentType: 'standard', type: 'success', title: strings.ready({ instance: name }), text: strings.menu({ time: duration(seconds) }), autoCloseMs: POPUP_MS })
    }

    const hear = ({ instance_id: id, message: line }: { instance_id: string; message?: string | null }) => {
      if (line) starts.get(id)?.log.hear(line, performance.now())
    }

    const tick = () => {
      const now = performance.now()
      for (const { id, name, log, at, isToMenu } of starts.values()) {
        const state = log.state(now)
        if (state === 'loading') continue
        forget(id)
        if (state === 'over') {
          report.gaveUp++
          continue
        }
        report.ready++
        const seconds = (state.readyAt - at) / 1000
        keepStart(api, id, seconds)
        if (isToMenu) tell(name, seconds)
      }
      show?.()
      stopTick = starts.size ? api.after(TICK_MS, tick) : null
    }

    const begin = (id: string) => {
      const instance = api.contentQuery<Instance>(['instances', 'summary', id]) ?? api.contentQuery<Instance[]>(['instances', 'list'])?.find((one) => one.id === id)
      if (!instance || !canTell(instance.game_version)) return
      const at = performance.now()
      starts.set(id, { id, name: instance.name, log: readLog(at), at, whole: expected(api.stored<Record<string, number[]>>(STARTS)?.[id] ?? []), isToMenu: toMenu.has(id) })
      report.starts++
      stopLog ??= events.on('log', hear)
      stopTick ??= api.after(TICK_MS, tick)
      redraw(id)
    }

    const here = () => {
      if (!starts.size) return undefined
      const { path, params } = api.route()
      return path.startsWith('/instance/') ? starts.get(params.id ?? '') : undefined
    }
    const loading = api.island({
      id: 'game-ready',
      place() {
        const header = here() && [...document.querySelectorAll(HEADER)].find((one) => one.getClientRects().length)
        if (!header) return null
        const lastPlayed = header.querySelector(LAST_PLAYED)?.closest(ITEM)
        return lastPlayed ? { parent: header, before: lastPlayed, marks: { 'data-modranth-game-ready': lastPlayed } } : { parent: header }
      },
      key: () => here()?.id ?? '',
      render(element, onUnmount) {
        const start = here()
        if (!start) return
        const ring = drawing(document, { class: 'modranth-game-ready-ring', width: '20', height: '20', viewBox: '0 0 20 20', fill: 'none', 'stroke-width': '3' }, [
          ['circle', { cx: '10', cy: '10', r: '8', stroke: 'var(--surface-5)' }],
          ['circle', { cx: '10', cy: '10', r: '8', stroke: 'var(--color-brand)', 'stroke-linecap': 'round', transform: 'rotate(-90 10 10)' }],
        ])
        const words = el(document, 'span')
        element.className = 'modranth-game-ready'
        element.setAttribute('data-page-header-metadata-item', '')
        element.append(el(document, 'span', { class: 'page-header-metadata-item-divider modranth-game-ready-divider' }), ring, words)
        const update = () => {
          const elapsed = (performance.now() - start.at) / 1000
          const left = timeLeft(elapsed, start.whole)
          const text = left ?? strings.loading
          if (words.textContent !== text) words.textContent = text
          const share = left && start.whole ? Math.min(0.95, Math.max(0.04, elapsed / start.whole)) : 0.25
          ring.classList.toggle('turning', !left)
          ring.lastElementChild?.setAttribute('stroke-dasharray', `${(share * RING).toFixed(1)} ${RING}`)
        }
        update()
        show = update
        onUnmount(() => {
          show = null
        })
      },
    })

    for (const command of GAME_STARTS) {
      api.afterCommand(command, (args) => {
        const { instanceId, serverAddress } = args as { instanceId: string; serverAddress?: string | null }
        if (command === RUN && !serverAddress) toMenu.add(instanceId)
        else toMenu.delete(instanceId)
      })
    }
    const stopProcess = events.on('process', ({ instance_id: id, event }) => {
      if (event === 'launched') begin(id)
      else if (event === 'finished') forget(id)
    })
    api.onDispose(() => {
      stopProcess()
      stopLog?.()
      starts.clear()
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
