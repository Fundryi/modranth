import type { ReadyApi } from '../../../loader/src/api.ts'
import { moduleKey } from '../../../loader/src/settings.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { accountFor, accountsOf, type Account } from '../../shared/accounts.ts'
import { iconUrl } from '../../shared/cdn.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { CHEVRON_DOWN } from '../../shared/icons.ts'
import { sizeOf } from '../../shared/size.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { strings } from './strings.ts'
import { nextName, PARTS, type Copies, type Instance, type Now, type Part, type Run, type Sizes } from './work.ts'

const ACCOUNT_FEATURE = { id: 'instance-account', title: 'Account per instance' }
const LONGEST_NAME = 80
const MOST_LINKS = 3
const ACCOUNTS_MS = 4000

const accountsAreKept = (api: ReadyApi) => (localStorage.getItem(moduleKey(ACCOUNT_FEATURE.id)) ?? (api.facts.preset === 'nothing' ? 'off' : 'on')) === 'on'
const nameOf = ({ name, isOffline }: Account) => (isOffline ? strings.offline({ name }) : name)
const line = (text: string) => el(document, 'div', { text })
const linksLine = (links: string[]) => (links.length ? [line(strings.links({ names: listed(links.length > MOST_LINKS ? [...links.slice(0, MOST_LINKS - 1), strings.more({ count: links.length - MOST_LINKS + 1 })] : links) }))] : [])

