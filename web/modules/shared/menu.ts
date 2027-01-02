import type { ReadyApi } from '../../loader/src/api.ts'

const GAP = 8

export function jumpByLetter(panel: HTMLElement, onUnmount: (fn: () => void) => void): void {
  const onKey = (event: KeyboardEvent) => {
    const { key, ctrlKey, metaKey, altKey } = event
    if (key.length !== 1 || key === ' ' || ctrlKey || metaKey || altKey) return
    event.stopImmediatePropagation()
    const items = [...panel.querySelectorAll<HTMLElement>('[role=menuitem]')]
    const next = items.findIndex((item) => item === document.activeElement) + 1
    const letter = key.toLocaleLowerCase()
    ;[...items.slice(next), ...items.slice(0, next)].find((item) => item.textContent?.trim().toLocaleLowerCase().startsWith(letter))?.focus()
  }
  panel.addEventListener('keydown', onKey, true)
  onUnmount(() => panel.removeEventListener('keydown', onKey, true))
}

export function showMenu(api: ReadyApi, opener: HTMLElement, menu: HTMLElement, buttons: HTMLElement[], { root = menu, mayOpenAbove = false, onClose = () => {} }: { root?: HTMLElement; mayOpenAbove?: boolean; onClose?(): void } = {}): () => void {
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
    onClose()
    stopRoute()
    stopDom()
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('pointerdown', onOutside, true)
    document.removeEventListener('scroll', onOutside, true)
    window.removeEventListener('resize', close)
    root.remove()
    opener.setAttribute('aria-expanded', 'false')
    if (inside && opener.isConnected) opener.focus({ preventScroll: true })
  })
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('scroll', onOutside, true)
  window.addEventListener('resize', close)
  document.body.append(root)
  const place = opener.getBoundingClientRect()
  const below = place.bottom + GAP
  const above = mayOpenAbove && below + menu.offsetHeight > window.innerHeight - GAP && place.top > window.innerHeight - place.bottom
  menu.style.top = `${Math.max(GAP, above ? place.top - GAP - menu.offsetHeight : below)}px`
  menu.style.left = `${Math.max(GAP, place.right - menu.offsetWidth)}px`
  opener.setAttribute('aria-expanded', 'true')
  return close
}
