import type { DomWatch } from '../observer.ts'
import { defineTexts } from '../texts.ts'
import { createHost, el, icon, type Host } from './dom.ts'

const strings = defineTexts('nav', { notRunning: 'Some features are not running' })

const TOOLTIP_CSS = `
.tip{position:fixed;z-index:2147483200;transform:translateY(-50%);padding:.625rem .75rem;font-size:.9rem;font-weight:500;line-height:1;white-space:nowrap;pointer-events:none;
background:var(--color-tooltip-bg,var(--m-raised));color:var(--color-tooltip-text,var(--m-strong));border:1px solid var(--m-line);border-radius:var(--m-radius-s)}
`
const TOOLTIP_GAP = 10

export interface NavEntry {
  present(): boolean
  setAttention(on: boolean): void
  attention(): boolean
  setActive(on: boolean): void
  focus(): void
}

function settingsButton(navbar: Element, label: string | null): Element | null {
  const children = Array.from(navbar.children)
  const named = label ? children.find((e) => e.matches('.nav-button') && e.getAttribute('aria-label') === label) : undefined
  if (named) return named
  const spacer = children.findIndex((e) => e.matches('.flex-1'))
  return spacer < 0 ? null : children.slice(spacer + 1).find((e) => e.matches('button.nav-button')) ?? null
}

export function installNavEntry(win: Window, watch: DomWatch, settingsLabel: () => string | null, open: () => void): NavEntry {
  const doc = win.document
  let attention = false
  let active = false
  let tooltip: Host | null = null

  const hideTooltip = () => {
    if (tooltip) tooltip.element.remove()
    tooltip = null
  }
  const showTooltip = () => {
    hideTooltip()
    const box = button.getBoundingClientRect()
    tooltip = createHost(doc, 'tooltip', TOOLTIP_CSS)
    const tip = el(doc, 'div', { class: 'tip', text: 'Modranth', attrs: { role: 'tooltip' } })
    tip.style.left = `${box.right + TOOLTIP_GAP}px`
    tip.style.top = `${box.top + box.height / 2}px`
    tooltip.root.append(tip)
    doc.body.append(tooltip.element)
  }

  const dot = el(doc, 'span')
  dot.style.cssText = 'position:absolute;top:-4px;right:-4px;width:6px;height:6px;border-radius:50%;background:var(--color-orange,#ffa347)'
  dot.hidden = true
  const glyph = el(doc, 'span', {}, [
    icon(doc, 24, [
      ['path', { fill: 'currentColor', stroke: 'none', d: 'M3 4H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 5a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM21 11H9.899a5 5 0 0 1 0 2H21a1 1 0 0 0 0-2zM2 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM3 18H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 19a3 3 0 1 1 6 0a3 3 0 1 1-6 0z' }],
    ]),
    dot,
  ])
  glyph.style.cssText = 'position:relative;display:flex'
  const button = el(doc, 'button', {
    attrs: { type: 'button', 'aria-label': 'Modranth', 'data-modranth-nav': '' },
    onClick() {
      hideTooltip()
      open()
    },
  }, [glyph])
  button.style.isolation = 'isolate'
  button.addEventListener('mouseenter', showTooltip)
  button.addEventListener('mouseleave', hideTooltip)
  button.addEventListener('focus', () => button.matches(':focus-visible') && showTooltip())
  button.addEventListener('blur', hideTooltip)

  const showActive = () => {
    button.classList.toggle('router-link-active', active)
    if (active) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  }
  let stopLooking: (() => void) | null = null
  const around = new MutationObserver(() => place())
  const place = () => {
    if (button.isConnected) return
    hideTooltip()
    around.disconnect()
    const navbar = doc.querySelector('.app-grid-navbar')
    const gear = navbar ? settingsButton(navbar, settingsLabel()) : null
    if (!navbar || !gear) {
      stopLooking ??= watch.onAppChange(place)
      return
    }
    stopLooking?.()
    stopLooking = null
    button.className = gear.className
    for (const { name } of Array.from(gear.attributes)) if (name.startsWith('data-v-')) button.setAttribute(name, '')
    showActive()
    navbar.insertBefore(button, gear)
    for (let parent: Element | null = navbar; parent; parent = parent.parentElement) around.observe(parent, { childList: true })
  }
  place()

  return {
    present: () => button.isConnected,
    setAttention(on) {
      attention = on
      dot.hidden = !on
      if (on) button.setAttribute('aria-description', strings.notRunning)
      else button.removeAttribute('aria-description')
    },
    attention: () => attention,
    setActive(on) {
      active = on
      showActive()
    },
    focus: () => button.focus(),
  }
}
