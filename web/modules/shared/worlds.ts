import type { ReadyApi } from '../../loader/src/api.ts'
import { el, type Shape } from '../../loader/src/ui/dom.ts'
import { likeButton } from './add.ts'
import { groups } from './backups.ts'
import { perTurn } from './turn.ts'

export interface AppWorld {
  type: 'singleplayer' | 'server'
  name: string
  path?: string
  last_played?: string
  locked?: boolean
}

export interface World extends AppWorld {
  path: string
}

export interface WorldRow {
  card: Element
  line: Element
  world: World
}

export interface WorldMenu {
  parent: Element
  before: Element
  panel: HTMLElement
  model: HTMLElement
  world: World
}

export const WORLDS_PAGE = /^\/instance\/[^/]+\/worlds\/?$/
const CARD = '.card-surface.clickable-card'
const NAME = '.text-lg.text-contrast.truncate'
const STARTING = `${CARD} button .animate-spin`
const FORMATTING = /\u00a7[0-9a-fk-orx]?/gi
const TABS = '[role=tablist]'

export const nameOf = ({ name, path }: World): string => name.replace(FORMATTING, '').trim() || path

export const worldsOf = (api: ReadyApi, id: string): World[] => (api.contentQuery<AppWorld[]>(['worlds', id]) ?? []).filter((world): world is World => world.type === 'singleplayer' && typeof world.path === 'string')

function findRows(api: ReadyApi, id: string): WorldRow[] {
  const singleplayer = api.t('label.singleplayer')
  const cards = [...document.querySelectorAll(CARD)].flatMap((card) => {
    const name = card.querySelector(NAME)
    const heading = name?.parentElement
    const line = heading?.nextElementSibling
    return line && heading?.lastElementChild?.textContent?.trim() === singleplayer ? [{ card, line, name: name?.textContent?.trim() ?? '' }] : []
  })
  const known = groups(worldsOf(api, id), nameOf)
  return [...groups(cards, ({ name }) => name)].flatMap(([name, same]) => {
    const found = known.get(name) ?? []
    return found.length === same.length ? found.flatMap((world, i) => (same[i] ? [{ card: same[i].card, line: same[i].line, world }] : [])) : []
  })
}

export const worldRows = (api: ReadyApi) => perTurn((instance: string) => findRows(api, instance))

export function findTabs(api: ReadyApi): { element: Element; isWorlds: boolean } | null {
  const label = api.t('app.instance.worlds.tabs-label')
  const element = [...document.querySelectorAll(TABS)].find((one) => one.getAttribute('aria-label') === label)
  return element ? { element, isWorlds: element.querySelector('[role=tab][aria-selected=true]')?.textContent?.trim() === api.t('app.instance.worlds.tab.worlds') } : null
}

export function findEmptyHeading(api: ReadyApi): Element | undefined {
  const heading = api.t('app.instance.worlds.no-servers-heading')
  return [...document.querySelectorAll('h2')].find((one) => one.textContent?.trim() === heading)
}

export function isPlaying(api: ReadyApi): boolean {
  const game = api.componentProvide<Partial<Record<'playing' | 'loading', { value: boolean }>>>('modrinth:InstancePageContext')
  return !!(game?.playing?.value || game?.loading?.value || document.querySelector(STARTING))
}

export function worldMenus(api: ReadyApi, rows: (instance: string) => WorldRow[]): { open(): WorldMenu[] } {
  let id: string | null = null
  let pointedAt: Element | null = null
  const menuIn = (panel: HTMLElement | null, card: Element | null): WorldMenu[] => {
    const world = id && card && rows(id).find((row) => row.card === card)?.world
    const parent = panel?.querySelector('[data-anchored-scroll-region]')
    const before = [...(parent?.children ?? [])].filter((one) => one.getAttribute('role') === 'separator').at(-1)
    const model = parent?.querySelector<HTMLElement>('[role=menuitem]:not([data-tone],[aria-disabled=true])')
    if (!world || !panel || !parent || !before?.nextElementSibling?.querySelector('[data-tone=red]') || !model) return []
    return [{ parent, before, panel, model, world }]
  }
  const onPoint = ({ target }: Event) => {
    pointedAt = target instanceof Element ? target.closest(CARD) : null
  }
  const arrive = () => {
    const { path, params } = api.route()
    const next = WORLDS_PAGE.test(path) ? (params.id ?? null) : null
    if (next === id) return
    id = next
    pointedAt = null
    document[next ? 'addEventListener' : 'removeEventListener']('contextmenu', onPoint, true)
  }
  api.onRoute(arrive)
  arrive()
  api.onDispose(() => {
    id = null
    document.removeEventListener('contextmenu', onPoint, true)
  })
  return {
    open() {
      if (!id) return []
      const trigger = document.querySelector(`${CARD} button[aria-haspopup=menu][aria-expanded=true]`)
      return [
        ...(trigger ? menuIn(document.getElementById(trigger.getAttribute('aria-controls') ?? ''), trigger.closest(CARD)) : []),
        ...(pointedAt ? menuIn(document.querySelector('[role=menu][id^=context-menu-]'), pointedAt) : []),
      ]
    },
  }
}

export function menuEntry(api: ReadyApi, { panel, model }: WorldMenu, shapes: Shape[], label: string, blocked: string | null, act: () => void, onUnmount: (fn: () => void) => void): HTMLElement {
  const item = likeButton(model, shapes, label, () => {
    if (blocked) return
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    api.after(0, act)
  })
  if (blocked) {
    item.setAttribute('aria-disabled', 'true')
    api.tooltip(item, blocked, onUnmount)
  }
  return el(document, 'div', { class: model.parentElement?.className ?? '' }, [item])
}
