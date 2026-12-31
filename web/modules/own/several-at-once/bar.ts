import type { ReadyApi } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { entryIcon, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { strings } from './strings.ts'

export interface Picked {
  id: string
  name: string
  icon: string | null
  type: string
}

export type Shown =
  | { kind: 'selected'; picked: Picked[]; note: string }
  | { kind: 'busy'; picked: Picked[]; text: string; canStop: boolean }
  | { kind: 'result'; text: string }

const PLUS: Shape[] = [['path', { d: 'M5 12h14M12 5v14' }]]
const RAISES_NOTICES = 'floating-action-bar-shown'
const OF_THE_APP = '.floating-action-bar:not(.floating-action-bar--inline,.floating-action-bar-leave-active)'
const STACKED = 3
const LEAVE_MS = 200

export function selectionBar(api: ReadyApi, state: () => Shown | null, act: { clear(): void; install(): void; stop(): void; close(): void }): () => void {
  let last: Shown | null = null
  let leaving = false
  let stopLeaving = () => {}
  let redraw = () => {}
  let box: HTMLElement | null = null
  const offsets = () => api.rootProvide<{ floatingActionBarOffsets?: { right?: { value?: unknown } } }>('modrinth:pageContext')?.floatingActionBarOffsets

  const bar = api.island({
    id: 'several-at-once-bar',
    place() {
      if (!last) return null
      if (box && !document.body.classList.contains(RAISES_NOTICES)) document.body.classList.add(RAISES_NOTICES)
      const right = offsets()?.right?.value
      if (box && typeof right === 'string') box.parentElement?.style.setProperty('--modranth-several-right', right)
      return { parent: document.body }
    },
    render(element, onUnmount) {
      useStyles(api)
      const stack = el(document, 'div', { class: 'modranth-several-stack', attrs: { 'aria-hidden': 'true' } })
      const text = el(document, 'span', { class: 'modranth-several-text', attrs: { role: 'status' } })
      const line = el(document, 'span', { class: 'modranth-several-line' })
      const button = (label: string, kind: string, onClick: () => void) => el(document, 'button', { class: `modranth-several-button ${kind}`, text: label, attrs: { type: 'button' }, onClick })
      const clear = button(strings.clear, 'quiet', act.clear)
      const stop = button(strings.stop, 'quiet end', act.stop)
      const close = button(words.close, 'quiet end', act.close)
      const install = button('', 'main end', act.install)
      const toolbar = el(document, 'div', { class: 'modranth-several-box', attrs: { role: 'toolbar', 'aria-label': strings.bar } }, [stack, text, line, clear, stop, close, install])
      const right = offsets()?.right?.value
      if (typeof right === 'string') element.style.setProperty('--modranth-several-right', right)
      box = toolbar
      element.className = 'modranth-several-bar'
      element.append(toolbar)
      document.body.classList.add(RAISES_NOTICES)
      onUnmount(() => {
        box = null
        if (!document.querySelector(OF_THE_APP)) document.body.classList.remove(RAISES_NOTICES)
        redraw = () => {}
      })
      redraw = () => {
        if (!last) return
        const hadFocus = toolbar.contains(document.activeElement)
        const { kind } = last
        const picked = last.kind === 'result' ? [] : last.picked
        const shown = picked.slice(0, STACKED).map(({ icon: url }) => entryIcon(url))
        if (picked.length > STACKED) shown.push(el(document, 'span', { class: 'modranth-several-more', text: `+${picked.length - STACKED}` }))
        const drawn = JSON.stringify(picked.map(({ id }) => id))
        if (stack.dataset.drawn !== drawn) {
          stack.dataset.drawn = drawn
          stack.replaceChildren(...shown)
        }
        stack.hidden = !shown.length
        const next = last.kind === 'selected' ? last.note || strings.selected({ count: picked.length }) : last.text
        if (text.textContent !== next) text.textContent = next
        line.hidden = clear.hidden = install.hidden = kind !== 'selected'
        stop.hidden = !(last.kind === 'busy' && last.canStop)
        close.hidden = kind !== 'result'
        install.replaceChildren(icon(document, 20, PLUS), strings.install({ count: picked.length }))
        element.classList.toggle('leaving', leaving)
        if (hadFocus && document.activeElement?.closest('[hidden]')) [install, stop, close].find((one) => !one.hidden)?.focus({ preventScroll: true })
      }
      redraw()
    },
  })

  return () => {
    const next = state()
    if (next) {
      stopLeaving()
      leaving = false
      const fresh = !last
      last = next
      if (fresh) bar.refresh()
      else redraw()
    } else if (last && !leaving) {
      leaving = true
      redraw()
      stopLeaving = api.after(LEAVE_MS, () => {
        leaving = false
        last = null
        bar.refresh()
      })
    }
  }
}
