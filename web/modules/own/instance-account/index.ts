import type { KeyedPlace, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { ACCOUNT_COMMANDS, accountFor, accountsIn, accountsOf, setAccountFor, type Account } from '../../shared/accounts.ts'
import { likeButton } from '../../shared/add.ts'
import { openChoices } from '../../shared/choices.ts'
import { CHEVRON_DOWN } from '../../shared/icons.ts'
import { jumpByLetter } from '../../shared/menu.ts'
import { useStyles } from '../../shared/window.ts'
import { guardStarts, report, type AppEvents, type Popups } from './starts.ts'
import { strings } from './strings.ts'

interface Header {
  id: string
  row: Element
  first: Element
  play: HTMLButtonElement | null
}

interface Menu extends KeyedPlace {
  id: string
  panel: HTMLElement
  model: HTMLElement
  play: HTMLButtonElement
}

const PERSON: Shape[] = [
  ['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }],
  ['circle', { cx: '12', cy: '7', r: '4' }],
]
const PAGES = /^\/instance\//

const fullName = ({ name, isOffline }: Account) => (isOffline ? strings.offline({ name }) : name)

const content: StrategyHooks = {
  ready(api: ReadyApi) {
    const events = api.rootProvide<AppEvents>('modrinth:appEvents')
    const popups = api.rootProvide<Popups>('modrinth:popupNotificationManager')
    if (typeof events?.on !== 'function') throw new Error('events of the app not reachable')
    if (typeof popups?.addPopupNotification !== 'function' || typeof popups.getNotifications !== 'function' || typeof popups.removeNotification !== 'function') throw new Error('messages of the app not reachable')
    useStyles(api)

    let accounts: Account[] | null = null
    let isAsked = false
    let once: { instance: string; account: string } | null = null

    guardStarts(api, events, popups, (instance) => {
      if (once?.instance !== instance) return null
      const { account } = once
      once = null
      return account
    })

    const redraw = () => {
      for (const island of [name, more, setting]) island.refresh()
    }
    api.afterCommand(ACCOUNT_COMMANDS.list, () => (answer) => {
      const before = JSON.stringify(accounts?.map(({ id, name }) => [id, name]))
      accounts = accountsIn(answer)
      if (JSON.stringify(accounts.map(({ id, name }) => [id, name])) !== before) redraw()
    })
    const known = (): Account[] => {
      if (!accounts && !isAsked) {
        isAsked = true
        accountsOf(api).catch((e: unknown) => api.report(`accounts not read (${e instanceof Error ? e.message : 'refused by the app'})`))
      }
      return accounts ?? []
    }
    const ownOf = (instance: string) => {
      const id = accountFor(instance)
      return { id, account: known().find((one) => one.id === id) }
    }
    const mayChoose = (instance: string) => {
      const { id, account } = ownOf(instance)
      return accounts !== null && (accounts.length > 1 || (id !== null && !account))
    }

    const header = (): Header | null => {
      const { path, params } = api.route()
      if (!params.id || !PAGES.test(path)) return null
      const settings = [...document.querySelectorAll('.app-viewport [data-button][aria-label]')].find((one) => one.getAttribute('aria-label') === api.t('instance.action.settings'))
      const row = settings?.parentElement
      const first = [...(row?.children ?? [])].find((child) => !child.hasAttribute('data-modranth-island'))
      if (!row || !first || first === settings) return null
      const button = first.matches('button') ? first : first.querySelector('button')
      const isPlay = button instanceof HTMLButtonElement && !button.disabled && button.textContent?.trim() === api.t('button.play')
      return { id: params.id, row, first, play: isPlay ? button : null }
    }
    const playAs = (instance: string, account: string, play: HTMLButtonElement) => {
      once = { instance, account }
      play.click()
    }

    const name = api.island({
      id: 'instance-account-name',
      tag: 'span',
      pages: PAGES,
      key() {
        const at = header()
        return at ? (ownOf(at.id).account?.name ?? '') : ''
      },
      place() {
        const at = header()
        return at && accountFor(at.id) && mayChoose(at.id) ? { parent: at.row, before: at.first } : null
      },
      render(element, onUnmount) {
        const at = header()
        if (!at) return
        const { account } = ownOf(at.id)
        element.className = `modranth-account-name${account ? '' : ' gone'}`
        const label = el(document, 'span', {}, [icon(document, 14, PERSON), el(document, 'span', { class: 'modranth-cut', text: account?.name ?? strings.goneAccount })])
        element.append(label)
        api.tooltip(label, account ? strings.instancePlaysAs({ name: fullName(account) }) : strings.goneText, onUnmount)
      },
    })

    const more = api.island({
      id: 'instance-account-more',
      pages: PAGES,
      key: () => JSON.stringify([header()?.id, known().map(({ id }) => id)]),
      place() {
        const at = header()
        return at?.play && at.play === at.first && known().length > 1 ? { parent: at.row, before: at.first.nextSibling, marks: { 'data-modranth-play': at.first } } : null
      },
      render(element, onUnmount) {
        const at = header()
        if (!at?.play) return
        let close = () => {}
        const show = () => {
          const now = header()
          if (opener.getAttribute('aria-expanded') === 'true' || !now?.play) return close()
          const { id, play } = now
          opener.dispatchEvent(new MouseEvent('mouseleave'))
          close = openChoices(api, opener, 'modranth-account-menu', strings.playAsAnother, known().map((account) => ({ label: strings.playAs({ name: fullName(account) }), lead: icon(document, 20, PERSON), chosen: false, choose: () => playAs(id, account.id, play) })))
        }
        const opener = likeButton(at.play, CHEVRON_DOWN, '', show)
        opener.addEventListener('keydown', (event) => {
          if (event.key !== 'ArrowDown') return
          event.preventDefault()
          show()
        })
        opener.setAttribute('aria-label', strings.playAsAnother)
        opener.setAttribute('aria-haspopup', 'menu')
        opener.setAttribute('aria-expanded', 'false')
        element.className = 'modranth-account-more'
        element.append(opener)
        api.tooltip(opener, strings.playAsAnother, onUnmount)
        onUnmount(() => close())
      },
    })

    api.islands<Menu>({
      id: 'instance-account-menu',
      pages: PAGES,
      places() {
        const at = header()
        const trigger = at && at.play !== at.first && known().length > 1 ? at.first.querySelector('button[aria-haspopup=menu][aria-expanded=true]') : null
        const panel = trigger && document.getElementById(trigger.getAttribute('aria-controls') ?? '')
        const parent = panel?.querySelector('[data-anchored-scroll-region]')
        const model = parent?.querySelector<HTMLElement>('[role=menuitem]')
        return at?.play && panel && parent && model ? [{ parent, before: null, key: at.id, id: at.id, panel, model, play: at.play }] : []
      },
      render(element, { id, panel, model, play }, onUnmount) {
        for (const account of known()) {
          const entry = likeButton(model, PERSON, strings.playAs({ name: fullName(account) }), () => {
            panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
            api.after(0, () => playAs(id, account.id, play))
          })
          element.append(el(document, 'div', { class: model.parentElement?.className ?? '' }, [entry]))
        }
        jumpByLetter(panel, onUnmount)
      },
    })

    let open: { section: Element; id: string } | null = null
    const settingsOf = () => {
      const section = document.getElementById('delete-instance-label')?.parentElement
      if (!section) return (open = null)
      if (open?.section !== section) {
        const id = api.componentProvide<{ instance: { value: { id: string } } }>('modrinth:instanceSettings')?.instance.value.id
        open = id ? { section, id } : null
      }
      return open
    }
    const setting = api.island({
      id: 'instance-account-setting',
      key() {
        const at = settingsOf()
        return at ? JSON.stringify([at.id, accountFor(at.id), known().map(({ id }) => id)]) : ''
      },
      place() {
        const at = settingsOf()
        return at?.section.parentElement && mayChoose(at.id) ? { parent: at.section.parentElement, before: at.section } : null
      },
      render(element, onUnmount) {
        const at = settingsOf()
        if (!at) return
        const { id, account } = ownOf(at.id)
        const isGone = id !== null && !account
        const choose = (next: string | null) => {
          setAccountFor(at.id, next)
          redraw()
          document.getElementById('modranth-account-opener')?.focus({ preventScroll: true })
        }
        let close = () => {}
        const opener = el(document, 'button', { class: 'modranth-button', attrs: { id: 'modranth-account-opener', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-labelledby': 'modranth-account-label modranth-account-opener', 'aria-describedby': 'modranth-account-text' }, onClick() {
          if (opener.getAttribute('aria-expanded') === 'true') return close()
          close = openChoices(api, opener, 'modranth-account-menu', strings.playsAs, [
            { label: strings.usual, chosen: id === null, choose: () => choose(null) },
            ...known().map((one) => ({ label: fullName(one), lead: icon(document, 20, PERSON), chosen: one.id === id, choose: () => choose(one.id) })),
          ])
        } }, [el(document, 'span', { class: 'modranth-cut', text: isGone ? strings.goneAccount : account ? fullName(account) : strings.usual }), icon(document, 20, CHEVRON_DOWN)])
        element.className = `modranth-account-setting${isGone ? ' gone' : ''}`
        element.append(
          el(document, 'h2', { text: strings.playsAs, attrs: { id: 'modranth-account-label' } }),
          opener,
          el(document, 'p', { text: isGone ? strings.goneText : account ? strings.ownText : strings.usualText, attrs: { id: 'modranth-account-text' } }),
        )
        onUnmount(() => close())
      },
    })

    const onClick = (event: MouseEvent) => {
      if (once && event.isTrusted && header()?.play && !document.querySelector('[data-modal-root]')) once = null
    }
    document.addEventListener('click', onClick, true)
    api.onRoute(({ params }) => {
      if (params.id !== once?.instance) once = null
    })
    api.onDispose(() => document.removeEventListener('click', onClick, true))
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
