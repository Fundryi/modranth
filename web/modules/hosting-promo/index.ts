import type { ModuleCode, ReadyApi, StartApi, StrategyHooks } from '../../loader/src/api.ts'
import { createChecks, visibility } from '../shared/checks.ts'
import { trackBottomFade } from '../shared/sidebar-fade.ts'
import slotCss from './house-ad-slot.css'
import pictureCss from './house-ad-under-ad.css'
import rememberedCss from './remembered.css'

const SHOW_BUTTON = 'modranth-hosting-button'
const DECIDED = 'modranth-hosting-decided'
const HAD_SERVERS = 'hadServers'
const LIST_WAIT_MS = 10000
const LIST_PATH = '/hosting/manage'
const NAV_BUTTON = `.app-grid-navbar a.nav-button[href="${LIST_PATH}"]`
const SERVERS_KEY = ['servers']
const SHARE_POPUP_TITLE = 'app.server-sharing-update.title'
const SHARE_POPUP_OFFER = 'app.server-sharing-update.notification.purchase-description'
const SIGN_IN_ICON = '.app-grid-navbar svg.lucide-log-in'
const WIDE_SIDEBAR_QUERY = '(min-width: 1136px)'
const NARROW_SIDEBAR_WIDTH = 300

const state = {
  account: 'loading' as 'loading' | 'signed out' | 'signed in' | 'unclear',
  serverCount: null as number | null,
  serverPageOpened: false,
  remembered: false,
  doubt: null as 'server list failed' | 'no server list after 10 s' | null,
  redirects: 0,
}

function promotionOnly(): boolean {
  return state.account === 'signed out' || (state.serverCount === 0 && !state.serverPageOpened && !state.doubt)
}

function revealReason(): string | null {
  if (state.account === 'loading' || state.account === 'signed out') return null
  if (state.account === 'unclear') return 'account unclear'
  if (state.serverCount) return 'has servers'
  if (state.serverPageOpened) return 'server page opened'
  if (state.doubt) return state.doubt
  return state.serverCount === null && state.remembered ? 'remembered' : null
}

function isListPath(path: string): boolean {
  return path === LIST_PATH || path === LIST_PATH + '/'
}

function buttonsWithText(root: ParentNode, text: string): Element[] {
  return Array.from(root.querySelectorAll('button')).filter((b) => b.textContent?.trim() === text)
}

function sharePopups(api: ReadyApi, textId: string): Element[] {
  const text = api.t(textId)
  return Array.from(document.querySelectorAll('.popup-notification-wrapper')).filter((popup) => Array.from(popup.querySelectorAll('*')).some((e) => e.childElementCount === 0 && e.textContent?.trim() === text))
}

function removePicture(api: StartApi): void {
  if (api.facts.os === 'linux') {
    api.addStyle(slotCss)
    api.replaceMediaQuery(WIDE_SIDEBAR_QUERY, 'not all')
    trackBottomFade(api, 'slotfade')
  } else {
    api.addStyle(pictureCss)
  }
}

function salesPages(api: ReadyApi): Element[] {
  if (!promotionOnly() || !isListPath(api.currentPath())) return []
  const pages = buttonsWithText(document, api.t('servers.list-empty.new-server-button')).map((b) => b.closest('[class*="max-w-[56rem]"]'))
  return pages.filter((e): e is Element => e !== null)
}

function newServerButtons(api: ReadyApi): Element[] {
  if (!isListPath(api.currentPath())) return []
  const header = document.querySelector('input#search')?.closest('.justify-end')
  return header ? buttonsWithText(header, api.t('servers.manage.new-server-button')) : []
}

function followServers(api: ReadyApi): void {
  let userId: string | null = null
  let stopWaiting = () => {}

  const showButton = () => {
    api.setRootClass(SHOW_BUTTON, revealReason() !== null)
    api.setRootClass(DECIDED, state.account !== 'loading')
  }
  const apply = () => {
    showButton()
    if (!promotionOnly() || !isListPath(api.currentPath())) return
    state.redirects++
    api.router.replace('/')
  }
  const readServerCount = () => {
    if (state.account === 'loading' || state.account === 'signed out') return
    const count = api.queryListLength(SERVERS_KEY, 'servers')
    if (count === null) {
      if (state.serverCount === null && api.queryFailed(SERVERS_KEY)) doubt('server list failed')
      return
    }
    stopWaiting()
    if (count === state.serverCount) return
    state.serverCount = count
    api.remember(HAD_SERVERS, count > 0)
    apply()
  }
  const doubt = (why: NonNullable<typeof state.doubt>) => {
    stopWaiting()
    state.doubt = why
    showButton()
  }
  const followAccount = () => {
    const user = api.user()
    if (user === undefined) return
    const account = user ? 'signed in' : document.querySelector(SIGN_IN_ICON) ? 'signed out' : 'unclear'
    const id = user?.id ?? null
    if (account === state.account && id === userId) return
    if (id !== userId) {
      state.serverCount = null
      state.serverPageOpened = false
      state.doubt = null
    }
    userId = id
    state.account = account
    apply()
    stopWaiting()
    if (user) stopWaiting = api.after(LIST_WAIT_MS, () => doubt('no server list after 10 s'))
    readServerCount()
  }

  api.router.beforeEach((to) => {
    if (isListPath(to.path)) {
      if (!promotionOnly()) return undefined
      state.redirects++
      return '/'
    }
    if (to.path.startsWith(LIST_PATH + '/')) {
      state.serverPageOpened = true
      showButton()
    }
    return undefined
  })
  api.onQueryChange(SERVERS_KEY, readServerCount)
  api.onDomChange(followAccount)
  followAccount()
}

