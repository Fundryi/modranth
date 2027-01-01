import type { DomWatch } from '../observer.ts'
import { defineTexts } from '../texts.ts'
import { createHost, el, icon, MARK, type Host } from './dom.ts'

const strings = defineTexts('nav', { notRunning: 'Some features are not running', newVersion: 'A new version is there' })

const TOOLTIP_CSS = `
.tip{position:fixed;z-index:2147483200;transform:translateY(-50%);padding:.625rem .75rem;font-size:.9rem;font-weight:500;line-height:1;white-space:nowrap;pointer-events:none;
background:var(--color-tooltip-bg,var(--m-raised));color:var(--color-tooltip-text,var(--m-strong));border:1px solid var(--m-line);border-radius:var(--m-radius-s)}
`
const TOOLTIP_GAP = 10

export interface NavEntry {
  present(): boolean
  setAttention(on: boolean): void
  setNews(on: boolean): void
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
  let news = false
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
  dot.style.cssText = 'position:absolute;top:-4px;right:-4px;width:6px;height:6px;border-radius:50%'
  dot.hidden = true
  const glyph = el(doc, 'span', {}, [
    icon(doc, 24, [MARK]),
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

  const showDot = () => {
    dot.hidden = !attention && !news
    dot.style.background = attention ? 'var(--color-orange,#ffa347)' : 'var(--color-brand,#1bd96a)'
    if (dot.hidden) button.removeAttribute('aria-description')
    else button.setAttribute('aria-description', attention ? strings.notRunning : strings.newVersion)
  }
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
      showDot()
    },
    setNews(on) {
      news = on
      showDot()
    },
    attention: () => attention,
    setActive(on) {
      active = on
      showActive()
    },
    focus: () => button.focus(),
  }
}
