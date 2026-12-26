import { describe } from './data.ts'
import type { Entry, EntryView, Names } from './data.ts'
import { icon } from './icons.ts'
import { strings, timeAgo } from './strings.ts'

const frame =
  'relative inline-flex min-w-0 shrink-0 items-center justify-center whitespace-nowrap border-0 no-underline touch-manipulation cursor-pointer select-none transition-[background-color,color,box-shadow,filter,opacity,transform] duration-150 ease-out enabled:active:scale-[0.97] [&:not(:disabled):not([aria-disabled=true]):hover]:brightness-[--hover-brightness] [&:not(:disabled):not([aria-disabled=true]):focus-visible]:brightness-[--hover-brightness] focus-visible:outline-none [&:not(:disabled):not([aria-disabled=true]):focus-visible]:ring-4 [&:not(:disabled):not([aria-disabled=true]):focus-visible]:ring-brand-shadow disabled:cursor-not-allowed disabled:opacity-50'
const quiet =
  'modranth-notifications-quiet bg-transparent [&>svg]:text-inherit [&:not(:disabled):not([aria-disabled=true]):hover]:bg-surface-4 [&:not(:disabled):not([aria-disabled=true]):focus-visible]:bg-surface-4'
const base = 'modranth-notifications-base bg-surface-4 text-contrast [&>svg]:text-primary'
const xs = 'h-7 gap-1 rounded-lg px-1.5 text-sm font-semibold leading-5 [&>svg]:size-4 [&>svg]:min-h-4 [&>svg]:min-w-4 [&>svg]:shrink-0'
const md = 'h-9 gap-1.5 rounded-xl px-2.5 text-base font-semibold leading-5 [&>svg]:size-5 [&>svg]:min-h-5 [&>svg]:min-w-5 [&>svg]:shrink-0'

export interface EntryStatus {
  busy: boolean
  failed: boolean
}

interface InboxState {
  phase: 'loading' | 'failed' | 'list'
  stale: boolean
  busy: boolean
  failed: boolean
  entries: Entry[]
  hidden: number
  names: Names
  status: ReadonlyMap<string, EntryStatus>
}

interface InboxActions {
  open(view: EntryView): void
  markRead(entry: Entry): void
  markAllRead(): void
  answer(): void
  retry(): void
  showMore(): void
  leave(): void
}

export interface Inbox {
  panel: HTMLElement
  draw(state: InboxState): void
  place(opener: HTMLElement): void
}

function el(tag: keyof HTMLElementTagNameMap, className: string, ...children: Array<string | Node>): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

function button(control: string, className: string, run: () => void, disabled: boolean, ...children: Array<string | Node>): HTMLButtonElement {
  const node = el('button', className, ...children) as HTMLButtonElement
  node.type = 'button'
  node.disabled = disabled
  node.dataset.modranthControl = control
  node.addEventListener('click', run)
  return node
}

function errorLine(text: string, inset: string): HTMLElement {
  const line = el('p', `m-0 text-sm text-red ${inset}`, text)
  line.setAttribute('role', 'alert')
  return line
}

export function createBell(onClick: () => void): { button: HTMLButtonElement; setCount(count: number): void } {
  const node = button('bell', `${frame} ${quiet} ${md} w-9 !px-0 !rounded-full`, onClick, false, icon('bell', ''))
  node.setAttribute('aria-haspopup', 'dialog')
  node.setAttribute('aria-expanded', 'false')
  return {
    button: node,
    setCount(count) {
      node.setAttribute('aria-label', strings.bell({ count }))
      node.querySelector('.modranth-notifications-count')?.remove()
      if (count) node.append(el('span', 'modranth-notifications-count bg-brand font-bold', count > 99 ? '99+' : String(count)))
    },
  }
}

function drawImage(view: EntryView): HTMLElement {
  const box = el('span', 'relative shrink-0')
  const blank = () => el('span', 'modranth-notifications-image', icon(view.icon, 'size-5 text-secondary'))
  if (!view.image) {
    box.append(blank())
    return box
  }
  const image = el('img', `modranth-notifications-image${view.round ? ' rounded-full' : ''}`) as HTMLImageElement
  image.alt = ''
  image.src = view.image
  const mark = el('span', `modranth-notifications-mark modranth-notifications-${view.tone}`, icon(view.icon, 'size-4'))
  image.addEventListener('error', () => box.replaceChildren(blank()))
  box.append(image, mark)
  return box
}