function addPictureChecks(add: ReturnType<typeof createChecks>['add'], os: string): void {
  const picture = visibility(document.querySelector(`.ad-parent>a[href="${LIST_PATH}"]`))
  add('houseAdPicture', picture, 'absent or hidden', picture !== 'visible')
  if (os === 'linux') {
    const slot = visibility(document.querySelector('.app-sidebar>.ad-parent'))
    add('houseAdSlot', slot, 'absent or hidden', slot !== 'visible')
    const width = document.querySelector('.app-sidebar')?.getBoundingClientRect().width || null
    add('sidebarWidth', width ?? 'sidebar not shown', NARROW_SIDEBAR_WIDTH, width === null ? null : Math.abs(width - NARROW_SIDEBAR_WIDTH) < 1)
  }
  const medal = Array.from(document.querySelectorAll('.medal-promotion button')).filter((e) => visibility(e) === 'visible').length
  add('medalUpgrade', medal, 0, medal === 0)
}

const removed: StrategyHooks = {
  documentStart: removePicture,
  ready(api) {
    const home = () => {
      state.redirects++
      return '/'
    }
    api.router.beforeEach((to) => (isListPath(to.path) ? home() : undefined))
    if (isListPath(api.currentPath())) api.router.replace(home())
    api.markHidden(() => sharePopups(api, SHARE_POPUP_TITLE), 'hosting-share-popup')
  },
  snapshot(api, stats) {
    const { add, result } = createChecks()
    if (stats.strategy === 'removed') {
      const nav = visibility(document.querySelector(NAV_BUTTON))
      add('navButton', nav, 'hidden', nav === 'absent' ? null : nav === 'hidden')
      const onList = isListPath(api.currentPath())
      add('listPage', onList ? 'open' : 'not open', 'not open', !onList)
      addPictureChecks(add, api.facts.os)
    }
    return { mode: stats.strategy, answered: {}, redirects: state.redirects, ...result() }
  },
}

const ownedServers: StrategyHooks = {
  documentStart(api) {
    state.remembered = api.remembered(HAD_SERVERS)
    if (state.remembered) api.addStyle(rememberedCss)
    removePicture(api)
  },
  ready(api) {
    followServers(api)
    api.markHidden(() => salesPages(api), 'hosting-sales')
    api.markHidden(() => newServerButtons(api), 'hosting-new-server')
    api.markHidden(() => sharePopups(api, SHARE_POPUP_OFFER), 'hosting-share-popup')
  },
  snapshot(api, stats) {
    const { add, result } = createChecks()
    if (stats.strategy === 'owned-servers') {
      const nav = visibility(document.querySelector(NAV_BUTTON))
      const expected = revealReason() ? 'visible' : 'hidden'
      add('navButton', nav, expected, nav === 'absent' || state.account === 'loading' ? null : nav === expected)
      const onList = isListPath(api.currentPath())
      const sales = onList ? salesPages(api).filter((e) => visibility(e) === 'visible').length : null
      add('salesPage', sales ?? 'not on the page', 0, sales === null ? null : sales === 0)
      const buttons = onList ? newServerButtons(api).filter((e) => visibility(e) === 'visible').length : null
      add('newServerButton', buttons ?? 'not on the page', 0, buttons === null ? null : buttons === 0)
      addPictureChecks(add, api.facts.os)
    }
    return {
      mode: stats.strategy,
      answered: {},
      account: state.account,
      serversKnown: state.serverCount !== null,
      serverCount: state.serverCount,
      revealReason: revealReason(),
      serverPageOpened: state.serverPageOpened,
      redirects: state.redirects,
      ...result(),
    }
  },
}

const code: ModuleCode = { removed, 'owned-servers': ownedServers }

export default code
