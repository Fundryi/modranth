import type { Name } from './names.ts'
import { crosses, grown } from './routes.ts'
import type { Box } from './routes.ts'
import type { Tree, TreeNode } from './tree.ts'

export interface Placed {
  node: TreeNode
  x: number
  y: number
  vx: number
  vy: number
  half: number
  name: Name
  wide: number
  low: number
}

export interface Size {
  width: number
  height: number
}

const ROOT_HALF = 32
const NODE_HALF = 22
const NAME_GAP = 6
const GAP = 28
const LINE_ROOM = 14
const LINK_LENGTH = 62
const ALPHA_MIN = 0.01
const ALPHA_DECAY = 0.03
const VELOCITY_KEPT = 0.4
const REPULSION = -1600
const REPULSION_REACH = 700
const CENTRE_PULL = 0.2
const ROOT_PULL = 0.3
const LINE_PUSH = 0.7
const SEPARATE_ROUNDS = 300
const SIZE_WEIGHT = 4
const TRIES = 24
const WORK = 60000

export const boxOf = (p: Placed): Box => ({ left: p.x - p.wide, top: p.y - p.half, right: p.x + p.wide, bottom: p.y + p.low })

export function bounds(all: Placed[]): Box {
  const boxes = all.map(boxOf)
  return { left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) }
}

export const zoomFor = (box: Box, room: Size) => Math.min(room.width / (box.right - box.left), room.height / (box.bottom - box.top))

const middle = (p: Placed) => p.y + (p.low - p.half) / 2

function overlap(a: Placed, b: Placed, gap: number): { x: number; y: number } | null {
  const dx = b.x - a.x
  const dy = middle(b) - middle(a)
  const x = a.wide + b.wide + gap - Math.abs(dx)
  const y = (a.half + a.low + b.half + b.low) / 2 + gap - Math.abs(dy)
  if (x <= 0 || y <= 0) return null
  return x < y ? { x: dx < 0 ? -x : x, y: 0 } : { x: 0, y: dy < 0 ? -y : y }
}

export function makeRoom(all: Placed[], fixed: Placed): void {
  const moved = new Set([fixed])
  let edge = [fixed]
  for (let round = 0; round < SEPARATE_ROUNDS && edge.length > 0; round++) {
    const next = new Set<Placed>()
    for (const a of edge) {
      for (const b of all) {
        const push = b === a ? null : overlap(a, b, GAP)
        if (!push || Math.abs(push.x + push.y) < 0.1) continue
        const share = a === fixed || !moved.has(b) ? 1 : b === fixed ? 0 : 0.5
        a.x -= push.x * (1 - share)
        a.y -= push.y * (1 - share)
        b.x += push.x * share
        b.y += push.y * share
        if (share < 1) next.add(a)
        if (share > 0) next.add(b)
      }
    }
    next.forEach((p) => moved.add(p))
    edge = [...next]
  }
}

function separate(all: Placed[]): void {
  for (let round = 0; round < SEPARATE_ROUNDS; round++) {
    let moved = false
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i]!, all[j]!]
        const push = overlap(a, b, GAP)
        if (!push || Math.abs(push.x + push.y) < 0.1) continue
        moved = true
        a.x -= push.x / 2
        a.y -= push.y / 2
        b.x += push.x / 2
        b.y += push.y / 2
      }
    }
    if (!moved) return
  }
}

type Sizes = Map<string, Pick<Placed, 'half' | 'name' | 'wide' | 'low'>>

type Link = { s: Placed; t: Placed; strength: number; bias: number }

function place(tree: Tree, sizes: Sizes, run: number): Placed[] {
  const placed = new Map<string, Placed>()
  const siblings = new Map<string, TreeNode[]>()
  for (const node of tree.nodes) if (node.parent) siblings.set(node.parent, [...(siblings.get(node.parent) ?? []), node])
  for (const node of tree.nodes) {
    const parent = node.parent ? placed.get(node.parent) : undefined
    const row = siblings.get(node.parent ?? '') ?? [node]
    const turn = (i: number) => (run === 0 ? i : ((i + 1) * run * 0.618) % 1)
    const own = turn(row.indexOf(node))
    const index = row.filter((_, i) => turn(i) < own).length
    const angle = (index / row.length) * 2 * Math.PI + run * 0.7
    const radius = parent ? 110 + 40 * Math.floor(index / 8) : 0
    placed.set(node.key, { node, x: (parent?.x ?? 0) + radius * Math.cos(angle), y: (parent?.y ?? 0) + radius * Math.sin(angle), vx: 0, vy: 0, ...sizes.get(node.key)! })
  }
  return [...placed.values()]
}

function pushOffLines(all: Placed[], links: Link[], alpha: number): void {
  const xs = all.map((p) => p.x)
  const middles = all.map(middle)
  for (const { s, t } of links) {
    const dx = t.x - s.x
    const dy = t.y - s.y
    const squared = dx * dx + dy * dy || 1
    const length = Math.sqrt(squared)
    for (let i = 0; i < all.length; i++) {
      const px = xs[i]! - s.x
      const py = middles[i]! - s.y
      const along = (px * dx + py * dy) / squared
      if (along <= 0 || along >= 1) continue
      const p = all[i]!
      if (p === s || p === t) continue
      const side = (px * -dy + py * dx) / length
      const need = (Math.abs(dy) * p.wide + (Math.abs(dx) * (p.half + p.low)) / 2) / length + LINE_ROOM
      const missing = need - Math.abs(side)
      if (missing <= 0) continue
      const push = ((missing * LINE_PUSH * Math.min(1, alpha * 4)) / length) * (side < 0 ? -1 : 1)
      p.vx += -dy * push
      p.vy += dx * push
      s.vx -= -dy * push * (1 - along) * 0.5
      s.vy -= dx * push * (1 - along) * 0.5
      t.vx -= -dy * push * along * 0.5
      t.vy -= dx * push * along * 0.5
    }
  }
}

