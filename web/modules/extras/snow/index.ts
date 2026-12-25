import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { startSnowfall, type Paint, type Snowfall } from './snowfall.ts'

const CLASS = 'modranth-snow-canvas'
const LOOK = 'position:fixed;inset:0;z-index:12;width:100%;height:100%;pointer-events:none'
const FADE: KeyframeAnimationOptions = { duration: 600, easing: 'ease' }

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

function fadeAway(): void {
  const shown = document.querySelector<HTMLCanvasElement>(`.${CLASS}`)
  if (!shown) return
  const copy = document.createElement('canvas')
  copy.width = shown.width
  copy.height = shown.height
  copy.style.cssText = LOOK
  copy.setAttribute('aria-hidden', 'true')
  copy.getContext('2d')?.drawImage(shown, 0, 0)
  shown.after(copy)
  copy.animate({ opacity: [getComputedStyle(shown).opacity, '0'] }, FADE).onfinish = () => copy.remove()
}

const canvas: StrategyHooks = {
  ready(api) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let paint = readPaint()

    const island = api.island({
      id: 'snow',
      tag: 'canvas',
      place: () => {
        if (!paint) return { missing: 'theme colors not found' }
        if (reducedMotion.matches) return null
        const parent = document.querySelector('.app-contents')
        return parent ? { parent } : { missing: 'page area not found' }
      },
      render(element, onUnmount) {
        if (!paint) return
        element.className = CLASS
        element.style.cssText = LOOK
        element.animate({ opacity: ['0', '1'] }, FADE)
        element.setAttribute('aria-hidden', 'true')
        const current = startSnowfall(element as HTMLCanvasElement, paint, readPaint, () => {
          paint = null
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
    api.onDispose(() => {
      reducedMotion.removeEventListener('change', island.refresh)
      fadeAway()
    })
  },
  snapshot() {
    return { canvases: document.querySelectorAll(`.${CLASS}`).length, running: snowfall?.running() ?? false, flakes: snowfall?.flakes() ?? 0 }
  },
}

const code: ModuleCode = { canvas }

export default code
