import type { ModuleCode, ReadyApi } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { PAGE_TITLE } from '../../shared/project-title.ts'
import { sidebarViewport } from '../../shared/sidebar-fade.ts'
import { perTurn } from '../../shared/turn.ts'
import { APP_TITLES, CARDS, cardOrder, cardSelector, CONTROL, isAppCard, isCard, layoutCss, MARK, moveCard, parseLayout, savedLayout, SIDEBAR, type AppCard, type CardId, type Layout } from './layout.ts'
import { cardNames, strings } from './strings.ts'

const SECTIONS = ['project-sidebar-section', 'project-sidebar-section-legacy'].map((name) => `${SIDEBAR}>.${name}:not([data-modranth-island])`).join()
const PAGE_BACKGROUND = '#background-teleport-target>:not([data-modranth-island])'
const APP_CARDS = CARDS.filter(isAppCard).reverse()
const MOVABLE = [SECTIONS, ...CARDS.filter((id) => !isAppCard(id)).map(cardSelector)].join()
const STORE_KEY = savedLayout.key
const ACTION = 'data-modranth-sidebar-layout-action'

const ICONS = {
  up: [['path', { d: 'm18 15-6-6-6 6' }]],
  down: [['path', { d: 'm6 9 6 6 6-6' }]],
  hide: [
    ['path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z' }],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  show: [['path', { d: 'M9.9 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.4 3.3M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20' }]],
} satisfies Record<string, Shape[]>

const BUTTON =
  'modranth-sidebar-layout-button custom-focus-indicator inline-flex shrink-0 items-center justify-center whitespace-nowrap border-0 cursor-pointer select-none [&:not(:disabled):not([aria-disabled=true]):hover]:brightness-[--hover-brightness] focus-visible:outline-none bg-surface-4 text-contrast h-8 rounded-[10px] text-sm font-semibold leading-5'

let facts: () => Record<string, unknown> = () => ({})

