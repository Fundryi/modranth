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
  instance: Instance
  log: LogReader
  at: number
  lastLine: number
  whole: number | null
  isNearly: boolean
  isHidden: boolean
}

const STARTS = 'starts'
const HEADER = '.page-header-metadata'
const ITEM = '[data-page-header-metadata-item]'
const LAST_PLAYED = 'path[d="M12 6v6l4 2"]'
const TICK_MS = 500
const POPUP_MS = 15_000
const SILENT_MS = 90_000
const FIRST_START_MS = 10 * 60_000
const GIVE_UP_MS = 30 * 60_000
const TOO_LATE_MS = 60_000
const RING = 50.3

const report = { starts: 0, ready: 0, gaveUp: 0 }

function chime(): void {
  const audio = new AudioContext()
  const [first, second] = [659.25, 987.77]
  for (const [pitch, from] of [
    [first, 0],
    [second, 0.16],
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
    if (pitch === second) tone.onended = () => void audio.close()
  }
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
    let stopLog: (() => void) | null = null
    let stopTick: (() => void) | null = null
    let show: (() => void) | null = null

    const forget = (id: string) => {
      if (!starts.delete(id)) return
      if (!starts.size) {
        stopLog?.()
        stopTick?.()
        stopLog = stopTick = null
      }
      loading.refresh()
    }

    const play = () => {
      try {
        chime()
      } catch (e) {
        api.report(`sound not played (${message(e)})`)
      }
    }
    const finish = (start: Start, readyAt: number, isMenu: boolean) => {
      const { id, name } = start.instance
      const seconds = (readyAt - start.at) / 1000
      forget(id)
      report.ready++
      keepStart(api, id, seconds)
      if (api.option('sound')) play()
      if (document.hidden) return
      const time = duration(seconds)
      api.rootProvide<Popups>('modrinth:popupNotificationManager')?.addPopupNotification({ contentType: 'standard', type: 'success', title: strings.ready({ instance: name }), text: isMenu ? strings.menu({ time }) : strings.loaded({ time }), autoCloseMs: POPUP_MS })
    }

    const hear = ({ instance_id: id, message: line }: { instance_id: string; message?: string | null }) => {
      const start = starts.get(id)
      if (!start || !line) return
      const now = Date.now()
      const heard = start.log.hear(line, now)
      start.lastLine = now
      if (heard !== 'playing') start.isNearly = heard === 'nearly'
      else if (start.isNearly) finish(start, now, false)
      else forget(id)
    }

    const isOver = ({ at, lastLine, whole }: Start, now: number) => now - lastLine > SILENT_MS || now - at > (whole === null ? FIRST_START_MS : Math.max(whole * 2000, whole * 1000 + TOO_LATE_MS))

    const tick = () => {
      const now = Date.now()
      for (const [id, start] of [...starts]) {
        const readyAt = start.isNearly ? start.log.readyAt(now) : null
        if (readyAt !== null) finish(start, readyAt, true)
        else if (now - start.at > GIVE_UP_MS) {
          report.gaveUp++
          forget(id)
        } else if (!start.isHidden && isOver(start, now)) {
          start.isHidden = true
          loading.refresh()
        }
      }
      show?.()
      stopTick = starts.size ? api.after(TICK_MS, tick) : null
    }

    const begin = (id: string) => {
      const instance = api.contentQuery<Instance>(['instances', 'summary', id]) ?? api.contentQuery<Instance[]>(['instances', 'list'])?.find((one) => one.id === id)
      if (!instance || !canTell(instance.game_version)) return
      const now = Date.now()
      starts.set(id, { instance, log: readLog(), at: now, lastLine: now, whole: expected(api.stored<Record<string, number[]>>(STARTS)?.[id] ?? []), isNearly: false, isHidden: false })
      report.starts++
      stopLog ??= events.on('log', hear)
      stopTick ??= api.after(TICK_MS, tick)
      loading.refresh()
    }

    const here = () => {
      if (!starts.size) return null
      const start = starts.get(api.route().params.id ?? '')
      return start && !start.isHidden && api.route().path.startsWith('/instance/') ? start : null
    }
    const loading = api.island({
      id: 'game-ready',
      place() {
        const header = here() && document.querySelector(HEADER)
        if (!header) return null
        const lastPlayed = header.querySelector(LAST_PLAYED)?.closest(ITEM)
        return lastPlayed ? { parent: header, before: lastPlayed, marks: { 'data-modranth-game-ready': lastPlayed } } : { parent: header }
      },
      key: () => here()?.instance.id ?? '',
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
          const elapsed = (Date.now() - start.at) / 1000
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
