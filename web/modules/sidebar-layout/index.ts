import type { ModuleCode } from '../../loader/src/api.ts'
import { el, icon } from '../../loader/src/ui/dom.ts'
import type { FeatureApi } from '../shared/features/contract.ts'
import { featureApi } from './host.ts'
import { CARDS, cardOrder, CONTROL, islandSelector, layoutCss, moveCard, parseLayout, SIDEBAR, type CardId, type Layout } from './layout.ts'
import { cardNames, strings } from './strings.ts'

type Shapes = Parameters<typeof icon>[2]

const PAGE_TITLE = 'h1.text-2xl.font-semibold'
const SECTIONS = ['project-sidebar-section', 'project-sidebar-section-legacy'].map((name) => `${SIDEBAR}>.${name}:not([data-modranth-island])`).join()
const PAGE_BACKGROUND = '#background-teleport-target>:not([data-modranth-island])'
const RECHECK_MS = 1000
const STORE_KEY = 'layout'
const ACTION = 'data-modranth-sidebar-layout-action'

const ICONS = {
  up: [['path', { d: 'm18 15-6-6-6 6' }]],
  down: [['path', { d: 'm6 9 6 6 6-6' }]],
  hide: [
    ['path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z' }],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  show: [['path', { d: 'M9.9 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.4 3.3M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20' }]],
} satisfies Record<string, Shapes>

const BUTTON =
  'modranth-sidebar-layout-button custom-focus-indicator inline-flex shrink-0 items-center justify-center whitespace-nowrap border-0 cursor-pointer select-none [&:not(:disabled):not([aria-disabled=true]):hover]:brightness-[--hover-brightness] focus-visible:outline-none bg-surface-4 text-contrast h-8 rounded-[10px] text-sm font-semibold leading-5'

let facts: () => Record<string, unknown> = () => ({})

