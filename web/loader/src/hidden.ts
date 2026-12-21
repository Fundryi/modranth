import type { DataMark } from './api.ts'
import type { DomWatch } from './observer.ts'
import { HIDDEN_ATTRIBUTE, type StyleService } from './styles.ts'

export function markAttribute(watch: DomWatch, find: () => Element[], name: string, value: string): () => void {
  const marked = new Set<Element>()
  const apply = () => {
    const found = new Set(find())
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
  const stop = watch.onChange(apply)
  return () => {
    stop()
    for (const element of marked) if (element.getAttribute(name) === value) element.removeAttribute(name)
    marked.clear()
  }
}

export function markHidden(watch: DomWatch, styles: StyleService, find: () => Element[], tag: string): () => void {
  styles.hiddenRule()
  return markAttribute(watch, find, HIDDEN_ATTRIBUTE, tag)
}

export function dataAttributeName(name: string): string {
  return 'data-modranth-' + name.replace(/[^a-z0-9-]/gi, '').toLowerCase()
}

export function markData(win: Window, watch: DomWatch, name: string, compute: () => DataMark | null, errors: string[]): () => void {
  const attribute = dataAttributeName(name)
  const marked = new Set<Element>()
  let watched: Element[] = []
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => watch.schedule()) : null
  const sameList = (a: Element[], b: Element[]) => a.length === b.length && a.every((e, i) => e === b[i])
  const apply = () => {
    try {
      const mark = compute()
      if (!mark) return
      const watch = mark.watch ?? []
      if (resize && !sameList(watch, watched)) {
        resize.disconnect()
        for (const element of watch) resize.observe(element)
        watched = watch
      }
      if (mark.element.getAttribute(attribute) !== mark.value) mark.element.setAttribute(attribute, mark.value)
      marked.add(mark.element)
    } catch (e) {
      errors.push(attribute + ': ' + (e instanceof Error ? e.message : String(e)))
    }
  }
  const stop = watch.onFrame(apply)
  return () => {
    stop()
    if (resize) resize.disconnect()
    for (const element of marked) element.removeAttribute(attribute)
    marked.clear()
  }
}
