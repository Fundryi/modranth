import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { createChecks, visibility, visibleCount } from '../../shared/checks.ts'
import { perTurn } from '../../shared/turn.ts'

const UPGRADE_LINK = 'a[href="https://modrinth.plus?app"]'
const MENU_LINK = `${UPGRADE_LINK}[role="menuitem"]`
const BADGE_LINK = 'a.rounded-2xl[href="https://modrinth.com/plus"]'
const SKIPPED_BY_MENU_KEYS = 'data-button-menu-submenu-item'
const BADGE_LINK_TEXT = 'user.profile.badge.plus.link'

const menuLinks = perTurn((_: void): Element[] => Array.from(document.querySelectorAll(MENU_LINK)))

function isSeparator(element: Element): boolean {
  return element.getAttribute('role') === 'separator'
}

function danglingSeparators(link: Element): Element[] {
  const items = Array.from(link.parentElement?.children ?? []).filter((e) => !e.matches(UPGRADE_LINK))
  return items.filter((item, i) => {
    if (!isSeparator(item)) return false
    const next = items[i + 1]
    return i === 0 || !next || isSeparator(next)
  })
}

function badgeLinkTexts(api: ReadyApi): Element[] {
  const text = api.t(BADGE_LINK_TEXT)
  return Array.from(document.querySelectorAll('.v-popper__inner'), (popup) => Array.from(popup.querySelectorAll('span.text-secondary'))).flat().filter((e) => e.textContent?.trim() === text)
}

function keepBadgeClosed(event: Event): void {
  if (!(event.target instanceof Element) || !event.target.closest(BADGE_LINK)) return
  event.preventDefault()
  event.stopPropagation()
}

const links: StrategyHooks = {
  ready(api) {
    api.markAttribute(menuLinks, SKIPPED_BY_MENU_KEYS, '')
    api.markHidden(() => menuLinks().flatMap(danglingSeparators), 'plus-upsell')
    api.markHidden(() => badgeLinkTexts(api), 'plus-upsell-badge')
    document.addEventListener('click', keepBadgeClosed, true)
    api.onDispose(() => document.removeEventListener('click', keepBadgeClosed, true))
  },
  snapshot(api, stats) {
    const { add, result } = createChecks()
    if (stats.strategy === 'links') {
      const visible = visibleCount(UPGRADE_LINK)
      add('upgradeLinks', visible, 0, visible === 0)
      const menu = menuLinks()[0]
      const dangling = menu ? danglingSeparators(menu).filter((e) => visibility(e) === 'visible').length : null
      add('danglingMenuDividers', dangling ?? 'menu not open', 0, dangling === null ? null : dangling === 0)
      const badge = document.querySelector(BADGE_LINK)
      const inert = badge ? getComputedStyle(badge).pointerEvents === 'none' : null
      add('badgeLinkInert', inert ?? 'no badge on this page', true, inert)
    }
    return { mode: stats.strategy, answered: {}, ...result() }
  },
}

const code: ModuleCode = { links }

export default code