function start(app: FeatureApi): void {
  const style = el(document, 'style', { attrs: { 'data-modranth-sidebar-layout': '' } })
  let layout: Layout = parseLayout(app.stored(STORE_KEY))
  let editing = false
  let drawn = ''
  let body: HTMLElement | null = null
  let status: HTMLElement | null = null
  let page = app.route().params.id
  let staleTitle: string | null = null
  let missingReported = false
  let stopRecheck: (() => void) | null = null

  const applyStyle = () => {
    style.textContent = layoutCss(layout)
  }
  const save = (next: Layout) => {
    layout = next
    app.store(STORE_KEY, next.order.length || next.hidden.length ? next : null)
    applyStyle()
  }
  const onProjectPage = () => app.route().path.startsWith('/project/')
  const present = () => cardOrder(layout).filter((id) => document.querySelector(islandSelector(id)))
  const hiddenCards = () => cardOrder(layout).filter((id) => layout.hidden.includes(id))
  const control = () => document.querySelector<HTMLElement>(islandSelector(CONTROL))
  const pageTitle = () => document.querySelector(PAGE_TITLE)?.textContent ?? null

  const focusAction = (action: string) => {
    const target = body?.querySelector<HTMLElement>(`[${ACTION}="${action}"]`) ?? body?.querySelector<HTMLElement>(`[${ACTION}="done"]`)
    target?.focus()
  }
  const change = (next: Layout, action: string, message: string) => {
    save(next)
    draw()
    focusAction(action)
    if (status) status.textContent = message
  }
  const setEditing = (on: boolean) => {
    editing = on
    draw()
    if (on) body?.focus()
    else focusAction('edit')
  }

  const iconButton = (card: CardId, action: 'up' | 'down' | 'hide' | 'show', label: string, run: () => void, enabled = true) => {
    const shape = icon(document, 16, ICONS[action])
    return el(
      document,
      'button',
      {
        class: `${BUTTON} w-8 !px-0`,
        attrs: { type: 'button', title: label, 'aria-label': strings.named(label, cardNames[card]), 'aria-disabled': String(!enabled), [ACTION]: `${action === 'show' ? 'hide' : action}:${card}` },
        onClick: () => {
          if (enabled) run()
        },
      },
      [shape],
    )
  }
  const textButton = (action: string, label: string, run: () => void) => el(document, 'button', { class: `${BUTTON} px-3`, text: label, attrs: { type: 'button', [ACTION]: action }, onClick: run })

  const row = (card: CardId, here: CardId[]) => {
    const name = cardNames[card]
    const isHidden = layout.hidden.includes(card)
    const index = here.indexOf(card)
    const move = (step: number, action: string) => () => change(moveCard(layout, here, card, step), `${action}:${card}`, strings.moved(name, index + step + 1, here.length))
    const toggle = () => {
      const hidden = isHidden ? layout.hidden.filter((id) => id !== card) : [...layout.hidden, card]
      change({ ...layout, hidden }, `hide:${card}`, isHidden ? strings.nowShown(name) : strings.nowHidden(name))
    }
    const label = el(document, 'div', { class: 'flex min-w-0 flex-1 flex-col' }, [el(document, 'span', { class: `truncate ${isHidden ? 'text-secondary' : 'text-primary'}`, text: name })])
    if (isHidden) label.append(el(document, 'span', { class: 'text-sm font-normal text-secondary', text: index < 0 ? strings.hiddenElsewhere : strings.hidden }))
    return el(document, 'li', { class: 'flex items-center gap-2 font-semibold' }, [
      label,
      ...(index < 0 ? [] : [iconButton(card, 'up', strings.moveUp, move(-1, 'up'), index > 0), iconButton(card, 'down', strings.moveDown, move(1, 'down'), index < here.length - 1)]),
      iconButton(card, isHidden ? 'show' : 'hide', isHidden ? strings.show : strings.hide, toggle),
    ])
  }

  const editor = (): HTMLElement[] => {
    const heading = document.querySelector(SECTIONS)?.parentElement?.querySelector(':scope>:not([data-modranth-island])>:is(h2,h3)')
    const here = present()
    const elsewhere = hiddenCards().filter((id) => !here.includes(id))
    return [
      el(document, heading?.localName === 'h3' ? 'h3' : 'h2', { class: heading?.className ?? 'm-0 text-lg font-semibold leading-none text-contrast', text: strings.edit }),
      el(document, 'p', { class: 'm-0 text-sm text-secondary', text: strings.hint }),
      el(document, 'ul', { class: 'm-0 flex list-none flex-col gap-2 p-0' }, [...here, ...elsewhere].map((card) => row(card, here))),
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
    const last = [...document.querySelectorAll(SECTIONS), ...CARDS.flatMap((id) => document.querySelector(islandSelector(id)) ?? [])]
    if (element && last.some((e) => element.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)) keepFocus(() => element.parentElement?.append(element))
  }
  const sectionsMissing = () => {
    if (missingReported || !onProjectPage() || document.querySelector(SECTIONS)) return false
    const title = pageTitle()
    return !!document.querySelector(PAGE_BACKGROUND) || (title !== null && title !== staleTitle)
  }
  const checkSections = () => {
    if (stopRecheck || !sectionsMissing()) return
    stopRecheck = app.after(RECHECK_MS, () => {
      stopRecheck = null
      if (!sectionsMissing()) return
      missingReported = true
      app.report('no app section found in the project sidebar')
    })
  }

  applyStyle()
  document.head.append(style)
  app.onDispose(() => style.remove())

  const island = app.island({
    id: CONTROL,
    key: () => String(!!document.querySelector(`${SIDEBAR}>.project-sidebar-section`)),
    place() {
      const parent = onProjectPage() ? document.querySelector(SECTIONS)?.parentElement : null
      const count = parent ? present().length : 0
      return parent && count && (editing || count > 1 || hiddenCards().length) ? { parent } : null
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

  app.onDomChange(() => {
    checkSections()
    keepLast()
    if (body && drawn !== signature()) keepFocus(draw)
  })
  app.onRoute((route) => {
    if (route.params.id === page) return
    page = route.params.id
    staleTitle = pageTitle()
    missingReported = false
    stopRecheck?.()
    stopRecheck = null
    if (!editing) return
    editing = false
    island.refresh()
  })
  checkSections()

  facts = () => ({ cards: present().length, hidden: hiddenCards().length, ordered: layout.order.length > 0, controls: document.querySelectorAll(islandSelector(CONTROL)).length, editing, missingReported })
}

const code: ModuleCode = {
  sidebar: {
    ready: (api) => start(featureApi(api)),
    snapshot: () => facts(),
  },
}

export default code
