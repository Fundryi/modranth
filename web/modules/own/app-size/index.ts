import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { storeBehind, type Store } from './store.ts'

const FLAG = 'app_zoom'
const NORMAL = 100
const STEP = 10
const LEAST = 50
const MOST = 200
const NOTCH = 60
const SAVE_MS = 400

const report = { zoom: null as number | null, changed: 0, lastError: null as string | null }

const flag: StrategyHooks = {
  ready(api) {
    const store = storeBehind(api.rootProvide<{ featureFlags?: Record<string, unknown> }>('modrinth:pageContext')?.featureFlags?.serverRamAsBytesAlwaysOn)
    if (!store) throw new Error('settings of the app in the page not reachable')
    const real = store.getFeatureFlag
    const isMac = api.facts.os === 'macos'
    const root = document.documentElement.style
    store.getFeatureFlag = (name) => {
      if (name !== FLAG) return real(name)
      if (isMac) root.setProperty('--modranth-app-size', String(store.appZoom / NORMAL))
      return true
    }
    api.onDispose(() => {
      store.getFeatureFlag = real
      root.removeProperty('--modranth-app-size')
    })

    let stopSaving = () => {}
    const save = async (zoom: number) => {
      try {
        await api.saveAppSetting('app_zoom', zoom)
      } catch (e) {
        report.lastError = message(e)
        api.report(`size not saved (${report.lastError})`)
      }
    }
    const control = () => api.componentProvide<{ zoom?: { value?: { value?: number }; update?(zoom: number): void } }>('modrinth:appearanceSettings')?.zoom
    const wanted = () => control()?.value?.value ?? store.appZoom
    const change = (zoom: number) => {
      const next = Math.min(MOST, Math.max(LEAST, zoom))
      if (next === wanted()) return
      store.appZoom = next
      report.changed++
      stopSaving()
      const open = control()
      if (open?.update) open.update(next)
      else stopSaving = api.after(SAVE_MS, () => void save(next))
    }
    const step = (by: 1 | -1) => change((by > 0 ? Math.floor(wanted() / STEP) + 1 : Math.ceil(wanted() / STEP) - 1) * STEP)

    const isHeld = (event: MouseEvent | KeyboardEvent) => (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey
    let turned = 0
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || !isHeld(event) || !event.deltaY) return
      event.preventDefault()
      turned = Math.sign(turned) === Math.sign(event.deltaY) ? turned : 0
      turned += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : Math.sign(event.deltaY) * NOTCH
      if (Math.abs(turned) < NOTCH) return
      step(turned < 0 ? 1 : -1)
      turned = 0
    }
    const letGo = () => window.removeEventListener('wheel', onWheel)
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === (isMac ? 'Meta' : 'Control')) letGo()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === (isMac ? 'Meta' : 'Control')) window.addEventListener('wheel', onWheel, { passive: false })
      if (event.defaultPrevented || !isHeld(event)) return
      if (event.key === '+' || event.key === '=') step(1)
      else if (event.key === '-') step(-1)
      else if (event.key === '0') change(NORMAL)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', letGo)
    api.onDispose(() => {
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
