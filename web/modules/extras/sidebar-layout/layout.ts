import type { SavedSetting } from '../../../loader/src/api.ts'

export const APP_TITLES = {
  compatibility: ['project.about.compatibility.title', 'project.about.compatibility.game-versions'],
  server: ['project.about.server.title'],
  links: ['project.about.links.title'],
  tags: ['project.about.tags.title'],
  creators: ['project.about.creators.title'],
  details: ['label.details'],
} as const

export type AppCard = keyof typeof APP_TITLES

export const CARDS = ['compatibility', 'server', 'dependencies-card', 'links', 'tags', 'creators', 'details', 'project-cards-modpacks', 'project-cards-tools'] as const

export type CardId = (typeof CARDS)[number]

export interface Layout {
  order: string[]
  hidden: string[]
}

export const SIDEBAR = '#sidebar-teleport-target'
export const CONTROL = 'sidebar-layout-control'
export const MARK = 'data-modranth-sidebar-card'

export const isAppCard = (id: string): id is AppCard => Object.hasOwn(APP_TITLES, id)
export const isCard = (id: string): id is CardId => (CARDS as readonly string[]).includes(id)
const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string')

const attribute = (id: string) => `[${isAppCard(id) ? MARK : 'data-modranth-island'}="${id}"]`
const child = (id: string) => `>${attribute(id)}`
export const cardSelector = (id: string) => SIDEBAR + child(id)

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

function fullOrder({ order }: Layout): string[] {
  if (!order.length) return [...CARDS]
  const unplaced = CARDS.filter((id) => !order.includes(id))
  return [...unplaced.filter(isAppCard), ...order, ...unplaced.filter((id) => !isAppCard(id))]
}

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
  const order = cardOrder(layout)
  const shown = order.filter((id) => !layout.hidden.includes(id))
  const rules = order.filter((id) => layout.hidden.includes(id)).map((id) => `${cardSelector(id)}{display:none}`)
  if (layout.order.length) {
    rules.push(`${SIDEBAR}:has(${CARDS.map(child).join()}){display:flex;flex-direction:column;reading-flow:flex-visual}`)
    for (const [index, id] of [...order, CONTROL].entries()) rules.push(`${cardSelector(id)}{order:${index + 1}}`)
    for (const id of CARDS.filter(isAppCard)) rules.push(`${cardSelector(id)}~:not([${MARK}],[data-modranth-island]){order:${order.indexOf(id) + 1}}`)
  }
  if (rules.length) {
    const lined = ':is(.project-sidebar-section,.modranth-sidebar-layout-redesign)'
    const line = '{border-top:1px solid var(--surface-5)}'
    const card = `:is([${MARK}],[data-modranth-island])${lined}`
    rules.push(`${SIDEBAR}>${card}{border-top:0}`)
    if (!layout.order.length) rules.push(`${SIDEBAR}>:is(${shown.map(attribute).join()})~${card}${line}`)
    else for (const [index, id] of [...shown, CONTROL].entries()) if (index) rules.push(`${SIDEBAR}:has(${shown.slice(0, index).map(child).join()})${child(id)}${lined}${line}`)
  }
  return rules.join('\n')
}
