import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import type { FeatureHost } from '../shared/features/contract.ts'
import { normalHex } from './colour.ts'
import { buildCss } from './css.ts'
import { createLiveStyle, featureApi, LIVE_CLASS, startValue } from './host.ts'
import { PRESETS } from './presets.ts'

function chosenCss(root: string, value: FeatureHost['value']): string {
  return buildCss(root, PRESETS.find((theme) => theme.id === value('theme')) ?? null, normalHex(value('accent')))
}

const START_ROOT = `html:root:not(.${LIVE_CLASS})`
const LIVE_ROOT = `html:root.${LIVE_CLASS}`
let startCss = ''

const rootVariables: StrategyHooks = {
  documentStart(api) {
    startCss = chosenCss(START_ROOT, startValue(api))
    if (startCss) api.addStyle(startCss)
  },
  ready(api) {
    const app = featureApi(api)
    const show = createLiveStyle(app, startCss !== '')
    const update = () => show(chosenCss(LIVE_ROOT, app.value))
    app.onOption('theme', update)
    app.onOption('accent', update)
  },
  snapshot(api) {
    const { value } = featureApi(api)
    const style = getComputedStyle(document.documentElement)
    return {
      theme: value('theme'),
      accent: value('accent'),
      live: document.documentElement.classList.contains(LIVE_CLASS),
      surface: style.getPropertyValue('--surface-3').trim(),
      brand: style.getPropertyValue('--color-brand').trim(),
    }
  },
}

const code: ModuleCode = { 'root-variables': rootVariables }

export default code
