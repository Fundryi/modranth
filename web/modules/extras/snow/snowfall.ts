export interface Paint {
  colour: string
  alpha: number
}

export interface Snowfall {
  running(): boolean
  flakes(): number
  stop(): void
}

interface Flake {
  x: number
  y: number
  depth: number
  phase: number
  sway: number
}

const FRAME_MS = 1000 / 30
const FRAME_TOLERANCE_MS = 0.5
const TIMER_MS = 28
const PAINT_CHECK_MS = 1000
const AREA_PER_FLAKE = 14000
const MAX_FLAKES = 140
const EDGE = 5
const FULL_TURN = Math.PI * 2

const pixelRatio = () => Math.min(2, window.devicePixelRatio || 1)

export function startSnowfall(canvas: HTMLCanvasElement, firstPaint: Paint, readPaint: () => Paint | null, onPaintLost: () => void): Snowfall {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas not available')
  const flakes: Flake[] = []
  let paint = firstPaint
  let width = 0
  let height = 0
  let ratio = 0
  let focused = document.hasFocus()
  let frame = 0
  let timer = 0
  let lastFrame: number | null = null
  let lastPaintCheck = 0
  let clock = 0

  const addFlake = () => {
    flakes.push({ x: Math.random() * width, y: Math.random() * height, depth: Math.random() ** 1.4, phase: Math.random() * FULL_TURN, sway: 0.6 + Math.random() * 1.2 })
  }

  const draw = () => {
    context.clearRect(0, 0, width, height)
    context.fillStyle = paint.colour
    context.globalAlpha = paint.alpha
    context.beginPath()
    for (const { x, y, depth } of flakes) {
      const radius = 0.8 + depth * 1.7
      context.moveTo(x + radius, y)
      context.arc(x, y, radius, 0, FULL_TURN)
    }
    context.fill()
  }

  const fit = () => {
    const { innerWidth, innerHeight } = window
    if (!innerWidth || !innerHeight) return
    for (const flake of flakes) {
      flake.x *= innerWidth / width
      flake.y *= innerHeight / height
    }
    width = innerWidth
    height = innerHeight
    ratio = pixelRatio()
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    const count = Math.min(MAX_FLAKES, Math.round((width * height) / AREA_PER_FLAKE))
    while (flakes.length < count) addFlake()
    flakes.length = count
    draw()
  }

  const move = (seconds: number) => {
    clock += seconds
    const wind = Math.sin(clock * 0.11) * 9
    for (const flake of flakes) {
      flake.y += (20 + flake.depth * 45) * seconds
      flake.x += (wind * (0.4 + flake.depth) + Math.sin(clock * flake.sway + flake.phase) * 12 * (0.5 + flake.depth)) * seconds
      if (flake.x < -EDGE) flake.x = width + EDGE
      else if (flake.x > width + EDGE) flake.x = -EDGE
      if (flake.y > height + EDGE) {
        flake.y = -EDGE
        flake.x = Math.random() * width
      }
    }
  }

  const pause = () => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = 0
    timer = 0
    lastFrame = null
  }

  const requestFrame = () => {
    timer = 0
    frame = requestAnimationFrame(onFrame)
  }

  const onFrame = (now: number) => {
    frame = 0
    if (lastFrame !== null && now - lastFrame < FRAME_MS - FRAME_TOLERANCE_MS) return requestFrame()
    if (now - lastPaintCheck >= PAINT_CHECK_MS) {
      lastPaintCheck = now
      const next = readPaint()
      if (!next) return onPaintLost()
      paint = next
      if (ratio !== pixelRatio()) fit()
    }
    move(lastFrame === null ? 0 : Math.min(now - lastFrame, 100) / 1000)
    lastFrame = now
    draw()
    timer = window.setTimeout(requestFrame, TIMER_MS)
  }

  const update = () => {
    if (!focused || document.visibilityState !== 'visible') pause()
    else if (!frame && !timer) requestFrame()
  }
  const onFocus = () => {
    focused = true
    update()
  }
  const onBlur = () => {
    focused = false
    update()
  }

  fit()
  window.addEventListener('resize', fit)
  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', update)
  update()

  return {
    running: () => frame !== 0 || timer !== 0,
    flakes: () => flakes.length,
    stop() {
      pause()
      window.removeEventListener('resize', fit)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', update)
    },
  }
}
