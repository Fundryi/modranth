import type { ModuleCode, ReadyApi, StartApi, StrategyHooks } from '../../../loader/src/api.ts'
import { normalHex } from './colour.ts'
import { buildCss } from './css.ts'
import { PRESETS } from './presets.ts'

const LIVE_CLASS = 'modranth-themes-live'
const START_ROOT = `html:root:not(.${LIVE_CLASS})`
const LIVE_ROOT = `html:root.${LIVE_CLASS}`
let startCss = ''

function chosenCss(root: string, api: StartApi): string {
  return buildCss(root, PRESETS.find((theme) => theme.id === api.value('theme')) ?? null, normalHex(api.value('accent')))
}

function createLiveStyle(api: ReadyApi): (css: string) => void {
  let element: HTMLStyleElement | null = null
  api.onDispose(() => element?.remove())
  return (css) => {
    element?.remove()
    element = null
    if (css) {
      element = document.createElement('style')
      element.setAttribute('data-modranth-themes', '')
      element.textContent = css
      document.head.append(element)
    }
    api.setRootClass(LIVE_CLASS, false)
    api.setRootClass(LIVE_CLASS, startCss !== '' || css !== '')
  }
}

const rootVariables: StrategyHooks = {
  documentStart(api) {
    startCss = chosenCss(START_ROOT, api)
    if (startCss) api.addStyle(startCss)
  },
  ready(api) {
    const show = createLiveStyle(api)
    const update = () => show(chosenCss(LIVE_ROOT, api))
    api.onOption('theme', update)
    api.onOption('accent', update)
    if (chosenCss(START_ROOT, api) !== startCss) update()
  },
  snapshot(api) {
    const style = getComputedStyle(document.documentElement)
    return {
      theme: api.value('theme'),
      accent: api.value('accent'),
      live: document.documentElement.classList.contains(LIVE_CLASS),
      surface: style.getPropertyValue('--surface-3').trim(),
      brand: style.getPropertyValue('--color-brand').trim(),
    }
  },
}

const code: ModuleCode = { 'root-variables': rootVariables }

export default code
