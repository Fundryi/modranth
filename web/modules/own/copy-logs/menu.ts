import type { ReadyApi } from '../../../loader/src/api.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { CHECK } from '../../shared/icons.ts'
import { strings } from './strings.ts'

const GAP = 8
const SHOWN_MS = 1000

export function openMenu(api: ReadyApi, opener: HTMLElement, label: string, entries: Array<{ label: string; copy(): Promise<boolean> }>): () => void {
  let stopTimer = () => {}
  const status = el(document, 'span', { class: 'sr-only', attrs: { role: 'status' } })
  const buttons = entries.map(({ label: text, copy }) => {
    const button: HTMLButtonElement = el(document, 'button', { text, attrs: { type: 'button', role: 'menuitem', tabindex: '-1' }, onClick: () => void choose() })
    const choose = async () => {
      const copied = await copy()
      const answer = copied ? strings.copied : strings.notCopied
      status.textContent = answer
      button.replaceChildren(...(copied ? [icon(document, 16, CHECK)] : []), answer)
      stopTimer()
      stopTimer = api.after(SHOWN_MS, close)
    }
    return button
  })
  const menu = el(document, 'div', { class: 'modranth-copy-menu', attrs: { role: 'menu', 'aria-label': label } }, buttons)
  const root = el(document, 'div', {}, [menu, status])

  const onKey = (event: KeyboardEvent) => {
    const at = buttons.findIndex((button) => button === document.activeElement)
    const next = { ArrowDown: (at + 1) % buttons.length, ArrowUp: at <= 0 ? buttons.length - 1 : at - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (next === undefined && event.key !== 'Escape' && event.key !== 'Tab') return
    event.preventDefault()
    event.stopPropagation()
    if (next === undefined) close()
    else buttons[next]?.focus()
  }
  const onPointer = (event: Event) => {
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
    stopTimer()
    stopRoute()
    stopDom()
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('pointerdown', onPointer, true)
    document.removeEventListener('scroll', onPointer, true)
    window.removeEventListener('resize', close)
    root.remove()
    opener.setAttribute('aria-expanded', 'false')
    if (inside && opener.isConnected) opener.focus({ preventScroll: true })
  })
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('pointerdown', onPointer, true)
  document.addEventListener('scroll', onPointer, true)
  window.addEventListener('resize', close)
  document.body.append(root)
  const place = opener.getBoundingClientRect()
  menu.style.top = `${place.bottom + GAP}px`
  menu.style.left = `${Math.max(GAP, place.right - menu.offsetWidth)}px`
  opener.setAttribute('aria-expanded', 'true')
  buttons[0]?.focus({ preventScroll: true })
  return close
}
