import type { DataMark } from './api.ts'
import type { DomWatch } from './observer.ts'
import { HIDDEN_ATTRIBUTE, type StyleService } from './styles.ts'

export function markHidden(watch: DomWatch, styles: StyleService, find: () => Element[], tag: string): () => void {
  styles.hiddenRule()
  const marked = new Set<Element>()
  const apply = () => {
    for (const element of find()) {
      if (element.getAttribute(HIDDEN_ATTRIBUTE) !== tag) element.setAttribute(HIDDEN_ATTRIBUTE, tag)
      marked.add(element)
    }
  }
  const stop = watch.onChange(apply)
  try {
    apply()
  } catch {
    stop()
    throw new Error(`markHidden ${tag}: find failed`)
  }
  return () => {
    stop()
    for (const element of marked) if (element.getAttribute(HIDDEN_ATTRIBUTE) === tag) element.removeAttribute(HIDDEN_ATTRIBUTE)
    marked.clear()
  }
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
