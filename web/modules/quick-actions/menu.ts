import { el, icon } from '../../loader/src/ui/dom.ts'
import type { Collection } from './data.ts'
import { strings } from './strings.ts'

const BUTTON =
  'modranth-quick-actions-button relative inline-flex min-w-0 shrink-0 items-center justify-center whitespace-nowrap border-0 no-underline touch-manipulation cursor-pointer select-none transition-[background-color,color,box-shadow,filter,opacity,transform] duration-150 ease-out enabled:active:scale-[0.97] [&:not(:disabled):not([aria-disabled=true]):hover]:brightness-[--hover-brightness] [&:not(:disabled):not([aria-disabled=true]):focus-visible]:brightness-[--hover-brightness] focus-visible:outline-none [&:not(:disabled):not([aria-disabled=true]):focus-visible]:ring-4 [&:not(:disabled):not([aria-disabled=true]):focus-visible]:ring-brand-shadow bg-surface-4 text-contrast [&>svg]:text-primary h-9 gap-1.5 rounded-xl px-2.5 text-base font-semibold leading-5 [&>svg]:size-5 [&>svg]:min-h-5 [&>svg]:min-w-5 [&>svg]:shrink-0 w-9 !px-0 !rounded-full'
const PANEL = 'modranth-quick-actions-menu fixed isolate z-[9999] rounded-[14px] bg-surface-3 shadow-lg ring-1 ring-surface-5 select-none'
const ITEM =
  'flex min-h-10 z-10 w-full shrink-0 items-center gap-2 rounded-[10px] border-0 bg-transparent px-3 py-2 text-left text-base font-semibold leading-5 text-contrast no-underline cursor-pointer whitespace-nowrap hover:bg-surface-4 focus-visible:bg-surface-4 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-primary'
const HEADING = 'px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-secondary'
const LINE = 'm-0 px-3 py-2 text-sm font-normal text-secondary'

