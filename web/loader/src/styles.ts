import type { DomWatch } from './observer.ts'

export interface StyleService {
  add(css: string): () => void
  hiddenRule(): void
}

export const HIDDEN_ATTRIBUTE = 'data-modranth-hidden'

export function installStyles(win: Window, watch: DomWatch): StyleService {
  const sheets: string[] = []
  let element: HTMLStyleElement | null = null
  let hidden = false

  const text = () => (hidden ? [`[${HIDDEN_ATTRIBUTE}]{display:none!important}`] : []).concat([...new Set(sheets)]).join('\n')
  const ensure = () => {
    const doc = win.document
    if (element && element.isConnected) return
    if (!element && !hidden && sheets.length === 0) return
    const parent = doc.head || doc.documentElement
    if (!parent) return
    if (!element) {
      element = doc.createElement('style')
      element.setAttribute('data-modranth', '')
    }
    element.textContent = text()
    parent.appendChild(element)
  }
  const update = () => {
    const next = text()
    if (element && element.textContent !== next) element.textContent = next
    ensure()
  }
  watch.onChange(ensure)

  return {
    add(css) {
      sheets.push(css)
      update()
      let live = true
      return () => {
        if (!live) return
        live = false
        const index = sheets.indexOf(css)
        if (index >= 0) sheets.splice(index, 1)
        update()
      }
    },
    hiddenRule() {
      if (hidden) return
      hidden = true
      update()
    },
  }
}
