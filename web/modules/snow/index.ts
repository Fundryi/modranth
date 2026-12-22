import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { featureApi } from './host.ts'
import { startSnowfall, type Paint, type Snowfall } from './snowfall.ts'

const CLASS = 'modranth-snow-canvas'

let probe: CanvasRenderingContext2D | null = null
let snowfall: Snowfall | null = null

function rgb(value: string): number[] | null {
  probe ??= document.createElement('canvas').getContext('2d')
  if (!probe || !CSS.supports('color', value)) return null
  probe.fillStyle = value
  const hex = /^#(..)(..)(..)$/.exec(String(probe.fillStyle))
  return hex && hex.slice(1).map((part) => parseInt(part, 16))
}

function readPaint(): Paint | null {
  const style = getComputedStyle(document.documentElement)
  const text = style.getPropertyValue('--color-contrast').trim()
  const blue = style.getPropertyValue('--color-blue').trim()
  const channels = rgb(text)
  if (!channels || !rgb(blue)) return null
  const lightText = channels.reduce((sum, channel) => sum + channel, 0) / 3 > 127
  return lightText ? { colour: text, alpha: 0.45 } : { colour: blue, alpha: 0.4 }
}

const canvas: StrategyHooks = {
  ready(api) {
    const app = featureApi(api)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let paint = readPaint()
    const reportMissing = () => app.report('theme colours not found')
    if (!paint) return reportMissing()

    const island = app.island({
      id: 'snow',
      tag: 'canvas',
      place: () => (paint && !reducedMotion.matches ? { parent: document.body } : null),
      render(element, onUnmount) {
        if (!paint) return
        element.className = CLASS
        element.setAttribute('aria-hidden', 'true')
        const current = startSnowfall(element as HTMLCanvasElement, paint, readPaint, () => {
          paint = null
          reportMissing()
          island.refresh()
        })
        snowfall = current
        onUnmount(() => {
          current.stop()
          snowfall = null
        })
      },
    })
    reducedMotion.addEventListener('change', island.refresh)
    app.onDispose(() => reducedMotion.removeEventListener('change', island.refresh))
  },
  snapshot() {
    return { canvases: document.querySelectorAll(`.${CLASS}`).length, running: snowfall?.running() ?? false, flakes: snowfall?.flakes() ?? 0 }
  },
}

const code: ModuleCode = { canvas }

export default code
