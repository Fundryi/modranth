import type { Tree, TreeNode } from './tree.ts'

export interface Placed {
  node: TreeNode
  x: number
  y: number
  vx: number
  vy: number
  half: number
  pinned: boolean
}

export interface Layout {
  placed: Map<string, Placed>
  heat(alpha: number): void
  hold(on: boolean): void
  tick(): boolean
}

const ROOT_HALF = 32
const NODE_HALF = 22
const ALPHA_MIN = 0.001
const ALPHA_DECAY = 0.1
const VELOCITY_KEPT = 0.4
const REPULSION = -650
const REPULSION_REACH = 700
const COLLIDE_GAP = 34
const RING = 250
const RING_PULL = 0.3

export function createLayout(tree: Tree): Layout {
  const placed = new Map<string, Placed>()
  const siblings = new Map<string, number>()
  for (const { parent } of tree.nodes) if (parent) siblings.set(parent, (siblings.get(parent) ?? 0) + 1)
  const used = new Map<string, number>()
  for (const node of tree.nodes) {
    const parent = node.parent ? placed.get(node.parent) : undefined
    const index = used.get(node.parent ?? '') ?? 0
    used.set(node.parent ?? '', index + 1)
    const angle = (index / (siblings.get(node.parent ?? '') ?? 1)) * 2 * Math.PI
    const radius = parent ? 80 + 30 * Math.floor(index / 8) : 0
    placed.set(node.key, { node, x: (parent?.x ?? 0) + radius * Math.cos(angle), y: (parent?.y ?? 0) + radius * Math.sin(angle), vx: 0, vy: 0, half: parent ? NODE_HALF : ROOT_HALF, pinned: !parent })
  }

  const all = [...placed.values()]
  const degree = new Map<string, number>()
  const count = (key: string) => degree.get(key) ?? 0
  for (const { source, target } of tree.edges) for (const key of [source, target]) degree.set(key, count(key) + 1)
  const links = tree.edges.map(({ source, target }) => {
    const [s, t] = [placed.get(source)!, placed.get(target)!]
    const [a, b] = [count(source), count(target)]
    return { s, t, distance: s.half + t.half + 70 + Math.max(a, b) * 6, strength: 1 / Math.min(a, b), bias: a / (a + b) }
  })

  let alpha = 1
  let held = false

  const applyForces = () => {
    for (const { s, t, distance, strength, bias } of links) {
      const dx = t.x + t.vx - s.x - s.vx || 0.01
      const dy = t.y + t.vy - s.y - s.vy || 0.01
      const length = Math.hypot(dx, dy)
      const pull = ((length - distance) / length) * alpha * strength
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
        let push = squared < REPULSION_REACH * REPULSION_REACH ? (REPULSION * alpha) / squared : 0
        const gap = a.half + b.half + 2 * COLLIDE_GAP
        const length = Math.sqrt(squared)
        if (length < gap) push -= (gap - length) / length / 2
        a.vx += dx * push
        a.vy += dy * push
        b.vx -= dx * push
        b.vy -= dy * push
      }
      const radius = Math.hypot(a.x, a.y)
      if (a.node.depth > 0 && radius > 0) {
        const pull = ((a.node.depth * RING - radius) * RING_PULL * alpha) / radius
        a.vx += a.x * pull
        a.vy += a.y * pull
      }
    }
  }

  return {
    placed,
    heat(value) {
      alpha = Math.max(alpha, value)
    },
    hold(on) {
      held = on
    },
    tick() {
      alpha += ((held ? 0.15 : 0) - alpha) * ALPHA_DECAY
      applyForces()
      for (const p of all) {
        p.vx *= VELOCITY_KEPT
        p.vy *= VELOCITY_KEPT
        if (p.pinned) p.vx = p.vy = 0
        p.x += p.vx
        p.y += p.vy
      }
      return held || alpha >= ALPHA_MIN
    },
  }
}
