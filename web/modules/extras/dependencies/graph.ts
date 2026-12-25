import { onCdn } from '../../shared/cdn.ts'
import { CUBE, s } from './dom.ts'
import { bounds, boxOf, createLayout, makeRoom, zoomFor } from './layout.ts'
import type { Placed, Size } from './layout.ts'
import { LINE_HEIGHT, createMeasure, wrapName } from './names.ts'
import type { Name } from './names.ts'
import { crosses, drawn, findRoute, grown, obstacles, shifted, spanInside } from './routes.ts'
import type { Box, Point, Route } from './routes.ts'
import type { Tree, TreeEdge } from './tree.ts'

const MIN_ZOOM = 0.15
const MAX_ZOOM = 4
const FIT_ZOOM = 1.15
const NAME_ZOOM = 0.64
const NAME_SIZE = 14
const NAME_ROOM = 118
const ROOT_NAME_ROOM = 160
const WHEEL_SPEED = 0.0012
const DRAG_START = 3
const PARALLEL_GAP = 9
const ARROW_GAP = 5
const LINE_CLEARANCES = [8, 10.5, 13]
const MANY_LINES = 60
const MARGIN = 28

export interface GraphView {
  select(key: string | null): void
  reveal(key: string): void
  zoomBy(factor: number): void
  fit(): void
  destroy(): void
}

interface Line {
  edge: TreeEdge
  from: number
  to: number
  path: SVGPathElement
  offset: number
  route: Route
}

function markOf({ node, half }: Placed): Element {
  const blank = () => {
    const size = half * 1.3
    return s('svg', { x: -size / 2, y: -size / 2, width: size, height: size, viewBox: '0 0 104 104' }, s('path', { d: CUBE, class: 'modranth-dependencies-blank' }))
  }
  const url = node.project?.icon_url
  if (!onCdn(url)) return blank()
  const image = s('image', { href: url, x: -half, y: -half, width: half * 2, height: half * 2, 'clip-path': `url(#modranth-dependencies-clip-${half})` })
  image.addEventListener('error', () => image.replaceWith(blank()))
  return image
}

const meets = (points: Point[], box: Box) => points.some((p, i) => i > 0 && crosses(points[i - 1]!, p, box))

const linesOf = ({ lines, size }: Name, top: number) => s('text', { 'font-size': size }, ...lines.map((line, i) => s('tspan', { x: 0, y: top + size * (0.95 + i * LINE_HEIGHT) }, line)))

function trimmed(end: Point, next: Point, p: Placed, named: boolean, gap: number): Point {
  const length = Math.hypot(next.x - end.x, next.y - end.y)
  if (length === 0) return end
  const [dx, dy] = [(next.x - end.x) / length, (next.y - end.y) / length]
  const nameHalf = p.name.width / 2 + 4
  const parts = [
    { left: p.x - p.half, top: p.y - p.half, right: p.x + p.half, bottom: p.y + p.half },
    ...(named ? [{ left: p.x - nameHalf, top: p.y + p.half, right: p.x + nameHalf, bottom: p.y + p.low + 2 }] : []),
  ]
  const leave = Math.max(0, ...parts.map((part) => spanInside(end, dx, dy, part)?.[1] ?? 0)) + gap
  return leave < length ? { x: end.x + dx * leave, y: end.y + dy * leave } : next
}

