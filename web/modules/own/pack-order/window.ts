import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { CROSS } from '../../shared/icons.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { LeftCopy, type Files } from './files.ts'
import { arrange, isPack, isUnclear, packName, readPackList, writePackList, type PackList } from './options.ts'
import { moveTo, sortable } from './sort.ts'
import { strings } from './strings.ts'

export interface Pack {
  file: string
  title: string
  icon?: string | null
  shared: boolean
}

interface Spec {
  files: Files
  packs: Pack[]
  gameVersion: string
  whyNot(): string
  saved(): void
  failed(e: unknown): void
  closed(): void
}

const OPTIONS = 'options.txt'
const FOLDER = 'resourcepacks'
const GRIP: Shape[] = [5, 12, 19].flatMap((cy) => [9, 15].map((cx): Shape => ['circle', { cx: String(cx), cy: String(cy), r: '1' }]))

export function openOrder(api: ReadyApi, { files, packs, gameVersion, whyNot, saved, failed, closed }: Spec): { draw(): void; close(): void } {
  const known = new Map(packs.map((pack) => [pack.file, pack]))
  const added = new Set<string>()
  let shown: PackList | null = null
  let saving = false
  let problem = ''
  let told = false

  const used = el(document, 'ul', { class: 'modranth-order-used', attrs: { 'aria-label': strings.list } })
  const base = el(document, 'li', { class: 'modranth-entry modranth-order-base' }, [
    el(document, 'span', { class: 'modranth-order-grip' }),
    el(document, 'span', { class: 'modranth-order-number' }),
    entryIcon(),
    el(document, 'span', { class: 'grow modranth-strong modranth-cut', text: strings.base }),
    el(document, 'span', { class: 'modranth-order-last', text: strings.last }),
  ])
  const heading = el(document, 'h3')
  const unused = el(document, 'ul', { attrs: { 'aria-label': strings.unused({ count: packs.length }) } })
  const rest = el(document, 'section', { class: 'modranth-order-rest' }, [heading, unused])
  const scroller = el(document, 'div', { class: 'modranth-order-list' })
  const spoken = el(document, 'span', { class: 'sr-only', attrs: { role: 'status' } })
  const head = el(document, 'div', { class: 'modranth-order-head' }, [el(document, 'div', { text: strings.howTo }), ...(packs.some((pack) => pack.shared) ? [el(document, 'div', { text: strings.shared })] : []), spoken])
  const note = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })
  const save = button(words.save, () => void keep(), 'main')
  const cancel = button(words.cancel, () => app.close())

  const rows = () => [...used.querySelectorAll<HTMLElement>('[data-pack]')]
  const order = () => rows().map((row) => row.dataset.pack ?? '')
  const titleOf = (file: string) => known.get(file)?.title ?? file.replace(/\.zip$/i, '')
  const say = (text: string) => {
    if (note.textContent !== text) note.textContent = text
  }

  const draw = () => {
    const reason = whyNot()
    head.hidden = told
    save.hidden = !shown
    save.disabled = saving || !!reason
    cancel.textContent = shown ? words.cancel : words.close
    say(shown ? reason || problem || (added.size ? strings.oldPacks : strings.nextStart) : '')
    note.classList.toggle('modranth-order-problem', !!problem && !reason)
    used.style.setProperty('--modranth-places', `${String(used.children.length).length}ch`)
    heading.textContent = strings.unused({ count: unused.children.length })
    rest.hidden = !unused.children.length
  }
  const edited = () => {
    problem = ''
    draw()
  }
  const shift = (row: HTMLElement, by: (at: number, count: number) => number) => {
    const all = rows()
    moveTo(used, all, row, by(all.indexOf(row), all.length))
    row.querySelector<HTMLElement>('.modranth-order-grip')?.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'nearest' })
    spoken.textContent = strings.moved({ pack: titleOf(row.dataset.pack ?? ''), place: rows().indexOf(row) + 1, count: all.length })
    edited()
  }
  const picture = (file: string) => entryIcon(known.get(file)?.icon)
  const name = (file: string) => el(document, 'span', { class: 'grow modranth-strong modranth-cut', text: titleOf(file), attrs: { title: titleOf(file) } })

  const usedRow = (file: string): HTMLElement => {
    const grip = el(document, 'button', { class: 'modranth-order-grip', attrs: { type: 'button', 'aria-label': strings.move({ pack: titleOf(file) }) } }, [icon(document, 20, GRIP)])
    const row = el(document, 'li', { class: 'modranth-entry', attrs: { 'data-pack': file } }, [grip, el(document, 'span', { class: 'modranth-order-number' }), picture(file), name(file)])
    grip.addEventListener('keydown', (event) => {
      const by = { ArrowUp: (at: number) => at - 1, ArrowDown: (at: number) => at + 1, Home: () => 0, End: (_: number, count: number) => count - 1 }[event.key]
      if (!by) return
      event.preventDefault()
      shift(row, by)
    })
    if (added.has(file)) {
      const out = () => {
        added.delete(file)
        row.remove()
        const back = unusedRow(file)
        unused.prepend(back)
        edited()
        back.querySelector('button')?.focus()
      }
      row.append(el(document, 'button', { class: 'modranth-cross', attrs: { type: 'button', 'aria-label': strings.leaveOut({ pack: titleOf(file) }) }, onClick: out }, [icon(document, 16, CROSS)]))
    }
    return row
  }
  const unusedRow = (file: string): HTMLElement => {
    const use = button(strings.use, () => {
      const next = row.nextElementSibling ?? row.previousElementSibling
      added.add(file)
      row.remove()
      const mine = usedRow(file)
      used.prepend(mine)
      edited()
      spoken.textContent = strings.moved({ pack: titleOf(file), place: 1, count: rows().length })
      ;(next?.querySelector('button') ?? mine.querySelector('button'))?.focus({ preventScroll: true })
    }, 'small')
    use.setAttribute('aria-label', strings.usePack({ pack: titleOf(file) }))
    const row = el(document, 'li', { class: 'modranth-entry', attrs: { 'data-unused': file } }, [picture(file), name(file), use])
    return row
  }
  const tell = (text: string) => {
    shown = null
    told = true
    scroller.replaceChildren(el(document, 'p', { text }))
    draw()
  }

  const load = async () => {
    const file = await files.read(OPTIONS)
    const list = file === null ? null : readPackList(file)
    if (file === null || !list) return tell(strings.startFirst)
    const present = new Set(known.keys())
    if (list.entries.some((entry) => isPack(entry) && !present.has(packName(entry)))) for (const one of await files.names(FOLDER).catch(() => [])) present.add(one)
    if (isUnclear(list, present)) return tell(strings.unread)
    const on = [...new Set(list.entries.map(packName))].filter((one) => present.has(one)).reverse()
    added.clear()
    shown = list
    told = false
    used.replaceChildren(...on.map(usedRow), base)
    unused.replaceChildren(...[...known.keys()].filter((one) => !on.includes(one)).map(unusedRow))
    scroller.replaceChildren(used, rest)
    draw()
  }
  const start = () =>
    load().catch((e: unknown) => {
      failed(e)
      tell(strings.unread)
    })

  const keep = async () => {
    if (!shown || saving || whyNot()) return
    saving = true
    problem = ''
    draw()
    try {
      const now = await files.read(OPTIONS)
      const list = now === null ? null : readPackList(now)
      if (now === null || !list || list.entries.join('\n') !== shown.entries.join('\n')) {
        await start()
        if (shown) problem = strings.changed
      } else if (!whyNot()) {
        const next = arrange(list.entries, order(), gameVersion)
        if (next.join('\n') !== list.entries.join('\n')) await files.replace(OPTIONS, now, writePackList(now, list, next))
        saved()
        return app.close()
      }
    } catch (e) {
      failed(e)
      problem = e instanceof LeftCopy ? strings.leftCopy({ file: e.copy }) : strings.notSaved
    } finally {
      saving = false
    }
    draw()
  }

  const app = openWindow(api, { title: strings.tool, onClose: closed })
  app.body.classList.add('modranth-order-body')
  app.body.append(head, scroller)
  app.footer.append(note, cancel, save)
  sortable(scroller, used, rows, edited)
  scroller.append(el(document, 'p', { text: strings.reading }))
  draw()
  void start()
  return { draw, close: app.close }
}
