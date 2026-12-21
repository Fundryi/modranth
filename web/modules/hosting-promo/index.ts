import type { ModuleCode, ReadyApi, StrategyHooks } from '../../loader/src/api.ts'
import { createChecks, visibility } from '../shared/checks.ts'
import { trackBottomFade } from '../shared/sidebar-fade.ts'
import slotCss from './house-ad-slot.css'
import pictureCss from './house-ad-under-ad.css'
import medalCss from './medal.css'

const SHOW_BUTTON = 'modranth-hosting-button'
const LIST_PATH = '/hosting/manage'
const SERVERS_KEY = ['servers']
const AUTH = 'modrinth:auth'
const SIGN_IN_ICON = '.app-grid-navbar svg.lucide-log-in'

interface Auth {
  user: { value: { id?: string } | null }
  isReady: { value: boolean }
}

const state = {
  account: 'loading' as 'loading' | 'signed out' | 'signed in' | 'unclear',
  serverCount: null as number | null,
  serverPageOpened: false,
  redirects: 0,
}

function promotionOnly(): boolean {
  return state.account === 'signed out' || (state.serverCount === 0 && !state.serverPageOpened)
}

function buttonShown(): boolean {
  return state.account !== 'loading' && !promotionOnly()
}

function isListPath(path: string): boolean {
  return path === LIST_PATH || path === LIST_PATH + '/'
}

function buttonsWithText(root: ParentNode, text: string): Element[] {
  return Array.from(root.querySelectorAll('button')).filter((b) => b.textContent?.trim() === text)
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

function followServers(api: ReadyApi, auth: Auth): void {
  let userId: string | null = null

  const apply = () => {
    api.setRootClass(SHOW_BUTTON, buttonShown())
    if (!promotionOnly() || !isListPath(api.currentPath())) return
    state.redirects++
    api.router.replace('/')
  }
  const readServerCount = () => {
    if (state.account === 'loading' || state.account === 'signed out') return
    const count = api.queryListLength(SERVERS_KEY, 'servers')
    if (count === null || count === state.serverCount) return
    state.serverCount = count
    apply()
  }
  const followAccount = () => {
    if (!auth.isReady.value) return
    const user = auth.user.value
    const account = user ? 'signed in' : document.querySelector(SIGN_IN_ICON) ? 'signed out' : 'unclear'
    const id = user?.id ?? null
    if (account === state.account && id === userId) return
    if (id !== userId) {
      state.serverCount = null
      state.serverPageOpened = false
    }
    userId = id
    state.account = account
    apply()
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
      api.setRootClass(SHOW_BUTTON, buttonShown())
    }
    return undefined
  })
  api.onQueryChange(SERVERS_KEY, readServerCount)
  api.onDomChange(followAccount)
  followAccount()
}

const ownedServers: StrategyHooks = {
  documentStart(api) {
    if (api.facts.os === 'linux') {
      api.addStyle(slotCss)
      trackBottomFade(api, 'slotfade')
    } else {
      api.addStyle(pictureCss)
    }
    if (api.option('medalUpgrade')) api.addStyle(medalCss)
  },
  ready(api) {
    const auth = api.rootProvide<Auth>(AUTH)
    if (!auth) throw new Error('account state not reachable')
    followServers(api, auth)
    api.markHidden(() => salesPages(api), 'hosting-sales')
    if (api.option('newServerButton')) api.markHidden(() => newServerButtons(api), 'hosting-new-server')
  },
  snapshot(api, stats) {
    const { add, result } = createChecks()
    if (stats.strategy === 'owned-servers') {
      const nav = visibility(document.querySelector(`.app-grid-navbar a.nav-button[href="${LIST_PATH}"]`))
      const expected = buttonShown() ? 'visible' : 'hidden'
      add('navButton', nav, expected, nav === 'absent' ? null : nav === expected)
      const picture = visibility(document.querySelector(`.ad-parent>a[href="${LIST_PATH}"]`))
      add('houseAdPicture', picture, 'absent or hidden', picture !== 'visible')
      if (api.facts.os === 'linux') {
        const slot = visibility(document.querySelector('.app-sidebar>.ad-parent'))
        add('houseAdSlot', slot, 'absent or hidden', slot !== 'visible')
      }
      const onList = isListPath(api.currentPath())
      const sales = onList ? salesPages(api).filter((e) => visibility(e) === 'visible').length : null
      add('salesPage', sales ?? 'not on the page', 0, sales === null ? null : sales === 0)
      const buttons = onList ? newServerButtons(api).filter((e) => visibility(e) === 'visible').length : null
      const wanted = api.option('newServerButton')
      add('newServerButton', buttons ?? 'not on the page', wanted ? 0 : 'any', wanted && buttons !== null ? buttons === 0 : null)
      const medal = document.querySelectorAll('.medal-promotion [data-server-listing-button]')
      const medalVisible = Array.from(medal).filter((e) => visibility(e) === 'visible').length
      add('medalUpgrade', medalVisible, api.option('medalUpgrade') ? 0 : 'any', api.option('medalUpgrade') ? medalVisible === 0 : null)
    }
    return {
      mode: stats.strategy,
      answered: {},
      options: { newServerButton: api.option('newServerButton'), medalUpgrade: api.option('medalUpgrade') },
      account: state.account,
      serversKnown: state.serverCount !== null,
      serverCount: state.serverCount,
      serverPageOpened: state.serverPageOpened,
      redirects: state.redirects,
      ...result(),
    }
  },
}

const code: ModuleCode = { 'owned-servers': ownedServers }

export default code