function drawEntry(entry: Entry, state: InboxState, actions: InboxActions): HTMLElement {
  const view = describe(entry, state.names)
  const status = state.status.get(entry.key)
  const disabled = state.busy || !!status?.busy
  const control = (name: string) => `${entry.key}:${name}`
  const small = `${frame} ${quiet} ${xs}`

  const texts = el('span', 'flex min-w-0 flex-1 flex-col gap-1', el('span', 'modranth-notifications-title break-words font-semibold text-contrast', view.title))
  if (view.text) texts.append(el('span', 'break-words line-clamp-3 font-normal text-primary', view.text))
  const row = el('div', 'modranth-notifications-entry flex flex-col gap-1 rounded-xl bg-surface-4 p-2')
  row.setAttribute('role', 'listitem')
  row.append(button(control('open'), 'modranth-notifications-open flex w-full items-start gap-3 text-left text-sm', () => actions.open(view), false, drawImage(view), texts))

  const footer = el('div', 'modranth-notifications-footer flex flex-wrap items-center gap-1')
  const time = el('time', 'mr-auto font-normal text-secondary', timeAgo(entry.items[0]!.created)) as HTMLTimeElement
  time.dateTime = entry.items[0]!.created
  footer.append(time)
  if (view.answerable) {
    footer.classList.add('modranth-notifications-answerable')
    footer.append(button(control('answer'), small, actions.answer, disabled, strings.answerOnWebsite, icon('external', '')))
  }
  footer.append(button(control('read'), small, () => actions.markRead(entry), disabled, strings.markRead({ count: entry.items.length })))
  row.append(footer)
  if (status?.failed) row.append(errorLine(strings.markReadFailed, 'modranth-notifications-footer'))
  return row
}

export function createInbox(root: HTMLElement, actions: InboxActions): Inbox {
  root.className = 'modranth-notifications-popover isolate z-[100000] overflow-visible v-popper--theme-dropdown'
  const panel = el('div', 'modranth-notifications-panel flex flex-col gap-2')
  panel.tabIndex = -1
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', strings.heading)
  const arrow = el('div', 'tooltip-arrow modranth-notifications-arrow pointer-events-none absolute z-10 size-2 border-b border-r border-0 border-surface-5 bg-surface-3')
  root.append(el('div', 'relative overflow-visible v-popper__inner text-sm font-medium text-contrast', panel, arrow))

  let wanted: { control: string; row: number } | null = null
  const rows = () => [...panel.querySelectorAll('.modranth-notifications-entry')]

  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return
    const controls = [...panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const edge = event.shiftKey ? controls[0] : controls.at(-1)
    if (edge && document.activeElement !== edge && !(event.shiftKey && document.activeElement === panel)) return
    event.preventDefault()
    actions.leave()
  })

  const restoreFocus = () => {
    if (!wanted) return panel.focus()
    const { control, row } = wanted
    const same = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.dataset.modranthControl === control)
    if (same?.disabled) return panel.focus()
    const near = rows()
    const target = same ?? near[Math.min(row, near.length - 1)]?.querySelector('button') ?? panel
    wanted = null
    target.focus()
  }

  return {
    panel,
    draw(state) {
      const active = document.activeElement
      const focused = panel.contains(active)
      if (focused && active instanceof HTMLElement && active.dataset.modranthControl) wanted = { control: active.dataset.modranthControl, row: Math.max(0, rows().findIndex((r) => r.contains(active))) }
      const scrolled = panel.querySelector('.modranth-notifications-list')?.scrollTop ?? 0

      const header = el('div', 'modranth-notifications-header flex items-center justify-between gap-2 px-1', el('span', 'text-base font-semibold text-contrast', strings.heading))
      const parts: HTMLElement[] = [header]
      const retry = () => button('retry', `${frame} ${base} ${xs}`, actions.retry, false, strings.tryAgain)
      const message = (text: string) => el('p', 'm-0 px-1 py-4 text-center font-normal text-secondary', text)

      if (state.phase === 'loading') parts.push(message(strings.loading))
      else if (state.phase === 'failed') {
        const box = el('div', 'flex flex-col items-center gap-2 px-1 py-4 font-normal text-secondary', strings.loadFailed, retry())
        box.setAttribute('role', 'alert')
        parts.push(box)
      } else {
        const busy = state.busy || [...state.status.values()].some((s) => s.busy)
        if (state.entries.length) header.append(button('all', `${frame} ${quiet} ${xs}`, actions.markAllRead, busy, strings.markAllRead))
        if (state.failed) parts.push(errorLine(strings.markAllReadFailed, 'px-1'))
        if (state.stale) parts.push(el('div', 'flex items-center justify-between gap-2 px-1 font-normal text-secondary', strings.refreshFailed, retry()))
        if (!state.entries.length) parts.push(message(strings.empty))
        else {
          const list = el('div', 'modranth-notifications-list flex flex-col gap-2 overflow-y-auto', ...state.entries.map((entry) => drawEntry(entry, state, actions)))
          list.setAttribute('role', 'list')
          if (state.hidden) list.append(button('more', `${frame} ${base} ${xs}`, actions.showMore, false, strings.showMore({ count: state.hidden })))
          parts.push(list)
        }
      }
      panel.replaceChildren(...parts)
      const list = panel.querySelector('.modranth-notifications-list')
      if (list) list.scrollTop = scrolled
      if (focused) restoreFocus()
    },
    place(opener) {
      const at = opener.getBoundingClientRect()
      const centre = at.left + at.width / 2
      const left = Math.max(8, Math.min(centre - root.offsetWidth / 2, window.innerWidth - root.offsetWidth - 8))
      const next = { left: `${left}px`, top: `${at.bottom + 8}px` }
      if (root.style.left !== next.left) root.style.left = next.left
      if (root.style.top !== next.top) root.style.top = next.top
      const arrowLeft = `${centre - left - 5}px`
      if (arrow.style.left !== arrowLeft) arrow.style.left = arrowLeft
    },
  }
}
