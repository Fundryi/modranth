import type { DataMark } from './api.ts'
import { message } from './message.ts'
import type { DomWatch } from './observer.ts'
import type { StyleService } from './styles.ts'

const HIDDEN = 'data-modranth-hidden'

export function markAttribute(watch: DomWatch, find: () => Element[], name: string, value: string, pages?: RegExp): () => void {
  const marked = new Set<Element>()
  const apply = () => {
    const list = find()
    if (!list.length && !marked.size) return
    const found = new Set(list)
    for (const element of marked) {
      if (found.has(element)) continue
      if (element.getAttribute(name) === value) element.removeAttribute(name)
      marked.delete(element)
    }
    for (const element of found) {
      if (element.getAttribute(name) !== value) element.setAttribute(name, value)
      marked.add(element)
    }
  }
  apply()
  const stop = watch.onChange(apply, pages && ((path) => marked.size > 0 || pages.test(path)))
  return () => {
    stop()
    for (const element of marked) if (element.getAttribute(name) === value) element.removeAttribute(name)
    marked.clear()
  }
}

export function markHidden(watch: DomWatch, styles: StyleService, find: () => Element[], tag: string, pages?: RegExp): () => void {
  const show = styles.add(`[${HIDDEN}]{display:none!important}`)
  const unmark = markAttribute(watch, find, HIDDEN, tag, pages)
  return () => {
    unmark()
    show()
  }
}

function dataAttributeName(name: string): string {
  return 'data-modranth-' + name.replace(/[^a-z0-9-]/gi, '').toLowerCase()
}

export function markData(win: Window, watch: DomWatch, name: string, compute: () => DataMark | null, errors: string[]): () => void {
  const attribute = dataAttributeName(name)
  const marked = new Set<Element>()
  let within: Element | null = null
  let watched: Element[] = []
  let frame = 0
  const schedule = () => {
    frame ||= win.requestAnimationFrame(apply)
  }
  const resize = new ResizeObserver(schedule)
  const changes = new MutationObserver(schedule)
  const follow = (root: Element | null, sized: Element[]) => {
    if (root !== within) {
      changes.disconnect()
      within?.removeEventListener('scroll', schedule, true)
      root?.addEventListener('scroll', schedule, { capture: true, passive: true })
      if (root) changes.observe(root, { childList: true, subtree: true, characterData: true })
      within = root
    }
    if (sized.length === watched.length && sized.every((element, i) => element === watched[i])) return
    resize.disconnect()
    for (const element of sized) resize.observe(element, { box: 'border-box' })
    watched = sized
  }
  const apply = () => {
    frame = 0
    try {
      const mark = compute()
      follow(mark?.within ?? null, mark?.watch ?? [])
      if (!mark) return
      if (mark.element.getAttribute(attribute) !== mark.value) mark.element.setAttribute(attribute, mark.value)
      marked.add(mark.element)
    } catch (e) {
      errors.push(attribute + ': ' + message(e))
    }
  }
  const stop = watch.onAppChange(() => {
    if (!within?.isConnected) schedule()
  })
  win.addEventListener('resize', schedule, { passive: true })
  schedule()
  return () => {
    stop()
    win.removeEventListener('resize', schedule)
    win.cancelAnimationFrame(frame)
    follow(null, [])
    for (const element of marked) element.removeAttribute(attribute)
    marked.clear()
  }
}
