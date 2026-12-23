export interface Point {
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Route {
  points: Point[]
  around: Set<number>
}

const BEND_COST = 14
const TOUCH = 0.5
const CORNER = 14

export const grown = (b: Box, by: number): Box => ({ left: b.left - by, top: b.top - by, right: b.right + by, bottom: b.bottom + by })

export function spanInside(from: Point, dx: number, dy: number, b: Box): [number, number] | null {
  let enter = -Infinity
  let leave = Infinity
  for (const [start, step, low, high] of [
    [from.x, dx, b.left, b.right],
    [from.y, dy, b.top, b.bottom],
  ] as const) {
    if (Math.abs(step) < 1e-9) {
      if (start <= low || start >= high) return null
      continue
    }
    const [one, two] = [(low - start) / step, (high - start) / step]
    enter = Math.max(enter, Math.min(one, two))
    leave = Math.min(leave, Math.max(one, two))
  }
  return enter < leave ? [enter, leave] : null
}

export function crosses(a: Point, b: Point, box: Box): boolean {
  if ((a.x <= box.left && b.x <= box.left) || (a.x >= box.right && b.x >= box.right) || (a.y <= box.top && b.y <= box.top) || (a.y >= box.bottom && b.y >= box.bottom)) return false
  const dx = b.x - a.x
  const dy = b.y - a.y
  const middle = dx * ((box.top + box.bottom) / 2 - a.y) - dy * ((box.left + box.right) / 2 - a.x)
  return Math.abs(middle) < (Math.abs(dx) * (box.bottom - box.top) + Math.abs(dy) * (box.right - box.left)) / 2
}

export interface Obstacle {
  index: number
  box: Box
  inner: Box
}

const contains = (b: Box, p: Point) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom

export const obstacles = (boxes: Box[]): Obstacle[] => boxes.map((box, index) => ({ index, box, inner: grown(box, -TOUCH) }))

const distance = (a: Point, b: Point) => Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y))

function shortest(from: Point, to: Point, near: Obstacle[]): Point[] | null {
  const inner = near.map((o) => o.inner)
  const corners = near.flatMap(({ box: b }) => [
    { x: b.left, y: b.top, slant: -1 },
    { x: b.right, y: b.top, slant: 1 },
    { x: b.right, y: b.bottom, slant: -1 },
    { x: b.left, y: b.bottom, slant: 1 },
  ])
  const points = [{ x: from.x, y: from.y, slant: 0 }, { x: to.x, y: to.y, slant: 0 }, ...corners.filter((p) => !inner.some((b) => contains(b, p)))]
  const rest = points.map((p) => distance(p, to))
  const cost = points.map((_, i) => (i === 0 ? 0 : Infinity))
  const before = points.map(() => -1)
  const done = points.map(() => false)
  let blocker = 0
  for (;;) {
    let at = -1
    for (let i = 0; i < points.length; i++) if (!done[i] && cost[i]! < Infinity && (at < 0 || cost[i]! + rest[i]! < cost[at]! + rest[at]!)) at = i
    if (at < 0) return null
    if (at === 1) break
    done[at] = true
    const p = points[at]!
    for (let i = 1; i < points.length; i++) {
      if (done[i]) continue
      const q = points[i]!
      const turn = (q.x - p.x) * (q.y - p.y)
      if (turn * p.slant < 0 || turn * q.slant < 0) continue
      const next = cost[at]! + distance(p, q) + (i === 1 ? 0 : BEND_COST)
      if (next >= cost[i]! || next + rest[i]! >= cost[1]! || crosses(p, q, inner[blocker]!)) continue
      const hit = inner.findIndex((b) => crosses(p, q, b))
      if (hit >= 0) {
        blocker = hit
        continue
      }
      cost[i] = next
      before[i] = at
    }
  }
  const path: Point[] = []
  for (let i = 1; i >= 0; i = before[i]!) path.unshift(points[i]!)
  return path
}

export function findRoute(from: Point, to: Point, all: Obstacle[], skip: (index: number) => boolean): Route {
  const around = new Set<number>()
  const open = all.filter(({ index, box }) => !skip(index) && !contains(box, from) && !contains(box, to))
  let points = [from, to]
  for (;;) {
    const fresh = open.filter(({ index, inner }) => !around.has(index) && points.some((p, i) => i > 0 && crosses(points[i - 1]!, p, inner)))
    if (fresh.length === 0) return { points, around }
    for (const { index } of fresh) around.add(index)
    const found = shortest(from, to, open.filter(({ index }) => around.has(index)))
    if (!found) return { points: [from, to], around }
    points = found
  }
}

export function shifted(points: Point[], by: number): Point[] {
  if (by === 0) return points
  return points.map((p, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: p.x - ((b.y - a.y) / length) * by, y: p.y + ((b.x - a.x) / length) * by }
  })
}

const towards = (from: Point, to: Point, by: number): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  return { x: from.x + ((to.x - from.x) / length) * by, y: from.y + ((to.y - from.y) / length) * by }
}

export function drawn(points: Point[]): string {
  const at = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`
  return points
    .map((p, i) => {
      if (i === 0) return `M${at(p)}`
      const next = points[i + 1]
      if (!next) return `L${at(p)}`
      const last = points[i - 1]!
      const radius = Math.min(CORNER, Math.hypot(p.x - last.x, p.y - last.y) / 2, Math.hypot(p.x - next.x, p.y - next.y) / 2)
      return `L${at(towards(p, last, radius))}Q${at(p)} ${at(towards(p, next, radius))}`
    })
    .join('')
}
