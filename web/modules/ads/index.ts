import type { LoaderStats, ModuleCode, ReadyApi, StartApi, StrategyHooks } from '../../loader/src/api.ts'
import manifest from './manifest.json'

const SIDEBAR_QUERY = '(min-width: 1136px)'
const NO_ADS_SIDEBAR_WIDTH = '300px'
const PIN_FIELDS = ['showAds', 'adConsentAvailable'] as const
const PIN_LABELS: Record<string, string> = { showAds: 'pinShowAds', adConsentAvailable: 'pinAdConsentAvailable' }

const quietCommands = [
  'init_ads_window',
  'hide_ads_window',
  'update_ads_window_hold',
  'open_ads_consent_preferences',
  'perform_ads_consent_action',
  'get_ads_debug_state',
  'record_ads_click',
  'open_link',
]

function pageContextKey(): string {
  for (const strategy of manifest.strategies) {
    if (strategy.id !== 'pin') continue
    for (const anchor of strategy.anchors) if (anchor.kind === 'provide' && 'key' in anchor && typeof anchor.key === 'string') return anchor.key
  }
  return 'modrinth:pageContext'
}

const PAGE_CONTEXT = pageContextKey()

function answerAdCommands(api: StartApi): void {
  for (const name of quietCommands) api.answerIpc(`plugin:ads|${name}`, () => ({ value: null }))
  api.answerIpc('plugin:ads|should_show_ads_consent_popup', () => ({ value: false }))
  api.replaceMediaQuery(SIDEBAR_QUERY, 'not all')
}

function sidebarViewport(): Element | null {
  const host = document.querySelector('.app-sidebar .app-sidebar-scrollable')
  if (!host) return null
  return host.querySelector('[data-overlayscrollbars-viewport]') || host
}

function bottomFadeNeeded(viewport: Element): boolean {
  const scrollHeight = viewport.scrollHeight
  const clientHeight = viewport.clientHeight
  return scrollHeight > clientHeight + 1 && viewport.scrollTop < scrollHeight - clientHeight - 1
}

function trackBottomFade(api: StartApi): void {
  api.markData('fade', () => {
    const fade = document.querySelector('.app-sidebar .sidebar-scroll-fade.bottom-0')
    const viewport = sidebarViewport()
    if (!fade || !viewport) return null
    const watch = viewport.firstElementChild ? [viewport, viewport.firstElementChild] : [viewport]
    return { element: fade, value: bottomFadeNeeded(viewport) ? '1' : '0', watch }
  })
}

type Check = { actual: unknown; expected: unknown; ok: boolean | null; [extra: string]: unknown }

function visibility(element: Element | null): string {
  if (!element) return 'absent'
  return element.getClientRects().length ? 'visible' : 'hidden'
}

function pixels(value: string): number | null {
  const number = parseFloat(value)
  return Number.isNaN(number) ? null : number
}

function near(actual: number | null, expected: number | null): boolean {
  return actual !== null && expected !== null && Math.abs(actual - expected) < 1
}

