import type { SavedSetting } from '../../../loader/src/api.ts'

export const CARDS = ['dependencies-card', 'project-cards-modpacks', 'project-cards-tools'] as const

export type CardId = (typeof CARDS)[number]

export interface Layout {
  order: string[]
  hidden: string[]
}

export const SIDEBAR = '#sidebar-teleport-target'
export const CONTROL = 'sidebar-layout-control'

const isCard = (id: string): id is CardId => (CARDS as readonly string[]).includes(id)
const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string')

export const islandSelector = (id: string) => `${SIDEBAR}>[data-modranth-island="${id}"]`

export function parseLayout(value: unknown): Layout {
  const { order, hidden } = (value ?? {}) as Partial<Record<keyof Layout, unknown>>
  if (!isIdList(order) || !isIdList(hidden)) return { order: [], hidden: [] }
  return { order: [...new Set(order)], hidden: [...new Set(hidden)] }
}

export const savedLayout: SavedSetting = {
  module: 'sidebar-layout',
  key: 'layout',
  default: { order: [], hidden: [] } satisfies Layout,
  read(value) {
    const { order, hidden } = (value ?? {}) as Partial<Record<keyof Layout, unknown>>
    if (!isIdList(order) || !isIdList(hidden)) return null
    const layout: Layout = { order: [...new Set(order.filter(isCard))], hidden: [...new Set(hidden.filter(isCard))] }
    return { value: layout, ignored: new Set([...order, ...hidden].filter((id) => !isCard(id))).size }
  },
}

const fullOrder = (layout: Layout): string[] => [...layout.order, ...CARDS.filter((id) => !layout.order.includes(id))]

export const cardOrder = (layout: Layout): CardId[] => fullOrder(layout).filter(isCard)

function mergeVisibleOrder(order: string[], visible: string[]): string[] {
  const queue = [...visible]
  return order.map((id) => (visible.includes(id) ? (queue.shift() ?? id) : id))
}

export function moveCard(layout: Layout, present: CardId[], id: CardId, step: number): Layout {
  const moved = present.filter((other) => other !== id)
  moved.splice(present.indexOf(id) + step, 0, id)
  return { ...layout, order: mergeVisibleOrder(fullOrder(layout), moved) }
}

export function layoutCss(layout: Layout): string {
  const rules = CARDS.filter((id) => layout.hidden.includes(id)).map((id) => `${islandSelector(id)}{display:none}`)
  if (layout.order.length) {
    const cards = CARDS.map((id) => `>[data-modranth-island="${id}"]`).join()
    rules.push(`${SIDEBAR}:has(${cards}){display:flex;flex-direction:column;reading-flow:flex-visual}`)
    for (const [index, id] of [...cardOrder(layout), CONTROL].entries()) rules.push(`${islandSelector(id)}{order:${index + 1}}`)
  }
  return rules.join('\n')
}
