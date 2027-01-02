import type { KeyedPlace, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, type Shape } from '../../../loader/src/ui/dom.ts'
import { ACCOUNT_COMMANDS, accountsIn, accountsOf, isOfflineId, type Account } from '../../shared/accounts.ts'
import { likeButton } from '../../shared/add.ts'
import { findComponent, type AppComponent } from '../../shared/components.ts'
import { isOurs } from '../../shared/gate.ts'
import { askProgram, type Told } from '../../shared/jobs.ts'
import { jumpByLetter } from '../../shared/menu.ts'
import { button, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import css from './offline-accounts.css'
import { strings } from './strings.ts'

interface Option {
  id?: string
  label?: string
}

interface Listed {
  id: string
  name: string
  row: HTMLElement
}

interface Notices {
  addNotification(notice: { title: string; text: string; type: 'warning'; autoCloseMs: number }): unknown
}

interface Menu {
  panel: HTMLElement
  region: Element
  model: HTMLElement
  accounts: Listed[]
}

interface Entry extends KeyedPlace {
  menu: Menu
}

const TRIGGER = '.app-sidebar button[aria-haspopup=menu][aria-expanded=true]'
const REGION = '[data-anchored-scroll-region]'
const ROWS = ':scope>:not([data-modranth-island])>[role=menuitem]'
const ADD_ID = 'add-account'
const ACCOUNT_ID = 'account-'
const REAL = 'kept.real'
const SIGN_OUT = 'plugin:auth|remove_user'
const GONE_MS = 60_000
const NAME = /^\w{3,16}$/
const NOT_IN_A_NAME = /\W|.{17}/
const UNKNOWN = /(no-library|no-database|other-table|no-account)$/
const BUSY = /busy$/
const PERSON_PLUS: Shape[] = [
  ['path', { d: 'M2 21a8 8 0 0 1 13.292-6M19 16v6M22 19h-6' }],
  ['circle', { cx: '10', cy: '8', r: '5' }],
]

const report = { added: 0, lastError: null as string | null }

const optionsOf = ({ props }: AppComponent): Option[] => (Array.isArray(props.options) ? (props.options as Option[]) : [])
const isAccountMenu = (component: AppComponent): boolean => optionsOf(component).some(({ id }) => id === ADD_ID)

const cardOf = (api: ReadyApi) => api.rootProvide<{ value?: { refreshValues?(): Promise<void> } | null }>('modrinth:minecraftAccounts')?.value

const content: StrategyHooks = {
  ready(api) {
    if (!api.jobs) return api.unavailable('The page cannot reach the program of Modranth in this start of the app.')
    api.addStyle(css)
    let list: AppComponent | null = null

    const noticeGone = (accounts: Account[]) => {
      const active = accounts.find((account) => account.active)
      const real = api.stored<Pick<Account, 'id' | 'name'>>(REAL)
      if (active && !active.isOffline) {
        const isWorth = accounts.some(({ isOffline }) => isOffline)
        if (isWorth ? real?.id !== active.id || real.name !== active.name : real) api.store(REAL, isWorth ? { id: active.id, name: active.name } : null)
        return
      }
      if (!active || !real) return
      api.store(REAL, null)
      if (accounts.some(({ id }) => id === real.id)) return
      api.rootProvide<Notices>('modrinth:notificationManager')?.addNotification({ title: strings.gone({ name: real.name }), text: strings.goneWhy({ name: real.name, offline: active.name }), type: 'warning', autoCloseMs: GONE_MS })
    }
    api.afterCommand(ACCOUNT_COMMANDS.list, (args) => (isOurs(args) ? undefined : (answer) => noticeGone(accountsIn(answer))))
    api.afterCommand(SIGN_OUT, (args) => () => {
      if ((args as { user?: string } | null)?.user === api.stored<Pick<Account, 'id'>>(REAL)?.id) api.store(REAL, null)
    })
    if (api.stored(REAL)) accountsOf(api).catch((e: unknown) => api.report(`accounts not read (${message(e)})`))

    const openMenu = (): Menu | null => {
      const panel = document.getElementById(document.querySelector(TRIGGER)?.getAttribute('aria-controls') ?? '')
      const region = panel?.querySelector(REGION)
      if (!panel || !region) return null
      if (!list || list.isUnmounted) list = findComponent(isAccountMenu)
      const options = list ? optionsOf(list).filter(({ id }) => id) : []
      const rows = [...region.querySelectorAll<HTMLElement>(ROWS)]
      const model = rows.at(-1)
      const isKnown = options.length === rows.length && options.at(-1)?.id === ADD_ID && options.every(({ label }, i) => label && rows[i]?.textContent?.includes(label))
      if (!model || !isKnown || typeof cardOf(api)?.refreshValues !== 'function') return null
      const accounts = options.flatMap(({ id, label }, i) => (id?.startsWith(ACCOUNT_ID) ? [{ id: id.slice(ACCOUNT_ID.length), name: label ?? '', row: rows[i] as HTMLElement }] : []))
      return { panel, region, model, accounts }
    }

    const add = async (name: string, isWanted: () => boolean) => {
      const owner = (await accountsOf(api)).find(({ isOffline }) => !isOffline)
      if (!owner) return strings.needsReal
      if (!isWanted()) return null
      const { id } = await askProgram<Told & { id?: string }>(api, 'offline-add', '', { name, owner: owner.id })
      if (!(await accountsOf(api)).some((account) => account.id === id)) throw new Error('the app does not list the new account')
      report.added++
      void cardOf(api)?.refreshValues?.().catch((e: unknown) => api.report(`the list of accounts is not fresh (${message(e)})`))
      return null
    }

    const show = (accounts: Listed[]) => {
      let isOpen = true
      const app = openWindow(api, { title: strings.add, onClose: () => (isOpen = false) })
      app.element.classList.add('modranth-offline')
      const text = (text: string) => el(document, 'p', { text })
      const end = (told: string) => {
        app.body.replaceChildren(el(document, 'p', { text: told, attrs: { role: 'status' } }))
        const close = button(words.close, app.close)
        app.footer.replaceChildren(close)
        close.focus()
      }
      if (accounts.every(({ id }) => isOfflineId(id))) return end(strings.needsReal)

      const taken = new Set(accounts.filter(({ id }) => isOfflineId(id)).map(({ name }) => name))
      let isAdding = false
      let trouble = ''
      const input = el(document, 'input', { attrs: { type: 'text', id: 'modranth-offline-name', 'aria-describedby': 'modranth-offline-note', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' } })
      const note = el(document, 'p', { class: 'modranth-offline-note', attrs: { id: 'modranth-offline-note', role: 'status' } })
      const main = button(strings.confirm, () => void submit(), 'main')
      const canAdd = () => !isAdding && NAME.test(input.value) && !taken.has(input.value)
      const draw = () => {
        const isWrong = NOT_IN_A_NAME.test(input.value) || taken.has(input.value)
        note.textContent = trouble || (taken.has(input.value) ? strings.taken : strings.rule)
        note.classList.toggle('bad', !!trouble || isWrong)
        input.setAttribute('aria-invalid', String(isWrong))
        input.readOnly = isAdding
        main.disabled = !canAdd()
        main.textContent = isAdding ? strings.adding : strings.confirm
      }
      const submit = async () => {
        if (!canAdd()) return
        const name = input.value
        isAdding = true
        trouble = ''
        draw()
        try {
          const hindrance = await add(name, () => isOpen)
          return end(hindrance ?? strings.added({ name }))
        } catch (e) {
          report.lastError = message(e)
          const isBusy = BUSY.test(report.lastError)
          trouble = isBusy ? strings.busy : UNKNOWN.test(report.lastError) ? strings.unknown : strings.failed
          if (!isBusy) api.report(`offline account not added (${report.lastError})`)
        }
        isAdding = false
        draw()
      }
      input.addEventListener('input', () => {
        trouble = ''
        draw()
      })
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) void submit()
      })
      app.body.append(el(document, 'label', { text: strings.name, attrs: { for: input.id } }), input, note, text(strings.where), text(strings.single), text(strings.server))
      app.footer.append(button(words.cancel, app.close), main)
      draw()
      input.focus()
    }

    api.islands<Entry>({
      id: 'offline-accounts-entry',
      places() {
        const menu = openMenu()
        return menu ? [{ parent: menu.region, before: null, key: menu.accounts.map(({ id }) => id).join(), menu }] : []
      },
      render(element, { menu: { panel, model, accounts } }, onUnmount) {
        const entry = likeButton(model, PERSON_PLUS, strings.add, () => {
          panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
          api.after(0, () => show(accounts))
        })
        entry.removeAttribute('aria-disabled')
        element.className = model.parentElement?.className ?? ''
        element.append(entry)
        jumpByLetter(panel, onUnmount)
      },
    })
    api.islands<KeyedPlace>({
      id: 'offline-accounts-mark',
      places: () => openMenu()?.accounts.flatMap(({ id, row }) => (isOfflineId(id) ? [{ parent: row, before: null, key: id, marks: { 'data-modranth-offline-row': row } }] : [])) ?? [],
      render(element) {
        element.className = 'modranth-offline-mark'
        element.textContent = strings.offline
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