export function createGraphView(element: SVGSVGElement, tree: Tree, footer: () => number, onSelect: (key: string | null) => void): GraphView {
  const room = (): Size => ({ width: Math.max(1, element.clientWidth - 2 * MARGIN), height: Math.max(1, element.clientHeight - MARGIN - footer() - MARGIN / 2) })
  const measure = createMeasure(getComputedStyle(element).fontFamily)
  const placed = createLayout(tree, ({ name, depth }, scale) => wrapName(name, NAME_SIZE * scale, depth === 0 ? 600 : 500, (depth === 0 ? ROOT_NAME_ROOM : NAME_ROOM) * scale, measure), room())
  const indexOf = new Map(placed.map((p, i) => [p.node.key, i]))
  const groups: SVGGElement[] = []
  const lines: Line[] = []
  const viewport = s('g')
  const tagBack = s('rect', { rx: 6 })
  const tagText = s('text', { 'font-size': 13, y: 17 })
  const tag = s('g', { class: 'modranth-dependencies-tag', visibility: 'hidden' }, tagBack, tagText)

  element.append(
    s(
      'defs',
      {},
      ...(['required', 'optional', 'embedded'] as const).map((type) =>
        s('marker', { id: `modranth-dependencies-arrow-${type}`, markerWidth: 9, markerHeight: 8, refX: 8, refY: 4, orient: 'auto', markerUnits: 'userSpaceOnUse' }, s('path', { d: 'M0 0 9 4 0 8Z', class: `modranth-dependencies-arrow modranth-dependencies-${type}` })),
      ),
      ...[...new Set(placed.map((p) => p.half))].map((half) => s('clipPath', { id: `modranth-dependencies-clip-${half}` }, s('rect', { x: -half, y: -half, width: half * 2, height: half * 2, rx: half / 3 }))),
    ),
    viewport,
  )
  element.classList.toggle('modranth-dependencies-dense', tree.edges.length > MANY_LINES)

  const pairs = new Map<string, TreeEdge[]>()
  const pairOf = (e: TreeEdge) => [e.source, e.target].sort().join(' ')
  for (const edge of tree.edges) pairs.set(pairOf(edge), [...(pairs.get(pairOf(edge)) ?? []), edge])
  for (const edge of tree.edges) {
    const pair = pairs.get(pairOf(edge))!
    const path = s('path', { class: `modranth-dependencies-edge modranth-dependencies-${edge.type}`, 'marker-end': `url(#modranth-dependencies-arrow-${edge.type})` })
    const offset = (pair.indexOf(edge) - (pair.length - 1) / 2) * PARALLEL_GAP * (edge.source < edge.target ? 1 : -1)
    lines.push({ edge, from: indexOf.get(edge.source)!, to: indexOf.get(edge.target)!, path, offset, route: { points: [], around: new Set() } })
    viewport.append(path)
  }

  let frame = 0
  let follow = true
  let zoom = 1
  let pan = { x: 0, y: 0 }
  let selected: string | null = null
  let hovered: string | null = null
  let dragging = false
  let far = false

  const drawNode = (index: number) => {
    const { x, y } = placed[index]!
    groups[index]!.style.transform = `translate(${x}px,${y}px)`
  }
  const drawLine = ({ from, to, path, offset, route }: Line) => {
    const [a, b] = [placed[from]!, placed[to]!]
    const points = shifted(route.points, offset)
    const [first, last] = [points[0]!, points.at(-1)!]
    const start = trimmed(first, points[1]!, a, !far || a.node.depth === 0, 0)
    const end = trimmed(last, points.at(-2)!, b, !far || b.node.depth === 0, ARROW_GAP)
    const covered = points.length === 2 && (end.x - start.x) * (last.x - first.x) + (end.y - start.y) * (last.y - first.y) <= 0
    path.setAttribute('d', covered ? '' : drawn([start, ...points.slice(1, -1), end]))
  }
  const drawLines = (moved: Set<number> | null) => {
    const lanes = LINE_CLEARANCES.map((clearance) => obstacles(placed.map((p) => grown(boxOf(p), clearance))))
    lines.forEach((line, lane) => {
      const all = lanes[lane % lanes.length]!
      const { from, to, route } = line
      const [a, b] = [placed[from]!, placed[to]!]
      if (moved && !moved.has(from) && !moved.has(to) && ![...moved].some((i) => route.around.has(i) || meets(route.points, all[i]!.box))) return
      line.route = findRoute({ x: a.x, y: a.y }, { x: b.x, y: b.y }, all, (i) => i === from || i === to)
      drawLine(line)
    })
  }
  const drawTag = () => {
    const p = placed[indexOf.get(hovered ?? selected ?? '') ?? -1]
    const needed = p && !dragging && (p.name.cut || (far && p.node.depth > 0))
    tag.setAttribute('visibility', needed ? 'visible' : 'hidden')
    if (!needed) return
    const width = measure(p.node.name, 13, 600) + 16
    tagText.textContent = p.node.name
    tagBack.setAttribute('x', String(-width / 2))
    tagBack.setAttribute('width', String(width))
    tagBack.setAttribute('height', '25')
    tag.style.transform = `translate(${p.x}px,${p.y + p.half + 2}px) scale(${1 / zoom})`
  }
  const look = () => {
    viewport.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${zoom})`
    if (far !== zoom < NAME_ZOOM) {
      far = !far
      element.classList.toggle('modranth-dependencies-far', far)
      lines.forEach(drawLine)
    }
    drawTag()
  }
  const fitView = () => {
    if (!element.clientWidth || !element.clientHeight) return
    const { width, height } = room()
    const box = bounds(placed)
    zoom = Math.min(zoomFor(box, { width, height }), FIT_ZOOM)
    pan = { x: MARGIN + width / 2 - ((box.left + box.right) / 2) * zoom, y: MARGIN + height / 2 - ((box.top + box.bottom) / 2) * zoom }
    look()
  }
  const zoomAt = (factor: number, x: number, y: number) => {
    follow = false
    const next = Math.min(MAX_ZOOM, Math.max(Math.min(MIN_ZOOM, zoom), zoom * factor))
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

  const dragNode = (event: PointerEvent, index: number) => {
    const p = placed[index]!
    const homes = placed.map(({ x, y }) => ({ x, y }))
    const from = homes[index]!
    const place = (x: number, y: number) => {
      const before = placed.map((q) => ({ x: q.x, y: q.y }))
      placed.forEach((q, i) => Object.assign(q, homes[i]))
      p.x = x
      p.y = y
      makeRoom(placed, p)
      const moved = new Set(placed.flatMap((q, i) => (q.x !== before[i]!.x || q.y !== before[i]!.y ? [i] : [])))
      moved.forEach(drawNode)
      drawLines(moved)
    }
    drag(
      event,
      (dx, dy) => {
        follow = false
        dragging = true
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => place(from.x + dx / zoom, from.y + dy / zoom))
      },
      (moved) => {
        dragging = false
        drawTag()
        if (!moved) onSelect(p.node.key)
      },
    )
  }

  placed.forEach((p, index) => {
    const { half, name, node } = p
    const box = (grow: number, className: string) => s('rect', { class: className, x: -half - grow, y: -half - grow, width: (half + grow) * 2, height: (half + grow) * 2, rx: half / 3 + grow })
    const group = s(
      'g',
      { class: `modranth-dependencies-node${node.depth === 0 ? ' modranth-dependencies-root' : ''}` },
      box(4, 'modranth-dependencies-ring'),
      box(0, 'modranth-dependencies-tile'),
      markOf(p),
      linesOf(name, p.low - name.height),
    )
    group.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
      dragNode(event, index)
    })
    group.addEventListener('pointerenter', () => {
      hovered = node.key
      drawTag()
    })
    group.addEventListener('pointerleave', () => {
      hovered = null
      drawTag()
    })
    groups.push(group)
    viewport.append(group)
    drawNode(index)
  })
  viewport.append(tag)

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

  drawLines(null)
  fitView()
  resized.observe(element)

  return {
    select(key) {
      if (selected) groups[indexOf.get(selected)!]!.classList.remove('modranth-dependencies-selected')
      selected = key
      const near = new Set([key])
      for (const { edge, path } of lines) {
        const touches = edge.source === key || edge.target === key
        if (touches) near.add(edge.source).add(edge.target)
        path.classList.toggle('modranth-dependencies-dim', key !== null && !touches)
        path.classList.toggle('modranth-dependencies-lit', touches)
      }
      placed.forEach(({ node }, i) => groups[i]!.classList.toggle('modranth-dependencies-dim', key !== null && !near.has(node.key)))
      if (key) groups[indexOf.get(key)!]!.classList.add('modranth-dependencies-selected')
      drawTag()
    },
    reveal(key) {
      const p = placed[indexOf.get(key) ?? -1]
      if (!p) return
      const { clientWidth: width, clientHeight: height } = element
      const [x, y] = [pan.x + p.x * zoom, pan.y + p.y * zoom]
      const edge = 2 * MARGIN
      if (x > edge && x < width - edge && y > edge && y < height - edge - footer()) return
      follow = false
      pan = { x: width / 2 - p.x * zoom, y: height / 2 - p.y * zoom }
      look()
    },
    zoomBy: (factor) => zoomAt(factor, element.clientWidth / 2, element.clientHeight / 2),
    fit() {
      follow = true
      fitView()
    },
    destroy() {
      cancelAnimationFrame(frame)
      resized.disconnect()
    },
  }
}