function start(api: ReadyApi): void {
  let removeStyle: (() => void) | null = null
  let layout: Layout = parseLayout(api.stored(STORE_KEY))
  let editing = false
  let drawn = ''
  let body: HTMLElement | null = null
  let status: HTMLElement | null = null
  let page = api.route().params.id

  const applyStyle = () => {
    removeStyle?.()
    const css = layoutCss(layout)
    removeStyle = css ? api.addStyle(css) : null
  }
  const save = (next: Layout) => {
    layout = next
    api.store(STORE_KEY, next.order.length || next.hidden.length ? next : null)
    applyStyle()
  }
  const onProjectPage = () => api.route().path.startsWith('/project/')
  const sections = perTurn((_: void) => {
    const found = new Map<AppCard, Element>()
    for (const section of [...document.querySelectorAll(SECTIONS)].reverse()) {
      const title = section.querySelector('h2,h3')?.textContent?.trim()
      const id = APP_CARDS.find((card) => !found.has(card) && APP_TITLES[card].some((text) => api.t(text) === title))
      if (id) found.set(id, section)
    }
    return found
  })
  const present = () => {
    const here = [...(document.querySelector(SIDEBAR)?.children ?? [])].map((e) => e.getAttribute(MARK) ?? e.getAttribute('data-modranth-island') ?? '').filter(isCard)
    return layout.order.length ? cardOrder(layout).filter((id) => here.includes(id)) : here
  }
  const nameOf = (card: CardId) => (isAppCard(card) ? api.t(APP_TITLES[card][0]) : cardNames[card])
  const control = () => document.querySelector<HTMLElement>(cardSelector(CONTROL))

  const focusAction = (action: string) => {
    const target = body?.querySelector<HTMLElement>(`[${ACTION}="${action}"]`) ?? body?.querySelector<HTMLElement>(`[${ACTION}="done"]`)
    target?.focus()
  }
  const change = (next: Layout, action: string, message: string) => {
    const top = body?.getBoundingClientRect().top ?? 0
    save(next)
    draw()
    const viewport = sidebarViewport()
    if (viewport && body) viewport.scrollTop += body.getBoundingClientRect().top - top
    focusAction(action)
    if (status) status.textContent = message
  }
  const setEditing = (on: boolean) => {
    editing = on
    draw()
    if (!on) return focusAction('edit')
    body?.focus({ preventScroll: true })
    const viewport = sidebarViewport()
    if (viewport) viewport.scrollTop = viewport.scrollHeight
  }

  const iconButton = (card: CardId, action: keyof typeof ICONS, run: () => void, enabled = true) => {
    const shape = icon(document, 16, ICONS[action])
    const text = ({ up: 'moveUp', down: 'moveDown', hide: 'hide', show: 'show' } as const)[action]
    return el(
      document,
      'button',
      {
        class: `${BUTTON} w-8 !px-0`,
        attrs: { type: 'button', title: strings[text], 'aria-label': strings[`${text}Card`]({ card: nameOf(card) }), 'aria-disabled': String(!enabled), [ACTION]: `${action === 'show' ? 'hide' : action}:${card}` },
        onClick: () => {
          if (enabled) run()
        },
      },
      [shape],
    )
  }
  const textButton = (action: string, label: string, run: () => void) => el(document, 'button', { class: `${BUTTON} px-3`, text: label, attrs: { type: 'button', [ACTION]: action }, onClick: run })

  const row = (card: CardId, here: CardId[]) => {
    const name = nameOf(card)
    const isHidden = layout.hidden.includes(card)
    const index = here.indexOf(card)
    const move = (step: number, action: string) => () => change(moveCard(layout, here, card, step), `${action}:${card}`, strings.moved({ card: name, position: index + step + 1, count: here.length }))
    const toggle = () => {
      const hidden = isHidden ? layout.hidden.filter((id) => id !== card) : [...layout.hidden, card]
      change({ ...layout, hidden }, `hide:${card}`, isHidden ? strings.nowShown({ card: name }) : strings.nowHidden({ card: name }))
    }
    const label = el(document, 'div', { class: 'flex min-w-0 flex-1 flex-col' }, [el(document, 'span', { class: `truncate ${isHidden ? 'text-secondary' : 'text-primary'}`, text: name })])
    if (isHidden) label.append(el(document, 'span', { class: 'text-sm font-normal text-secondary', text: strings.hidden }))
    return el(document, 'li', { class: 'flex items-center gap-2 font-semibold' }, [
      label,
      iconButton(card, 'up', move(-1, 'up'), index > 0),
      iconButton(card, 'down', move(1, 'down'), index < here.length - 1),
      iconButton(card, isHidden ? 'show' : 'hide', toggle),
    ])
  }

  const editor = (): HTMLElement[] => {
    const heading = document.querySelector(SECTIONS)?.parentElement?.querySelector(':scope>:not([data-modranth-island])>:is(h2,h3)')
    const here = present()
    return [
      el(document, heading?.localName === 'h3' ? 'h3' : 'h2', { class: heading?.className ?? 'm-0 text-lg font-semibold leading-none text-contrast', text: strings.edit }),
      el(document, 'p', { class: 'm-0 text-sm text-secondary', text: strings.hint }),
      el(document, 'ul', { class: 'm-0 flex list-none flex-col gap-2 p-0' }, here.map((card) => row(card, here))),
      el(document, 'div', { class: 'flex gap-2' }, [
        textButton('done', strings.done, () => setEditing(false)),
        textButton('reset', strings.reset, () => change({ order: [], hidden: [] }, 'reset', strings.wasReset)),
      ]),
    ]
  }
  const opener = () =>
    el(document, 'button', { class: 'w-fit border-0 bg-transparent p-0 cursor-pointer text-sm font-semibold text-secondary hover:underline', text: strings.edit, attrs: { type: 'button', [ACTION]: 'edit' }, onClick: () => setEditing(true) })

  const signature = () => JSON.stringify([editing, present(), layout])
  const draw = () => {
    if (!body) return
    drawn = signature()
    body.replaceChildren(...(editing ? editor() : [opener()]))
  }

  const keepFocus = (run: () => void) => {
    const focused = document.activeElement
    const inside = !!focused && !!control()?.contains(focused)
    const action = focused?.getAttribute(ACTION)
    run()
    if (!inside) return
    if (action) focusAction(action)
    else body?.focus({ preventScroll: true })
  }
  const keepLast = () => {
    const element = control()
    if (!element) return
    if ([...document.querySelectorAll(MOVABLE)].some((e) => element.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)) keepFocus(() => element.parentElement?.append(element))
  }

  applyStyle()
  for (const id of APP_CARDS) api.markAttribute(() => [sections().get(id) ?? []].flat(), MARK, id, /^\/project\//)

  const island = api.island({
    id: CONTROL,
    key: () => String(!!document.querySelector(`${SIDEBAR}>.project-sidebar-section`)),
    place() {
      if (!onProjectPage()) return null
      const parent = document.querySelector(SECTIONS)?.parentElement
      if (!parent) return document.querySelector(`${PAGE_TITLE},${PAGE_BACKGROUND}`) ? { missing: 'no app section found in the project sidebar' } : null
      const here = present()
      if (!here.length) return { missing: 'no known card found in the project sidebar' }
      return editing || here.length > 1 || layout.hidden.includes(here[0]!) ? { parent } : null
    },
    render(element, onUnmount) {
      const redesigned = !!document.querySelector(`${SIDEBAR}>.project-sidebar-section`)
      element.className = `modranth-sidebar-layout-control${redesigned ? ' modranth-sidebar-layout-redesign' : ''}`
      element.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !editing || event.defaultPrevented) return
        event.preventDefault()
        event.stopPropagation()
        setEditing(false)
      })
      body = el(document, 'div', { class: 'modranth-sidebar-layout-group flex flex-col gap-3', attrs: { role: 'group', 'aria-label': strings.edit, tabindex: '-1' } })
      status = el(document, 'span', { class: 'sr-only', attrs: { role: 'status', 'aria-live': 'polite' } })
      element.append(body, status)
      draw()
      onUnmount(() => {
        editing = false
        body = null
        status = null
      })
    },
  })

  api.onStored(STORE_KEY, () => {
    layout = parseLayout(api.stored(STORE_KEY))
    applyStyle()
    draw()
    island.refresh()
  })
  api.onDomChange(() => {
    keepLast()
    if (body && drawn !== signature()) keepFocus(draw)
  })
  api.onRoute((route) => {
    if (route.params.id === page) return
    page = route.params.id
    if (!editing) return
    editing = false
    island.refresh()
  })

  facts = () => ({ cards: present().length, hidden: layout.hidden.filter(isCard).length, ordered: layout.order.length > 0, controls: document.querySelectorAll(cardSelector(CONTROL)).length, editing })
}

const code: ModuleCode = {
  sidebar: {
    ready: start,
    snapshot: () => facts(),
  },
}

export default code