function snapshot(api: ReadyApi, stats: LoaderStats): Record<string, unknown> {
  const checks: Record<string, Check> = {}
  const check = (name: string, actual: unknown, expected: unknown, ok: boolean | null) => {
    checks[name] = { actual, expected, ok }
  }
  const adsPassedThrough: Record<string, number> = {}
  for (const [command, count] of Object.entries(stats.ipcPassedThrough)) if (command.startsWith('plugin:ads|')) adsPassedThrough[command] = count
  const ipcAnswered: Record<string, number> = {}
  for (const [command, count] of Object.entries(stats.ipcAnswered)) if (command.startsWith('plugin:ads|')) ipcAnswered[command] = count
  const observed: Record<string, unknown> = {}
  try {
    const rem = pixels(getComputedStyle(document.documentElement).fontSize) || 16

    const slot = document.querySelector('.app-sidebar .ad-parent')
    check('adSlot', visibility(slot), 'absent or hidden', visibility(slot) !== 'visible')
    const upgrade = document.querySelector('.app-sidebar a[href="https://modrinth.plus?app"]')
    check('upgradeLink', visibility(upgrade), 'absent or hidden', visibility(upgrade) !== 'visible')

    const grid = document.querySelector('.app-contents') || document.querySelector('.app-grid-layout')
    const width = grid ? getComputedStyle(grid).getPropertyValue('--right-bar-width').trim() : null
    check('sidebarWidthVar', width, NO_ADS_SIDEBAR_WIDTH, grid ? width === NO_ADS_SIDEBAR_WIDTH : null)
    const sidebar = document.querySelector('.app-sidebar')
    const sidebarWidth = sidebar ? sidebar.getBoundingClientRect().width : null
    check('sidebarElementWidth', sidebarWidth, 300, sidebar ? near(sidebarWidth, 300) : null)

    const teleport = document.querySelector('#sidebar-teleport-target')
    const teleportPadding = teleport ? pixels(getComputedStyle(teleport).paddingBottom) : null
    check('teleportPaddingBottom', teleportPadding, 0, teleport ? near(teleportPadding, 0) : null)

    const newsLink = document.querySelector('.sidebar-default-content > section a[href="https://modrinth.com/news"]')
    const news = newsLink ? newsLink.closest('.sidebar-default-content > section') : null
    const newsPadding = news ? pixels(getComputedStyle(news).paddingBottom) : null
    check('newsPaddingBottom', newsPadding, 0.5 * rem, news ? near(newsPadding, 0.5 * rem) : null)

    const fade = document.querySelector('.app-sidebar .sidebar-scroll-fade.bottom-0')
    const fadeHeight = fade ? pixels(getComputedStyle(fade).height) : null
    check('bottomFadeHeight', fadeHeight, 2 * rem, fade ? near(fadeHeight, 2 * rem) : null)
    const viewport = sidebarViewport()
    const fadeOpacity = fade ? pixels(getComputedStyle(fade).opacity) : null
    const expectedOpacity = viewport ? (bottomFadeNeeded(viewport) ? 1 : 0) : null
    check('bottomFadeOpacity', fadeOpacity, expectedOpacity, fade && viewport ? fadeOpacity === expectedOpacity : null)

    let panel: Element | null = null
    for (const candidate of Array.from(document.querySelectorAll('[role="dialog"] .overflow-y-auto.overscroll-contain'))) {
      if ((candidate.getAttribute('style') || '').indexOf('max-height') >= 0) {
        panel = candidate
        break
      }
    }
    const panelMax = panel ? pixels(getComputedStyle(panel).maxHeight) : null
    const panelExpected = Math.min(32 * rem, Math.max(0, window.innerHeight - 8 * rem))
    checks.downloadPanelMaxHeight = {
      actual: panelMax,
      expected: panel ? panelExpected : null,
      inline: panel ? panel.getAttribute('style') : null,
      ok: panel ? near(panelMax, panelExpected) : null,
    }

    const telemetry = document.querySelector('#enable-telemetry-label')
    const telemetrySection = telemetry ? telemetry.closest('section') : null
    let consent = telemetrySection ? telemetrySection.previousElementSibling : null
    if (consent && !(consent.matches('div.mt-6') && consent.querySelector(':scope > h2'))) consent = null
    const headingElement = consent ? consent.querySelector(':scope > h2') : null
    const heading = headingElement && headingElement.textContent ? headingElement.textContent.trim() : null
    let titleText: string | null = null
    try {
      titleText = api.t('app.ads-consent.title')
    } catch {
      titleText = null
    }
    checks.consentSection = {
      actual: telemetry ? visibility(consent) : 'privacy settings not open',
      expected: 'absent or hidden',
      heading,
      i18nTitle: titleText,
      headingMatchesI18n: heading !== null && titleText !== null ? heading === titleText : null,
      ok: telemetry ? visibility(consent) !== 'visible' : null,
    }

    const initAds = adsPassedThrough['plugin:ads|init_ads_window'] || 0
    check('initAdsReachedRust', initAds, 0, initAds === 0)
    const filterActive = !stats.fallbackWarningSeen && stats.ipcSeen > 0
    check('ipcFilterActive', filterActive, true, filterActive)

    const context = api.rootProvide<Record<string, { value?: unknown } | undefined>>(PAGE_CONTEXT)
    for (const field of PIN_FIELDS) {
      const ref = context ? context[field] : null
      observed[field] = ref && typeof ref === 'object' && 'value' in ref ? ref.value : 'unreachable'
    }
    if (stats.strategy === 'pin') {
      check('pageContextShowAds', observed.showAds, false, observed.showAds === false)
      check('pageContextAdConsentAvailable', observed.adConsentAvailable, false, observed.adConsentAvailable === false)
    }
  } catch (e) {
    stats.errors.push('ads snapshot: ' + (e instanceof Error ? e.message : String(e)))
    return { at: performance.now(), mode: stats.strategy, checks, errors: stats.errors, clean: false }
  }
  let clean = true
  for (const name of Object.keys(checks)) if (checks[name]?.ok === false) clean = false
  return {
    at: performance.now(),
    mode: stats.strategy,
    windowWidth: window.innerWidth,
    mountedAt: stats.mountedAt,
    mountedVia: stats.mountedVia,
    steps: stats.steps,
    ipcSeen: stats.ipcSeen,
    ipcAnswered,
    adsPassedThrough,
    fallbackWarningSeen: stats.fallbackWarningSeen,
    mediaQueries: stats.mediaQueries,
    pageContext: observed,
    checks,
    errors: stats.errors,
    clean,
  }
}

const pin: StrategyHooks = {
  documentStart(api) {
    answerAdCommands(api)
    api.onProvide(PAGE_CONTEXT, (ctx) => {
      if (!ctx || typeof ctx !== 'object') return
      for (const field of PIN_FIELDS) api.pinComputed(ctx[field], false, PIN_LABELS[field])
    })
  },
  ready(api) {
    const ctx = api.rootProvide<Record<string, { value: unknown } | undefined>>(PAGE_CONTEXT)
    if (!ctx) return api.report('pageContext not provided')
    for (const field of PIN_FIELDS) {
      const ref = ctx[field]
      if (!ref || (ref.value !== false && !api.pinComputed(ref, false, PIN_LABELS[field]))) api.report(`${field} could not be pinned`)
    }
  },
  snapshot,
}

const ipcCss: StrategyHooks = {
  documentStart(api) {
    answerAdCommands(api)
    trackBottomFade(api)
  },
  snapshot,
}

const code: ModuleCode = { pin, 'ipc-css': ipcCss }

export default code
