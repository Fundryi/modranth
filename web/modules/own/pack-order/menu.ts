import type { ReadyApi } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { CHECK } from '../../shared/icons.ts'
import { entryIcon } from '../../shared/window.ts'

export interface Choice {
  label: string
  icon?: string | null
  chosen: boolean
  choose(): void
}

const GAP = 8
const NOTHING: Shape[] = [
  ['circle', { cx: '12', cy: '12', r: '9' }],
  ['path', { d: 'm5.6 5.6 12.8 12.8' }],
]

export function openChoices(api: ReadyApi, opener: HTMLElement, label: string, choices: Choice[]): () => void {
  const buttons = choices.map(({ label: text, icon: url, chosen, choose }, i) =>
    el(document, 'button', { class: 'custom-focus-indicator', attrs: { type: 'button', role: 'menuitemradio', 'aria-checked': String(chosen), tabindex: '-1' }, onClick: () => (close(), chosen || choose()) }, [
      i ? entryIcon(url) : el(document, 'span', { class: 'modranth-entry-icon' }, [icon(document, 20, NOTHING)]),
      el(document, 'span', { class: 'grow modranth-cut', text, attrs: { title: text } }),
      ...(chosen ? [icon(document, 18, CHECK)] : []),
    ]),
  )
  const menu = el(document, 'div', { class: 'modranth-order-menu', attrs: { role: 'menu', 'aria-label': label } }, buttons)

  const onKey = (event: KeyboardEvent) => {
    const at = buttons.findIndex((button) => button === document.activeElement)
    const next = { ArrowDown: (at + 1) % buttons.length, ArrowUp: at <= 0 ? buttons.length - 1 : at - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (next === undefined && event.key !== 'Escape' && event.key !== 'Tab') return
    event.preventDefault()
    event.stopPropagation()
    if (next === undefined) close()
    else buttons[next]?.focus()
  }
  const onOutside = (event: Event) => {
    if (event.target instanceof Node && !menu.contains(event.target) && !opener.contains(event.target)) close()
  }
  const stopRoute = api.onRoute(() => close())
  const stopDom = api.onDomChange(() => {
    if (!opener.isConnected) close()
  })
  let open = true
  const close = api.onDispose(() => {
    if (!open) return
    open = false
    const inside = menu.contains(document.activeElement)
    stopRoute()
    stopDom()
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('pointerdown', onOutside, true)
    document.removeEventListener('scroll', onOutside, true)
    window.removeEventListener('resize', close)
    menu.remove()
    opener.setAttribute('aria-expanded', 'false')
    if (inside && opener.isConnected) opener.focus({ preventScroll: true })
  })
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('scroll', onOutside, true)
  window.addEventListener('resize', close)
  document.body.append(menu)
  const place = opener.getBoundingClientRect()
  const below = place.bottom + GAP
  menu.style.top = `${Math.max(GAP, below + menu.offsetHeight > window.innerHeight - GAP && place.top > window.innerHeight - place.bottom ? place.top - GAP - menu.offsetHeight : below)}px`
  menu.style.left = `${Math.max(GAP, place.right - menu.offsetWidth)}px`
  opener.setAttribute('aria-expanded', 'true')
  ;(buttons[choices.findIndex(({ chosen }) => chosen)] ?? buttons[0])?.focus()
  return close
}
