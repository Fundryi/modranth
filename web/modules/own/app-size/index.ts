import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { storeBehind, type Store } from './store.ts'

const FLAG = 'app_zoom'
const NORMAL = 100
const STEP = 10
const LEAST = 50
const MOST = 200
const NOTCH = 60
const SAVE_MS = 1100

const bigger = (now: number) => (Math.floor(now / STEP) + 1) * STEP
const smaller = (now: number) => (Math.ceil(now / STEP) - 1) * STEP

const report = { zoom: null as number | null, changed: 0, lastError: null as string | null }

const flag: StrategyHooks = {
  ready(api) {
    const store = storeBehind(api.rootProvide<{ featureFlags?: Record<string, unknown> }>('modrinth:pageContext')?.featureFlags?.serverRamAsBytesAlwaysOn)
    if (!store) throw new Error('settings of the app in the page not reachable')
    const real = store.getFeatureFlag
    const isMac = api.facts.os === 'macos'
    const root = document.documentElement.style
    let unsaved: number | null = null
    store.getFeatureFlag = (name) => {
      if (name !== FLAG) return real(name)
      if (unsaved !== null) store.appZoom = unsaved
      if (isMac) root.setProperty('--modranth-app-size', String(store.appZoom / NORMAL))
      return true
    }

    const save = async () => {
      if (unsaved === null) return
      const zoom = unsaved
      unsaved = null
      try {
        await api.saveAppSetting('app_zoom', zoom)
      } catch (e) {
        report.lastError = message(e)
        api.report(`size not saved (${report.lastError})`)
      }
    }
    let stopWaiting = () => {}
    const change = (to: (now: number) => number) => {
      const open = api.componentProvide<{ zoom?: { value?: { value?: number }; update?(zoom: number): void } }>('modrinth:appearanceSettings')?.zoom
      unsaved = Math.min(MOST, Math.max(LEAST, to(open?.value?.value ?? store.appZoom)))
      store.appZoom = unsaved
      open?.update?.(unsaved)
      report.changed++
      stopWaiting()
      stopWaiting = api.after(SAVE_MS, () => void save())
    }

    const isHeld = (event: MouseEvent | KeyboardEvent) => (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey
    let turned = 0
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || !isHeld(event) || !event.deltaY) return
      event.preventDefault()
      turned = Math.sign(turned) === Math.sign(event.deltaY) ? turned : 0
      turned += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : Math.sign(event.deltaY) * NOTCH
      if (Math.abs(turned) < NOTCH) return
      change(turned < 0 ? bigger : smaller)
      turned = 0
    }
    const letGo = () => {
      window.removeEventListener('wheel', onWheel)
      turned = 0
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === (isMac ? 'Meta' : 'Control')) letGo()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === (isMac ? 'Meta' : 'Control')) window.addEventListener('wheel', onWheel, { passive: false })
      if (event.defaultPrevented || !isHeld(event)) return
      if (event.key === '+' || (event.key === '=' && !event.shiftKey)) change(bigger)
      else if (event.key === '-') change(smaller)
      else if (event.key === '0' || (event.code === 'Digit0' && !event.shiftKey)) change(() => NORMAL)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', letGo)
    api.onDispose(() => {
      void save()
      store.getFeatureFlag = real
      root.removeProperty('--modranth-app-size')
      letGo()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', letGo)
    })
  },
  snapshot(api) {
    const store = storeBehind(api.rootProvide<{ featureFlags?: Record<string, unknown> }>('modrinth:pageContext')?.featureFlags?.serverRamAsBytesAlwaysOn)
    return { ...report, zoom: store?.appZoom ?? null }
  },
}

export default { flag } satisfies ModuleCode
