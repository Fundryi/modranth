import { findComponent } from './components.ts'

export interface Line {
  text: string
  level: string | null
}

export type Shown = (line: Line) => boolean

interface Disposable {
  dispose(): void
}

interface Marker extends Disposable {
  line: number
}

interface Terminal {
  rows: number
  cols: number
  buffer: { active: { baseY: number; cursorY: number; length: number; getLine(y: number): { isWrapped: boolean; translateToString(trim: boolean): string } | undefined } }
  scrollToLine(line: number): void
  registerMarker(offset: number): Marker | undefined
  registerDecoration(options: { marker: Marker; width: number; layer: 'bottom'; backgroundColor: string }): (Disposable & { onRender(fn: (element: HTMLElement) => void): unknown }) | undefined
  onWriteParsed(fn: () => void): Disposable
  onResize(fn: () => void): Disposable
}

interface LogView {
  terminal: Terminal
  levels(): ReadonlySet<string>
  search(): string
}

const FOLLOWS_WITHIN = 2
const HANDS = ['wheel', 'pointerdown', 'touchmove', 'keydown']
const COLOURS = /\x1b\[[\d;?]*[A-Za-z]/g

const inOneRow = (text: string) => text.replace(/\s+/g, ' ').trim()

export const plain = (text: string): string => text.replace(COLOURS, '')

export function shownBy(levels: ReadonlySet<string>, search: string): Shown | null {
  const query = search.trim().toLowerCase()
  const all = levels.has('all')
  if (all && !query) return null
  return ({ level, text }) => (all || levels.has(level ?? 'info')) && (!query || text.toLowerCase().includes(query))
}

export function findLogView(): LogView | null {
  let terminal: Terminal | null | undefined
  let filter: Record<string, unknown> | undefined
  let input: Record<string, unknown> | undefined
  findComponent(({ props, exposed }) => {
    if (exposed && 'terminal' in exposed && 'writeEmptyState' in exposed) terminal = (exposed.terminal as { value?: Terminal | null } | undefined)?.value
    if (props && 'presentLevels' in props) filter = props
    if (props?.placeholder === 'Search logs' && 'modelValue' in props) input = props
    return false
  })
  const usable = terminal && typeof terminal.registerDecoration === 'function' && typeof terminal.scrollToLine === 'function' && typeof terminal.onWriteParsed === 'function'
  if (!terminal || !usable || !(filter?.modelValue instanceof Set) || !input) return null
  return { terminal, levels: () => filter?.modelValue as Set<string>, search: () => String(input?.modelValue ?? '') }
}

function markColour(): string {
  const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')
  if (!context) return '#5a2733'
  const style = getComputedStyle(document.documentElement)
  for (const [name, alpha] of [['--surface-2', 1], ['--color-red', 0.25]] as const) {
    context.globalAlpha = alpha
    context.fillStyle = style.getPropertyValue(name).trim()
    context.fillRect(0, 0, 1, 1)
  }
  return `#${[...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((part) => part.toString(16).padStart(2, '0')).join('')}`
}

function rowOf({ buffer: { active } }: Terminal, wanted: number): number | null {
  for (let y = 0, seen = -1; y < active.length; y++) if (!active.getLine(y)?.isWrapped && ++seen === wanted) return y
  return null
}

export function createMark(terminal: Terminal) {
  let marker: Marker | undefined
  let parts: Disposable[] = []
  const wipe = () => {
    for (const part of parts.splice(0)) part.dispose()
  }
  const draw = () => {
    wipe()
    if (!marker || marker.line < 0) return
    const { active } = terminal.buffer
    const colour = markColour()
    for (let y = marker.line; y === marker.line || active.getLine(y)?.isWrapped; y++) {
      const place = y === marker.line ? marker : terminal.registerMarker(y - active.baseY - active.cursorY)
      const part = place && terminal.registerDecoration({ marker: place, width: terminal.cols, layer: 'bottom', backgroundColor: colour })
      if (!part) continue
      part.onRender((element) => {
        element.classList.add('modranth-log-mark')
        element.style.backgroundColor = colour
      })
      parts.push(part, ...(place === marker ? [] : [place]))
    }
  }
  const reveal = (y: number) => {
    const { baseY } = terminal.buffer.active
    const calm = Math.min(y - Math.floor(terminal.rows / 3), baseY - FOLLOWS_WITHIN - 1)
    terminal.scrollToLine(Math.max(0, calm, y - terminal.rows + 1))
  }
  let isUntouched = false
  const letGo = () => {
    isUntouched = false
  }
  for (const type of HANDS) window.addEventListener(type, letGo, { capture: true, passive: true })
  const resized = terminal.onResize(() => {
    draw()
    if (isUntouched && marker && marker.line >= 0) reveal(marker.line)
    letGo()
  })
  const clear = () => {
    wipe()
    marker?.dispose()
    marker = undefined
  }
  return {
    clear,
    show(row: number, line: Line): boolean {
      const { active } = terminal.buffer
      const y = rowOf(terminal, row)
      const start = y === null ? '' : inOneRow(active.getLine(y)?.translateToString(true) ?? '').slice(0, 20)
      if (y === null || !start || !inOneRow(plain(line.text)).startsWith(start)) return false
      clear()
      marker = terminal.registerMarker(y - active.baseY - active.cursorY)
      draw()
      reveal(y)
      isUntouched = true
      return true
    },
    dispose() {
      clear()
      resized.dispose()
      for (const type of HANDS) window.removeEventListener(type, letGo, { capture: true })
    },
  }
}
