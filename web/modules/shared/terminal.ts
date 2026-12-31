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

interface Component {
  props?: Record<string, unknown>
  exposed?: { terminal?: { value?: Terminal | null } } | null
  subTree?: unknown
}

export interface LogView {
  terminal: Terminal
  levels(): ReadonlySet<string>
  search(): string
}

const FOLLOWS_WITHIN = 2
const COLOURS = /\x1b\[[\d;?]*[A-Za-z]/g

const inOneRow = (text: string) => text.replace(/\s+/g, ' ').trim()

export const plain = (text: string): string => text.replace(COLOURS, '')

export function shownBy(levels: ReadonlySet<string>, search: string): Shown | null {
  const query = search.trim().toLowerCase()
  const all = levels.has('all')
  if (all && !query) return null
  return ({ level, text }) => (all || levels.has(level ?? 'info')) && (!query || text.toLowerCase().includes(query))
}

function components(node: unknown, visit: (component: Component) => void): void {
  if (typeof node !== 'object' || node === null) return
  const { component, suspense, children } = node as { component?: Component | null; suspense?: { activeBranch?: unknown } | null; children?: unknown }
  if (component) {
    visit(component)
    components(component.subTree, visit)
  } else if (suspense) components(suspense.activeBranch, visit)
  else if (Array.isArray(children)) for (const child of children) components(child, visit)
}

export function findLogView(): LogView | null {
  let terminal: Terminal | null | undefined
  let filter: Component['props']
  let input: Component['props']
  components((document.querySelector('#app') as { _vnode?: unknown } | null)?._vnode, ({ props, exposed }) => {
    if (exposed && 'terminal' in exposed && 'writeEmptyState' in exposed) terminal = exposed.terminal?.value
    if (props && 'presentLevels' in props) filter = props
    if (props?.placeholder === 'Search logs' && 'modelValue' in props) input = props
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
  const resized = terminal.onResize(draw)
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
      const start = y === null ? '' : inOneRow(active.getLine(y)?.translateToString(true).slice(0, 20) ?? '')
      if (y === null || !start || !inOneRow(plain(line.text)).startsWith(start)) return false
      clear()
      marker = terminal.registerMarker(y - active.baseY - active.cursorY)
      draw()
      const calm = Math.min(y - Math.floor(terminal.rows / 3), active.baseY - FOLLOWS_WITHIN - 1)
      terminal.scrollToLine(Math.max(0, calm, y - terminal.rows + 1))
      return true
    },
    dispose() {
      clear()
      resized.dispose()
    },
  }
}
