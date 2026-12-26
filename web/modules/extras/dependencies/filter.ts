import { h, s } from './dom.ts'
import { strings } from './strings.ts'
import type { Tree } from './tree.ts'

const TYPES = ['required', 'optional', 'embedded'] as const
type Shown = (typeof TYPES)[number]

const OUT = 'modranth-dependencies-out'
const DIM = 'modranth-dependencies-dim'

interface FilterSpec {
  tree: Tree
  graph: SVGSVGElement
  rows: Map<string, HTMLElement>
  count: HTMLElement
  selected(): string | null
  select(key: string | null): void
}

export interface Filter {
  element: Element
  shade(key: string | null): void
}

export function createFilter({ tree, graph, rows, count, selected, select }: FilterSpec): Filter {
  const root = tree.nodes[0]!.key
  const total = (type: Shown) => tree.edges.filter((edge) => edge.type === type).length
  const present = TYPES.filter((type) => total(type) > 0)
  const switches = new Map<Shown, HTMLButtonElement>()
  let on = new Set<string>(present)

  const apply = () => {
    const lines = graph.querySelectorAll('.modranth-dependencies-edge')
    const nodes = graph.querySelectorAll('.modranth-dependencies-node')
    if (lines.length !== tree.edges.length || nodes.length !== tree.nodes.length) return
    const shown = new Set([root])
    tree.edges.forEach((edge, i) => {
      if (on.has(edge.type)) shown.add(edge.source).add(edge.target)
      lines[i]!.classList.toggle(OUT, !on.has(edge.type))
    })
    tree.nodes.forEach(({ key }, i) => {
      nodes[i]!.classList.toggle(OUT, !shown.has(key))
      rows.get(key)!.hidden = !shown.has(key)
    })
    for (const [type, button] of switches) button.setAttribute('aria-pressed', String(on.has(type)))
    const all = tree.nodes.length - 1
    count.textContent = shown.size > all ? strings.count({ count: all }) : strings.shownOf({ shown: shown.size - 1, count: all })
    const key = selected()
    select(key !== null && shown.has(key) ? key : null)
  }
  const flip = (type: Shown) => {
    if (!on.delete(type)) on.add(type)
    if (on.size === 0) on = new Set(present)
    apply()
  }

  const entry = (type: Shown) => {
    const lines = total(type)
    const sample = s('svg', { class: 'modranth-dependencies-sample', viewBox: '0 0 32 8', 'aria-hidden': 'true' }, s('path', { d: 'M2 4H30', class: `modranth-dependencies-edge modranth-dependencies-${type}` }))
    const button = h(
      'button',
      { type: 'button', class: 'modranth-dependencies-switch', 'aria-pressed': String(lines > 0), 'aria-label': strings[`${type}Lines`]({ count: lines }), click: () => flip(type) },
      sample,
      strings[type],
      h('span', { class: 'modranth-dependencies-lines' }, String(lines)),
    )
    if (lines === 0 || present.length < 2) button.disabled = true
    else switches.set(type, button)
    return button
  }

  return {
    element: h('div', { class: 'modranth-dependencies-legend flex items-center text-sm', role: 'group', 'aria-label': strings.filterLabel }, ...TYPES.map(entry)),
    shade(key) {
      if (key === null || on.size === present.length) return
      const near = new Set([key])
      for (const edge of tree.edges) if (on.has(edge.type) && (edge.source === key || edge.target === key)) near.add(edge.source).add(edge.target)
      graph.querySelectorAll('.modranth-dependencies-node').forEach((node, i) => {
        if (!near.has(tree.nodes[i]!.key)) node.classList.add(DIM)
      })
    },
  }
}
