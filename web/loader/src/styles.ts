import type { DomWatch } from './observer.ts'

export interface StyleService {
  add(css: string, isFirst?: boolean): () => void
}

export function installStyles(win: Window, watch: DomWatch): StyleService {
  const sheets: string[] = []
  let element: HTMLStyleElement | null = null
  let stopWatching = () => {}

  const ensure = () => {
    if (!element || element.isConnected) return
    const parent = win.document.head || win.document.documentElement
    if (parent) parent.appendChild(element)
  }
  const update = () => {
    if (!sheets.length) {
      stopWatching()
      element?.remove()
      element = null
      return
    }
    if (!element) {
      element = win.document.createElement('style')
      element.setAttribute('data-modranth', '')
      stopWatching = watch.onAppChange(ensure)
    }
    const next = [...new Set(sheets)].join('\n')
    if (element.textContent !== next) element.textContent = next
    ensure()
  }

  return {
    add(css, isFirst = false) {
      if (isFirst) sheets.unshift(css)
      else sheets.push(css)
      update()
      let live = true
      return () => {
        if (!live) return
        live = false
        sheets.splice(sheets.indexOf(css), 1)
        update()
      }
    },
  }
}
