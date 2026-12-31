import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { storeBehind } from './store.ts'

const FLAG = 'app_zoom'
const NORMAL = 100
const STEP = 10
const LEAST = 50
const MOST = 200
const NOTCH = 60
const APP_SAVES_AFTER_MS = 1000
const SAVE_MS = APP_SAVES_AFTER_MS + 100

const bigger = (now: number) => (Math.floor(now / STEP) + 1) * STEP
const smaller = (now: number) => (Math.ceil(now / STEP) - 1) * STEP

let lastError: string | null = null

const appStore = (api: ReadyApi) => storeBehind(api.rootProvide<{ featureFlags?: Record<string, unknown> }>('modrinth:pageContext')?.featureFlags?.serverRamAsBytesAlwaysOn)

const flag: StrategyHooks = {
  ready(api) {
    const store = appStore(api)
    if (!store) throw new Error('settings of the app in the page not reachable')
    const real = store.getFeatureFlag
    const isMac = api.facts.os === 'macos'
    const holdKey = isMac ? 'Meta' : 'Control'
    const root = document.documentElement.style
    let unsaved: number | null = null
    let setting: { value?: number } | undefined
    const hold = () => {
      if (setting && setting.value !== unsaved) unsaved = null
      if (unsaved !== null) store.appZoom = unsaved
    }
    store.getFeatureFlag = (name) => {
      if (name !== FLAG) return real(name)
      hold()
      if (isMac) root.setProperty('--modranth-app-size', String(store.appZoom / NORMAL))
      return true
    }

    const save = () => {
      hold()
      if (unsaved === null) return
      api.saveAppSetting('app_zoom', unsaved).catch((e: unknown) => {
        lastError = message(e)
        api.report(`size not saved (${lastError})`)
      })
      unsaved = null
    }
    let timer = 0
    const change = (to: (now: number) => number) => {
      const open = api.componentProvide<{ zoom?: { value?: typeof setting; update?(zoom: number): void } }>('modrinth:appearanceSettings')?.zoom
      unsaved = Math.min(MOST, Math.max(LEAST, to(open?.value?.value ?? store.appZoom)))
      store.appZoom = unsaved
      open?.update?.(unsaved)
      setting = open?.value
      window.clearTimeout(timer)
      timer = window.setTimeout(save, SAVE_MS)
    }

    const isHeld = (event: MouseEvent | KeyboardEvent) => (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey
    let turned = 0
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || !isHeld(event) || !event.deltaY) return
      event.preventDefault()
      if (turned * event.deltaY < 0) turned = 0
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
      if (event.key === holdKey) letGo()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === holdKey) window.addEventListener('wheel', onWheel, { passive: false })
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
      store.getFeatureFlag = real
      root.removeProperty('--modranth-app-size')
      letGo()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', letGo)
    })
  },
  snapshot(api) {
    return { lastError, zoom: appStore(api)?.appZoom ?? null }
  },
}

export default { flag } satisfies ModuleCode