function settle(all: Placed[], links: Link[], aspect: number): void {
  for (let alpha = 1; alpha > ALPHA_MIN; alpha *= 1 - ALPHA_DECAY) {
    for (const { s, t, strength, bias } of links) {
      const dx = t.x + t.vx - s.x - s.vx || 0.01
      const dy = t.y + t.vy - s.y - s.vy || 0.01
      const length = Math.hypot(dx, dy)
      const reach = Math.min((s.wide + t.wide) / (Math.abs(dx) / length || 1e-6), (s.half + s.low + t.half + t.low) / 2 / (Math.abs(dy) / length || 1e-6))
      const pull = ((length - reach - LINK_LENGTH) / length) * alpha * strength
      t.vx -= dx * pull * bias
      t.vy -= dy * pull * bias
      s.vx += dx * pull * (1 - bias)
      s.vy += dy * pull * (1 - bias)
    }
    for (let i = 0; i < all.length; i++) {
      const a = all[i]!
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j]!
        const dx = b.x - a.x || 0.01 * (j - i)
        const dy = b.y - a.y || 0.01
        const squared = Math.max(dx * dx + dy * dy, 1)
        if (squared < REPULSION_REACH * REPULSION_REACH) {
          const push = (REPULSION * alpha) / squared
          a.vx += dx * push
          a.vy += dy * push
          b.vx -= dx * push
          b.vy -= dy * push
        }
        const apart = overlap(a, b, GAP)
        if (!apart) continue
        a.vx -= apart.x * 0.4
        a.vy -= apart.y * 0.4
        b.vx += apart.x * 0.4
        b.vy += apart.y * 0.4
      }
      const pull = (a.node.depth === 0 ? ROOT_PULL : CENTRE_PULL) * alpha
      a.vx -= (a.x * pull) / aspect
      a.vy -= a.y * pull * aspect
    }
    pushOffLines(all, links, alpha)
    for (const p of all) {
      p.vx *= VELOCITY_KEPT
      p.vy *= VELOCITY_KEPT
      p.x += p.vx
      p.y += p.vy
    }
  }
  separate(all)
}

function untidiness(all: Placed[], links: Link[], room: Size): number {
  let count = 0
  const boxes = all.map((p) => ({ p, box: grown(boxOf(p), LINE_ROOM / 2) }))
  links.forEach(({ s, t }, i) => {
    for (const { p, box } of boxes) if (p !== s && p !== t && crosses(s, t, box)) count += 2
    for (let j = i + 1; j < links.length; j++) {
      const other = links[j]!
      if (other.s === s || other.s === t || other.t === s || other.t === t) continue
      const side = (a: Placed, b: Placed, c: Placed) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      if (side(s, t, other.s) * side(s, t, other.t) < 0 && side(other.s, other.t, s) * side(other.s, other.t, t) < 0) count++
    }
  })
  return count / links.length + SIZE_WEIGHT / Math.min(1, zoomFor(bounds(all), room))
}

export function createLayout(tree: Tree, nameOf: (node: TreeNode, scale: number) => Name, room: Size): Placed[] {
  const degree = new Map<string, number>()
  for (const { source, target } of tree.edges) for (const key of [source, target]) degree.set(key, (degree.get(key) ?? 0) + 1)
  const aspect = Math.min(2, Math.max(0.6, room.width / room.height))
  const sizesAt = (rootScale: number): Sizes => new Map(
    tree.nodes.map((node) => {
      const scale = node.depth === 0 ? rootScale : 1
      const half = Math.round((node.depth === 0 ? ROOT_HALF : NODE_HALF) * scale)
      const name = nameOf(node, scale)
      return [node.key, { half, name, wide: Math.max(half, name.width / 2), low: half + NAME_GAP * scale + name.height }]
    }),
  )
  const arrange = (sizes: Sizes, run: number) => {
    const all = place(tree, sizes, run)
    const byKey = new Map(all.map((p) => [p.node.key, p]))
    const links = tree.edges.map(({ source, target }) => {
      const [a, b] = [degree.get(source)!, degree.get(target)!]
      return { s: byKey.get(source)!, t: byKey.get(target)!, strength: 1 / Math.min(a, b), bias: a / (a + b) }
    })
    settle(all, links, aspect)
    return { all, score: untidiness(all, links, room) }
  }
  const runs = Math.max(1, Math.min(TRIES, Math.floor(WORK / (tree.nodes.length * (tree.edges.length + 1)))))
  const plain = sizesAt(1)
  let best = arrange(plain, 0)
  let chosen = 0
  for (let run = 1; run < runs; run++) {
    const next = arrange(plain, run)
    if (next.score < best.score) [best, chosen] = [next, run]
  }
  const zoom = zoomFor(bounds(best.all), room)
  return zoom < 0.85 ? arrange(sizesAt(Math.min(3, 0.85 / zoom)), chosen).all : best.all
}