export function showCopy(api: ReadyApi, copies: Copies, source: Instance): { draw(): void } {
  let redraw = () => {}
  const app = openWindow(api, {
    title: strings.title({ name: source.name }),
    onClose() {
      redraw = () => {}
      copies.leave()
    },
  })
  app.body.classList.add('modranth-copy')
  const heading = app.element.querySelector('h2')
  const give = (title: string) => {
    if (heading) heading.textContent = heading.title = title
  }
  const refocus = () => app.element.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })

  const ask = (before?: Run) => {
    let sizes: Sizes | null = null
    let accounts: Account[] = []
    let problem: string | null = null
    let isLooking = false
    const isCurrent = () => app.body.contains(form)

    const taken = (api.contentQuery<Instance[]>(['instances', 'list']) ?? []).map(({ name }) => name)
    const name = el(document, 'input', { class: 'modranth-copy-field', attrs: { id: 'modranth-copy-name', type: 'text', maxlength: String(LONGEST_NAME), autocomplete: 'off', spellcheck: 'false' } })
    name.value = before?.name ?? nextName(source.name, taken)
    const account = el(document, 'select', { class: 'modranth-copy-field', attrs: { id: 'modranth-copy-account' } }, [el(document, 'option', { text: strings.later, attrs: { value: '' } })])
    const isKept = accountsAreKept(api)
    let isReading = isKept
    const field = (label: string, input: HTMLElement, inside = input) => el(document, 'div', { class: 'modranth-copy-part' }, [el(document, 'label', { class: 'modranth-strong', text: label, attrs: { for: input.id } }), inside])

    const rows = (['rest', ...PARTS] as const).map((part) => {
      const box = el(document, 'input', { class: 'modranth-check', attrs: { type: 'checkbox' } })
      box.checked = part === 'rest' || !!before?.with.includes(part)
      box.disabled = part === 'rest'
      box.addEventListener('change', () => draw())
      const size = el(document, 'span', { class: 'modranth-copy-size' })
      const row = el(document, 'label', { class: 'modranth-copy-row' }, [box, el(document, 'span', { class: 'grow', text: strings[part] }), size])
      return { part, box, size, row }
    })
    const notes = el(document, 'div', { class: 'modranth-copy-notes' })
    const form = el(document, 'div', { class: 'modranth-copy-form' }, [
      field(strings.name, name),
      isKept ? field(strings.account, account, el(document, 'span', { class: 'modranth-copy-pick' }, [account, icon(document, 16, CHEVRON_DOWN)])) : el(document, 'div', { class: 'modranth-copy-notes', text: strings.accountsOff({ feature: ACCOUNT_FEATURE.title }) }),
      el(document, 'div', { class: 'modranth-copy-part', attrs: { role: 'group', 'aria-label': strings.what } }, [el(document, 'span', { class: 'modranth-strong', text: strings.what }), el(document, 'div', { class: 'modranth-copy-list' }, rows.map(({ row }) => row))]),
      notes,
    ])
    const status = el(document, 'div', { class: 'grow', attrs: { role: 'status' } })
    const again = button(strings.again, () => void look())
    const chosen = (): Part[] => rows.flatMap(({ part, box }) => (part !== 'rest' && box.checked && !box.disabled ? [part] : []))
    const makeIt = () => {
      if (main.disabled) return
      copies.begin({ source, name: name.value.trim(), account: (isKept && accounts.find(({ id }) => id === account.value)) || null, with: chosen() })
      follow()
      refocus()
    }
    const main = button(strings.make, makeIt, 'main')
    name.addEventListener('input', () => draw())
    name.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) makeIt()
    })

    const draw = () => {
      for (const { part, box, size, row } of rows) {
        const bytes = sizes?.parts[part] ?? 0
        size.textContent = sizes ? (bytes ? sizeOf(bytes) : strings.none) : problem ? '' : '...'
        box.disabled = part === 'rest' || !!(sizes && !bytes)
        row.classList.toggle('off', box.disabled && part !== 'rest')
      }
      const all = (['rest', ...chosen()] as const).reduce((sum, part) => sum + (sizes?.parts[part] ?? 0), 0)
      const isFull = !!sizes && all > sizes.room
      const needs = sizes && isFull ? strings.noSpace({ needs: sizeOf(all + sizes.free - sizes.room), free: sizeOf(sizes.free) }) : ''
      status.textContent = problem ?? (sizes && !isReading ? needs || strings.needs({ size: sizeOf(all) }) : strings.looking)
      status.classList.toggle('bad', !!problem || isFull)
      again.hidden = !problem || isLooking
      main.hidden = !!problem
      main.disabled = !sizes || isReading || isFull || !name.value.trim()
      notes.replaceChildren(line(strings.noUpdates), ...(source.shared_instance ? [line(strings.leavesOwner)] : []), ...(source.link?.type === 'imported_modpack' ? [line(strings.ownMods)] : []), ...linksLine(sizes?.links ?? []))
    }
    const look = async () => {
      if (isLooking) return
      isLooking = true
      problem = null
      draw()
      try {
        problem = (await whyNotNow(api, source.id)) || null
        if (!problem) sizes = await copies.look(source.id)
      } catch (e) {
        problem = strings.noLook
        api.loadFailed('sizes of the folders', e)
      }
      isLooking = false
      if (isCurrent()) draw()
    }
    const lookForAccounts = async () => {
      accounts = await accountsOf(api)
      const usual = accountFor(source.id) ?? accounts.find(({ active }) => active)?.id
      const others = accounts.filter(({ id }) => id !== usual)
      account.prepend(...accounts.map((one) => el(document, 'option', { text: nameOf(one), attrs: { value: one.id } })))
      account.value = before ? (before.account?.id ?? '') : ((others.find(({ isOffline }) => !isOffline) ?? others[0])?.id ?? '')
    }

    give(strings.title({ name: source.name }))
    app.body.replaceChildren(form)
    app.footer.replaceChildren(status, button(words.cancel, app.close), again, main)
    draw()
    name.focus({ preventScroll: true })
    name.select()
    void look()
    const hasRead = () => {
      if (!isReading) return
      isReading = false
      if (isCurrent()) draw()
    }
    if (isKept) {
      api.after(ACCOUNTS_MS, hasRead)
      lookForAccounts().catch((e: unknown) => api.loadFailed('accounts', e)).finally(hasRead)
    }
  }

  const follow = () => {
    const run = copies.now()
    if (!run) return
    const name = el(document, 'div', { class: 'modranth-strong modranth-cut', attrs: { title: run.name } })
    const text = el(document, 'div')
    const filled = el(document, 'span')
    const bar = el(document, 'div', { class: 'modranth-copy-bar', attrs: { role: 'progressbar', 'aria-label': strings.progress, 'aria-valuemin': '0', 'aria-valuemax': '100' } }, [filled])
    const picture = entryIcon(iconUrl(run.source.icon_path))
    const notes = el(document, 'div', { class: 'modranth-copy-notes' })
    const stop = button(strings.stop, copies.stop)
    let drawn: Now['kind'] | null = null

    redraw = () => {
      const { now } = run
      name.textContent = name.title = run.name
      if (now.kind === 'running') {
        const part = String(Math.round(now.part * 100))
        text.textContent = now.text
        bar.setAttribute('aria-valuenow', part)
        filled.style.width = `${part}%`
        stop.disabled = run.isStopped
      }
      if (drawn === now.kind) return
      const isNext = drawn !== null
      drawn = now.kind
      if (now.kind === 'running') {
        give(strings.making)
        notes.replaceChildren(line(strings.mayClose), line(strings.waitToPlay({ name: run.source.name })))
        app.footer.replaceChildren(el(document, 'div', { class: 'grow' }), stop, button(words.close, app.close))
      } else if (now.kind === 'done') {
        give(strings.done)
        bar.remove()
        text.textContent = run.account ? strings.playsAs({ name: nameOf(run.account) }) : ''
        text.hidden = !run.account
        notes.replaceChildren(line(strings.noUpdates), ...linksLine(now.links))
        const open = () => {
          app.close()
          api.push({ path: `/instance/${encodeURIComponent(now.id)}` })
        }
        app.footer.replaceChildren(el(document, 'div', { class: 'grow' }), button(words.close, app.close), button(strings.open, open, 'main'))
      } else {
        give(strings.notMade)
        bar.remove()
        text.textContent = now.why
        notes.replaceChildren(line(now.left ? strings.left({ name: now.left }) : strings.nothingLeft), line(strings.unchanged({ name: run.source.name })))
        const retry = () => {
          copies.leave()
          redraw = () => {}
          ask(run)
        }
        app.footer.replaceChildren(el(document, 'div', { class: 'grow' }), button(words.close, app.close), ...(run.source.id === source.id ? [button(strings.again, retry, 'main')] : []))
      }
      if (isNext) refocus()
    }
    app.body.replaceChildren(el(document, 'div', { class: 'modranth-copy-form' }, [el(document, 'div', { class: 'modranth-copy-head' }, [picture, el(document, 'div', { class: 'grow' }, [name, text])]), bar, notes]))
    redraw()
  }

  if (copies.now()) follow()
  else ask()
  return { draw: () => redraw() }
}
