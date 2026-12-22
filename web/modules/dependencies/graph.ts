import { CUBE, iconUrl, s } from './dom.ts'
import { createLayout } from './layout.ts'
import type { Placed } from './layout.ts'
import type { Tree, TreeEdge } from './tree.ts'

const MIN_ZOOM = 0.15
const MAX_ZOOM = 4
const LABEL_ZOOM = 0.6
const LABEL_LENGTH = 22
const WHEEL_SPEED = 0.0012
const DRAG_START = 3
const PARALLEL_GAP = 10
const ARROW_GAP = 5
const MARGIN = { top: 48, right: 56, bottom: 88, left: 56 }

export interface GraphView {
  element: SVGSVGElement
  start(): void
  select(key: string | null): void
  reveal(key: string): void
  zoomBy(factor: number): void
  fit(): void
  animating(): boolean
  destroy(): void
}

const shorten = (text: string) => (text.length > LABEL_LENGTH ? `${text.slice(0, LABEL_LENGTH - 1)}…` : text)

function markOf({ node, half }: Placed): Element {
  const blank = () => {
    const size = half * 1.3
    return s('svg', { x: -size / 2, y: -size / 2, width: size, height: size, viewBox: '0 0 104 104' }, s('path', { d: CUBE, class: 'modranth-dependencies-blank' }))
  }
  const url = iconUrl(node.project?.icon_url)
  if (!url) return blank()
  const image = s('image', { href: url, x: -half, y: -half, width: half * 2, height: half * 2, 'clip-path': `url(#modranth-dependencies-clip-${half})` })
  image.addEventListener('error', () => image.replaceWith(blank()))
  return image
}

