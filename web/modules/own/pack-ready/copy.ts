import type { ReadyApi } from '../../../loader/src/api.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { iconUrl } from '../../shared/cdn.ts'
import { button, entryIcon, openWindow, type AppWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { versionNow, type Candidate } from './check.ts'
import type { Move, Moves, Now, Off } from './move.ts'
import { strings } from './strings.ts'

const LONGEST_NAME = 40
const MOST_NAMES = 4

const few = (names: string[]): string => listed(names.length > MOST_NAMES ? [...names.slice(0, MOST_NAMES - 1), strings.more({ count: names.length - MOST_NAMES + 1 })] : names)

export const shortName = (name: string): string => (name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 1).trimEnd()}…` : name)

export function lineOf(line: Candidate, tag: string | null): { row: HTMLElement; next: HTMLElement; status: HTMLElement } {
  const { item, name } = line
  const now = versionNow(item)
  const next = el(document, 'span', { class: 'modranth-cut' })
  const status = el(document, 'span', { class: 'modranth-status' })
  const row = el(document, 'li', { class: 'modranth-entry' }, [
    entryIcon(item.project?.icon_url),
    el(document, 'span', { class: 'modranth-ready-name' }, [el(document, 'span', { class: 'modranth-strong modranth-cut', text: name, attrs: { title: name } }), ...(tag ? [el(document, 'span', { class: 'modranth-tag', text: tag })] : [])]),
    el(document, 'span', { class: 'modranth-cut', text: now, attrs: { title: now } }),
    next,
    status,
  ])
  return { row, next, status }
}

function offLine({ line, kind, label, neededBy }: Off): HTMLElement {
  const { row, next, status } = lineOf(line, strings.off)
  const [name, ...more] = neededBy
  if (name) next.title = next.textContent = more.length ? strings.neededByMore({ name, count: more.length }) : strings.neededBy({ name })
  status.textContent = label
  if (kind !== 'unknown') status.classList.add('warn')
  return row
}

function summary({ moved, off, added }: Extract<Now, { kind: 'done' }>, version: string): string {
  const amount = (kind: Off['kind']) => off.filter((one) => one.kind === kind).length
  const notYet = amount('notYet')
  const unknown = amount('unknown')
  const failed = amount('failed')
  const needed = off.filter(({ neededBy }) => neededBy.length).length
  const parts: Array<[number, string]> = [
    [1, moved ? strings.moved({ count: moved, version }) : strings.noneMoved],
    [added.length, strings.cameAlong({ count: added.length, names: few(added) })],
    [notYet, strings.areOff({ count: notYet })],
    [unknown, strings.areUnknown({ count: unknown })],
    [failed, strings.areFailed({ count: failed })],
    [needed, strings.areNeeded({ count: needed })],
  ]
  return parts.flatMap(([count, text]) => (count ? [text] : [])).join(' ')
}

export function showMove(api: ReadyApi, moves: Moves, first: Move, opened?: { app: AppWindow; onClose(fn: () => void): void }): void {
  let move = first
  let unwatch = () => {}
  const closed = () => {
    unwatch()
    if (move.now.kind !== 'running') moves.leave(move)
  }
  const app = opened?.app ?? openWindow(api, { title: strings.making({ version: move.saved.target }), wide: true, onClose: closed })
  opened?.onClose(closed)
  app.body.classList.add('modranth-ready-body')

  const title = app.element.querySelector('h2')
  const name = el(document, 'div', { class: 'modranth-strong modranth-cut modranth-ready-copy' })
  const text = el(document, 'div')
  const bar = el(document, 'div', { class: 'modranth-ready-bar', attrs: { role: 'progressbar', 'aria-label': strings.progress, 'aria-valuemin': '0', 'aria-valuemax': '100' } }, [el(document, 'span', { class: 'good' }), el(document, 'span', { class: 'rest' })])
  const picture = entryIcon(iconUrl(move.saved.icon))
  picture.classList.add('modranth-ready-picture')
  const head = el(document, 'div', { class: 'modranth-ready-head' }, [el(document, 'div', { class: 'modranth-line' }, [picture, el(document, 'div', { class: 'grow' }, [name, text])]), bar])
  const note = (...lines: string[]) => el(document, 'div', { class: 'grow modranth-ready-note' }, lines.map((line) => el(document, 'div', { text: line })))
  let drawn: Now['kind'] | null = null

  const again = () => {
    unwatch()
    move = moves.goOn(move.saved)
    drawn = null
    follow()
  }
  const open = () => {
    app.close()
    api.push({ path: `/instance/${encodeURIComponent(move.saved.id)}` })
  }
  const draw = () => {
    const { now, saved } = move
    const { target: version, from } = saved
    const source = shortName(saved.sourceName)
    if (now.kind === 'running') {
      text.textContent = now.text
      const part = Math.round(now.part * 100)
      bar.setAttribute('aria-valuenow', String(part))
      for (const [i, grow] of [part, 100 - part].entries()) (bar.children[i] as HTMLElement).style.flexGrow = String(grow)
    }
    if (drawn === now.kind) return
    const hadFocus = drawn !== null || !!opened
    drawn = now.kind
    bar.hidden = now.kind !== 'running'
    name.textContent = name.title = saved.name
    if (now.kind === 'running') {
      if (title) title.textContent = strings.making({ version })
      app.body.replaceChildren(head)
      app.footer.replaceChildren(note(strings.mayClose, strings.unchanged({ name: source })), button(words.close, app.close))
    } else if (now.kind === 'done') {
      if (title) title.textContent = strings.done({ version })
      text.textContent = summary(now, version)
      app.body.replaceChildren(head, ...(now.off.length ? [el(document, 'ul', { class: 'modranth-ready-list', attrs: { tabindex: '0', 'aria-label': strings.offList } }, now.off.map(offLine))] : []))
      app.footer.replaceChildren(note(strings.still({ name: source, version: from }), strings.noWayBack({ version: from })), button(words.close, app.close), button(strings.open, open, 'main'))
    } else {
      if (title) title.textContent = now.isThere ? strings.unfinished : strings.notMade
      if (now.isThere) name.textContent = name.title = saved.working
      text.textContent = now.why
      app.body.replaceChildren(head)
      app.footer.replaceChildren(note(...(now.isThere ? [strings.isListed] : []), strings.still({ name: source, version: from })), button(words.close, app.close), ...(now.goesOn ? [button(now.isThere ? strings.goOn : strings.again, again, 'main')] : []))
    }
    if (hadFocus) app.element.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })
  }
  const follow = () => {
    unwatch = move.watch(draw)
    draw()
  }
  follow()
}
