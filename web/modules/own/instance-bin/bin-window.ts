import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { iconUrl } from '../../shared/cdn.ts'
import { loaderName } from '../../shared/content.ts'
import { daysAgo } from '../../shared/days.ts'
import { button, entryIcon, openWindow, type AppWindow } from '../../shared/window.ts'
import { lastDayOf, sizeOf, strings } from './strings.ts'
import type { Back, Kept, Work } from './work.ts'

export const BIN: Shape[] = [['path', { d: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6' }]]
const ALL = 'all'

const pictureOf = ({ info }: Kept): HTMLElement => {
  const picture = entryIcon(iconUrl(info.icon_path))
  picture.addEventListener('error', () => picture.replaceWith(entryIcon()))
  return picture
}

const kindOf = ({ info, worlds, bytes }: Kept): string =>
  [`${info.loader === 'vanilla' ? 'Minecraft' : loaderName(info.loader)} ${info.game_version}`, ...(worlds === null || bytes === null ? [] : [strings.holds({ worlds, size: sizeOf(bytes) })])].join(', ')

export function createBinWindow(api: ReadyApi, work: Work, putBack: (kept: Kept) => void) {
  let app: AppWindow | null = null
  let note: HTMLElement | null = null
  let asking: string | null = null
  let running: { token: string; text: string } | null = null
  let result = ''
  let isBad = false
  let isUnread = false

  const say = (text: string, bad = false) => {
    result = text
    isBad = bad
  }
  const ask = (token: string | null, next: string) => {
    asking = token
    say('')
    draw()
    focusOn(next)
  }
  const focusOn = (name: string | undefined) => {
    const found = [...(app?.element.querySelectorAll<HTMLButtonElement>('[data-for]') ?? [])].find((one) => one.dataset.for === name && !one.disabled)
    ;(found ?? app?.element.querySelector<HTMLElement>('[role=dialog]'))?.focus({ preventScroll: true })
  }
  const act = (found: HTMLButtonElement, name: string): HTMLButtonElement => {
    found.dataset.for = name
    found.disabled = running !== null
    return found
  }
  const remove = (tokens: string[]) => {
    const isAll = asking === ALL
    asking = null
    running = { token: isAll ? ALL : (tokens[0] ?? ''), text: strings.removing }
    draw()
    work
      .empty(tokens)
      .then(() => say(isAll ? '' : strings.removed))
      .catch((e: unknown) => say(message(e), true))
      .finally(() => {
        running = null
        draw()
        focusOn(undefined)
      })
  }
  const read = () => {
    isUnread = false
    draw()
    work
      .read()
      .catch((e: unknown) => {
        isUnread = true
        api.loadFailed('recycle bin', e)
      })
      .finally(draw)
  }

  const drawRow = (kept: Kept): HTMLElement => {
    const { token, info, at, worlds } = kept
    const isOwn = running?.token === token
    const when = isOwn ? (running?.text ?? '') : strings.dates({ when: daysAgo(new Date(at).toISOString()), date: lastDayOf(at) })
    const quiet = (text: string) => el(document, 'div', { class: 'modranth-bin-quiet', text })
    const entry = (texts: HTMLElement[], buttons: HTMLElement[]) => el(document, 'li', { class: 'modranth-entry' }, [pictureOf(kept), el(document, 'div', { class: 'grow' }, texts), ...buttons])
    const name = el(document, 'div', { class: 'modranth-strong modranth-cut', text: info.name, attrs: { title: info.name } })
    if (asking === token) {
      const sure = act(button(strings.remove, () => remove([token]), 'danger'), `sure ${token}`)
      sure.classList.add('small')
      return entry([name, el(document, 'div', { text: worlds === null ? strings.askUncounted : strings.ask({ worlds }) })], [act(button(strings.cancel, () => ask(null, `bin ${token}`), 'small'), `keep ${token}`), sure])
    }
    const back = act(button(strings.putBack, () => {
      say('')
      putBack(kept)
    }, 'small'), `back ${token}`)
    back.setAttribute('aria-label', strings.putBackOf({ name: info.name }))
    const bin = act(el(document, 'button', { class: 'modranth-bin-remove', attrs: { type: 'button', 'aria-label': strings.removeOf({ name: info.name }) }, onClick: () => ask(token, `keep ${token}`) }, [icon(document, 18, BIN), el(document, 'span', { text: strings.remove })]), `bin ${token}`)
    if (kept.busy) back.disabled = bin.disabled = true
    return entry([name, quiet(kindOf(kept)), quiet(when)], [back, bin])
  }

  const draw = () => {
    if (!app || !note) return
    const { body, footer } = app
    const focused = document.activeElement
    const name = focused instanceof HTMLElement && app.element.contains(focused) ? focused.dataset.for : undefined
    const top = body.scrollTop
    const all = work.entries()
    const blank = (text: string, more: HTMLElement[] = []) => el(document, 'div', { class: 'modranth-bin-blank' }, [el(document, 'div', { text }), ...more])
    body.replaceChildren(
      isUnread ? blank(strings.unread, [button(strings.again, read, 'small')])
      : !all ? blank(strings.looking)
      : all.length ? el(document, 'ul', { class: 'modranth-bin-list', attrs: { 'aria-label': strings.list } }, all.map(drawRow))
      : blank(strings.none),
    )
    const isAskingAll = asking === ALL
    const count = all?.length ?? 0
    const text = isAskingAll ? strings.askAll({ count }) : running?.token === ALL ? running.text : result
    if (note.textContent !== text) note.textContent = text
    note.classList.toggle('bad', isBad && !isAskingAll)
    const sure = act(button(strings.removeAll, () => remove((all ?? []).map(({ token }) => token)), 'danger'), 'sure all')
    footer.replaceChildren(note, ...(isAskingAll ? [act(button(strings.cancel, () => ask(null, ALL)), 'keep all'), sure] : count ? [act(button(strings.empty, () => ask(ALL, 'keep all')), ALL)] : []))
    body.scrollTop = top
    if (name) focusOn(name)
  }

  return {
    draw,
    isOpen: () => app !== null,
    close: () => app?.close(),
    open() {
      if (app) return
      say('')
      asking = null
      note = el(document, 'div', { class: 'grow modranth-bin-note', attrs: { role: 'status' } })
      app = openWindow(api, {
        title: strings.title,
        onClose() {
          app = null
        },
      })
      draw()
      read()
    },
    async run(kept: Kept, act: (say: (text: string) => void) => Promise<Back>): Promise<Back> {
      const mine = (text: string) => {
        running = { token: kept.token, text }
        draw()
      }
      mine(strings.making({ name: kept.info.name }))
      try {
        const back = await act(mine)
        say(strings.back({ name: back.made.name }))
        return back
      } catch (e) {
        say(message(e), true)
        throw e
      } finally {
        running = null
        draw()
      }
    },
  }
}