export function createGraphView(tree: Tree, label: string, onSelect: (key: string | null) => void): GraphView {
  const layout = createLayout(tree)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const nodes = new Map<string, SVGGElement>()
  const edges: Array<{ edge: TreeEdge; path: SVGPathElement; offset: number }> = []
  const viewport = s('g')
  const halves = [...new Set([...layout.placed.values()].map((p) => p.half))]
  const element = s(
    'svg',
    { class: 'modranth-dependencies-graph', role: 'img', 'aria-label': label },
    s(
      'defs',
      {},
      ...(['required', 'optional', 'embedded'] as const).map((type) =>
        s('marker', { id: `modranth-dependencies-arrow-${type}`, markerWidth: 9, markerHeight: 8, refX: 8, refY: 4, orient: 'auto', markerUnits: 'userSpaceOnUse' }, s('path', { d: 'M0 0 9 4 0 8Z', class: `modranth-dependencies-arrow modranth-dependencies-${type}` })),
      ),
      ...halves.map((half) => s('clipPath', { id: `modranth-dependencies-clip-${half}` }, s('rect', { x: -half, y: -half, width: half * 2, height: half * 2, rx: half / 3 }))),
    ),
    viewport,
  )

  const pairs = new Map<string, TreeEdge[]>()
  const pairOf = (e: TreeEdge) => [e.source, e.target].sort().join(' ')
  for (const edge of tree.edges) pairs.set(pairOf(edge), [...(pairs.get(pairOf(edge)) ?? []), edge])
  for (const edge of tree.edges) {
    const pair = pairs.get(pairOf(edge))!
    const path = s('path', { class: `modranth-dependencies-edge modranth-dependencies-${edge.type}`, 'marker-end': `url(#modranth-dependencies-arrow-${edge.type})` })
    edges.push({ edge, path, offset: (pair.indexOf(edge) - (pair.length - 1) / 2) * PARALLEL_GAP * (edge.source < edge.target ? 1 : -1) })
    viewport.append(path)
  }

  let frame = 0
  let follow = true
  let zoom = 1
  let pan = { x: 0, y: 0 }
  let selected: string | null = null

  const draw = () => {
    for (const [key, group] of nodes) {
      const { x, y } = layout.placed.get(key)!
      group.style.transform = `translate(${x}px,${y}px)`
    }
    for (const { edge, path, offset } of edges) {
      const from = layout.placed.get(edge.source)!
      const to = layout.placed.get(edge.target)!
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
      const ux = (to.x - from.x) / length
      const uy = (to.y - from.y) / length
      const reach = 1 / Math.max(Math.abs(ux), Math.abs(uy), 0.1)
      const start = from.half * reach
      const end = to.half * reach + ARROW_GAP
      const [px, py] = [-uy * offset, ux * offset]
      path.setAttribute('d', length > start + end ? `M${from.x + ux * start + px} ${from.y + uy * start + py}L${to.x - ux * end + px} ${to.y - uy * end + py}` : '')
    }
  }
  const look = () => {
    viewport.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${zoom})`
    element.style.setProperty('--modranth-dependencies-label', `${12 * Math.max(1, 1 / zoom)}px`)
    element.classList.toggle('modranth-dependencies-far', zoom < LABEL_ZOOM)
  }
  const fitView = () => {
    const { clientWidth: width, clientHeight: height } = element
    if (!width || !height) return
    const all = [...layout.placed.values()]
    const left = Math.min(...all.map((p) => p.x - p.half))
    const right = Math.max(...all.map((p) => p.x + p.half))
    const top = Math.min(...all.map((p) => p.y - p.half))
    const bottom = Math.max(...all.map((p) => p.y + p.half))
    const [roomX, roomY] = [width - MARGIN.left - MARGIN.right, height - MARGIN.top - MARGIN.bottom]
    zoom = Math.max(MIN_ZOOM, Math.min(roomX / (right - left), roomY / (bottom - top), 1.2))
    pan = { x: MARGIN.left + roomX / 2 - ((left + right) / 2) * zoom, y: MARGIN.top + roomY / 2 - ((top + bottom) / 2) * zoom }
    look()
  }
  const step = () => {
    frame = layout.tick() ? requestAnimationFrame(step) : 0
    draw()
    if (follow) fitView()
  }
  const run = () => {
    if (!calm && !frame && element.isConnected) frame = requestAnimationFrame(step)
  }
  const zoomAt = (factor: number, x: number, y: number) => {
    follow = false
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor))
    pan = { x: x - ((x - pan.x) * next) / zoom, y: y - ((y - pan.y) * next) / zoom }
    zoom = next
    look()
  }

  const drag = (event: PointerEvent, move: (dx: number, dy: number) => void, end: (moved: boolean) => void) => {
    if (event.button !== 0) return
    event.preventDefault()
    let moved = false
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return
      const [dx, dy] = [e.clientX - event.clientX, e.clientY - event.clientY]
      moved ||= Math.hypot(dx, dy) > DRAG_START
      if (moved) move(dx, dy)
    }
    const onEnd = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerup', onEnd)
      element.removeEventListener('pointercancel', onEnd)
      element.classList.remove('modranth-dependencies-dragging')
      end(moved || e.type === 'pointercancel')
    }
    element.setPointerCapture(event.pointerId)
    element.classList.add('modranth-dependencies-dragging')
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerup', onEnd)
    element.addEventListener('pointercancel', onEnd)
  }

  for (const [key, p] of layout.placed) {
    const { half } = p
    const box = (grow: number, name: string) => s('rect', { class: name, x: -half - grow, y: -half - grow, width: (half + grow) * 2, height: (half + grow) * 2, rx: half / 3 + grow })
    const group = s(
      'g',
      { class: `modranth-dependencies-node${p.node.depth === 0 ? ' modranth-dependencies-root' : ''}` },
      box(4, 'modranth-dependencies-ring'),
      box(0, 'modranth-dependencies-tile'),
      markOf(p),
      s('text', { y: half + 4, dy: '1em' }, shorten(p.node.name)),
    )
    group.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
      const from = { x: p.x, y: p.y }
      drag(
        event,
        (dx, dy) => {
          follow = false
          p.pinned = true
          p.x = from.x + dx / zoom
          p.y = from.y + dy / zoom
          layout.hold(true)
          if (calm) draw()
          run()
        },
        (moved) => {
          p.pinned = p.node.depth === 0
          layout.hold(false)
          if (!moved) onSelect(key)
        },
      )
    })
    nodes.set(key, group)
    viewport.append(group)
  }

  element.addEventListener('pointerdown', (event) => {
    const from = pan
    drag(
      event,
      (dx, dy) => {
        follow = false
        pan = { x: from.x + dx, y: from.y + dy }
        look()
      },
      (moved) => {
        if (!moved) onSelect(null)
      },
    )
  })
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      const box = element.getBoundingClientRect()
      const unit = event.deltaMode === 1 ? 25 : event.deltaMode ? 500 : 1
      zoomAt(2 ** (-event.deltaY * unit * WHEEL_SPEED * (event.ctrlKey ? 8 : 1)), event.clientX - box.left, event.clientY - box.top)
    },
    { passive: false },
  )
  const resized = new ResizeObserver(() => {
    if (follow) fitView()
  })

  return {
    element,
    start() {
      while (calm && layout.tick());
      draw()
      fitView()
      run()
      resized.observe(element)
    },
    select(key) {
      if (selected) nodes.get(selected)?.classList.remove('modranth-dependencies-selected')
      selected = key
      const near = new Set([key])
      for (const { edge, path } of edges) {
        const touches = edge.source === key || edge.target === key
        if (touches) near.add(edge.source).add(edge.target)
        path.classList.toggle('modranth-dependencies-dim', key !== null && !touches)
      }
      for (const [name, group] of nodes) group.classList.toggle('modranth-dependencies-dim', key !== null && !near.has(name))
      if (key) nodes.get(key)?.classList.add('modranth-dependencies-selected')
    },
    reveal(key) {
      const p = layout.placed.get(key)
      if (!p) return
      const { clientWidth: width, clientHeight: height } = element
      const [x, y] = [pan.x + p.x * zoom, pan.y + p.y * zoom]
      if (x > MARGIN.left && x < width - MARGIN.right && y > MARGIN.top && y < height - MARGIN.bottom) return
      follow = false
      pan = { x: width / 2 - p.x * zoom, y: height / 2 - p.y * zoom }
      look()
    },
    zoomBy: (factor) => zoomAt(factor, element.clientWidth / 2, element.clientHeight / 2),
    fit() {
      follow = true
      fitView()
    },
    animating: () => frame !== 0,
    destroy() {
      cancelAnimationFrame(frame)
      frame = 0
      resized.disconnect()
    },
  }
}