type Shapes = Parameters<typeof icon>[2]
const BOOKMARK: Shapes = [['path', { d: 'm19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }]]
const HEART: Shapes = [['path', { d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5' }]]
const CHECK: Shapes = [['path', { d: 'M20 6 9 17l-5-5' }]]
const EXTERNAL: Shapes = [['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3' }]]

const GAP = 8
const TITLE_BAR = 48

export interface MenuState {
  title: string
  phase: 'loading' | 'failed' | 'ready'
  busy: boolean
  followed: boolean | null
  collections: Array<{ collection: Collection; contains: boolean }> | null
  notes: string[]
}

export interface MenuActions {
  follow(): void
  toggle(collection: Collection): void
  openCollections(): void
  leave(): void
}

export interface Menu {
  draw(state: MenuState): void
  focus(): void
}

export function createOpener(title: string, onClick: () => void): HTMLButtonElement {
  const button = el(document, 'button', { class: BUTTON, attrs: { type: 'button', 'aria-label': strings.open(title), 'aria-haspopup': 'dialog', 'aria-expanded': 'false' } }, [icon(document, 20, BOOKMARK)])
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    onClick()
  })
  return button
}

export function createMenu(root: HTMLElement, opener: HTMLElement, title: string, actions: MenuActions): Menu {
  root.className = PANEL
  root.tabIndex = -1
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', strings.open(title))
  const arrow = el(document, 'span', { class: 'modranth-quick-actions-arrow', attrs: { 'aria-hidden': 'true' } })
  const body = el(document, 'div', { class: 'flex flex-col p-2' })
  root.append(arrow, body)
  const buttons = () => [...body.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  let wanted: string | null = null

  root.addEventListener('click', (event) => event.stopPropagation())
  root.addEventListener('keydown', (event) => {
    const all = buttons()
    const at = all.findIndex((b) => b === document.activeElement)
    if (event.key === 'Enter' || event.key === ' ') {
      if (event.repeat) event.preventDefault()
      return
    }
    if (event.key === 'Tab') {
      const leaving = event.shiftKey ? at <= 0 : at === all.length - 1
      if (!leaving) return
      event.preventDefault()
      actions.leave()
      return
    }
    const target = { ArrowDown: all[(at + 1) % all.length], ArrowUp: all.at(at < 0 ? -1 : at - 1), Home: all[0], End: all.at(-1) }[event.key]
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    target?.focus()
  })

  const item = (key: string, name: string, disabled: boolean, onClick: () => void, children: Array<Node | string>) => {
    const button = el(document, 'button', { class: ITEM, attrs: { type: 'button', 'aria-label': name, 'data-modranth-control': key }, onClick }, children)
    button.disabled = disabled
    return button
  }
  const label = (text: string) => el(document, 'span', { class: 'min-w-0 truncate', text })
  const line = (text: string) => el(document, 'p', { class: LINE, text })

  const place = () => {
    const box = opener.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = root
    const below = box.bottom + GAP + height <= innerHeight - GAP || box.top - GAP - height < TITLE_BAR
    const left = Math.max(GAP, Math.min(box.right - width, innerWidth - width - GAP))
    root.style.left = `${left}px`
    root.style.top = `${below ? Math.max(TITLE_BAR, Math.min(box.bottom + GAP, innerHeight - GAP - height)) : box.top - GAP - height}px`
    root.dataset.side = below ? 'bottom' : 'top'
    arrow.style.left = `${box.left + box.width / 2 - left}px`
  }

  const followItem = (state: MenuState, followed: boolean) => {
    const heart = icon(document, 20, HEART)
    if (followed) heart.setAttribute('fill', 'currentColor')
    return item('follow', followed ? strings.unfollowProject(state.title) : strings.followProject(state.title), state.busy, actions.follow, [heart, label(followed ? strings.unfollow : strings.follow)])
  }
  const collectionItem = (state: MenuState, { collection, contains }: { collection: Collection; contains: boolean }) => {
    const mark = el(document, 'span', { class: 'ml-auto flex size-5 shrink-0 items-center justify-center pl-2 text-brand box-content' }, contains ? [icon(document, 20, CHECK)] : [])
    const name = contains ? strings.remove(collection.name) : strings.add(collection.name)
    return item(`collection:${collection.id}`, name, state.busy, () => actions.toggle(collection), [label(collection.name), mark])
  }

  return {
    focus: () => root.focus({ preventScroll: true }),
    draw(state) {
      const active = document.activeElement
      const focused = root.contains(active)
      if (active instanceof HTMLElement && body.contains(active)) wanted = active.dataset.modranthControl ?? null
      const scrolled = body.querySelector('.modranth-quick-actions-list')?.scrollTop ?? 0

      const parts: HTMLElement[] = []
      if (state.phase === 'loading') parts.push(line(strings.loading))
      else if (state.phase === 'failed') parts.push(line(strings.projectFailed))
      else {
        if (state.followed !== null) parts.push(followItem(state, state.followed))
        if (state.collections?.length) {
          const list = el(document, 'div', { class: 'modranth-quick-actions-list flex flex-col overflow-y-auto overflow-x-hidden', attrs: { role: 'group', 'aria-label': strings.collections } }, state.collections.map((entry) => collectionItem(state, entry)))
          parts.push(el(document, 'div', { class: HEADING, text: strings.collections }), list)
        } else if (state.collections) {
          parts.push(line(strings.noCollections), item('open-collections', strings.openCollections, false, actions.openCollections, [label(strings.openCollections), icon(document, 20, EXTERNAL)]))
        }
        if (state.followed !== null && state.collections) parts.splice(1, 0, el(document, 'div', { class: 'my-1 h-px shrink-0 bg-surface-5', attrs: { role: 'separator' } }))
      }
      const notes = el(document, 'div', { attrs: { role: 'status' } }, state.notes.map(line))
      body.replaceChildren(...parts, notes)

      const list = body.querySelector('.modranth-quick-actions-list')
      if (list) list.scrollTop = scrolled
      place()
      if (!focused) return
      const same = buttons().find((b) => b.dataset.modranthControl === wanted)
      if (same) wanted = null
      ;(same ?? root).focus({ preventScroll: true })
    },
  }
}
