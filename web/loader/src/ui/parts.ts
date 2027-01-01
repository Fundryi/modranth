import { copyText, exportMessage } from '../backup.ts'
import { defineTexts } from '../texts.ts'
import { el, icon, type Shape } from './dom.ts'
import type { PanelModel } from './panel.ts'

export type OpenLink = (url: string) => boolean

export const pageStrings = defineTexts('page', {
  allFeatures: 'All features',
  saved: 'Saved. A reload of the app applies your changes.',
  overview: 'Overview',
  features: 'Features',
  search: 'Search',
  searchFeatures: 'Search features and settings',
  clearSearch: 'Clear search',
  notRunning: 'Not running',
  experimental: 'Experimental',
  copyReport: 'Copy report',
  report: 'Report',
  reportCopied: 'Report copied. Paste it into your issue on GitHub.',
})

export interface View {
  element: HTMLElement
  heading: HTMLElement
  update(model: PanelModel): void
}

export interface Trouble {
  key: string
  title: string
  text: string
  isTicking?: boolean
  controls(): HTMLElement[]
}

const GLYPHS = {
  search: [['circle', { cx: '7', cy: '7', r: '4.5' }], ['path', { d: 'M10.5 10.5L14 14' }]],
  clear: [['path', { d: 'M4 4l8 8M12 4l-8 8' }]],
  good: [['path', { d: 'M3.5 8.5l3 3 6-7' }]],
  warn: [['path', { d: 'M8 2.5L1.5 13.5h13zM8 6.5v3M8 11.5h.01' }]],
  back: [['path', { d: 'M10 3.5L5.5 8l4.5 4.5' }]],
  news: [['path', { d: 'M8 12.5v-9M4.5 7L8 3.5 11.5 7' }]],
  flask: [['path', { d: 'M5.5 2.5h5M6.5 2.5v4L3 12.2a1 1 0 0 0 .9 1.5h8.2a1 1 0 0 0 .9-1.5L9.5 6.5v-4M5 10h6' }]],
} satisfies Record<string, Shape[]>

export const glyph = (doc: Document, name: keyof typeof GLYPHS) => icon(doc, 16, GLYPHS[name], 16, 1.5)

export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text
}

export const lastWordsTogether = (text: string) => text.replace(/ (\S+)$/, '\u00a0$1')

export function pictureOf(doc: Document, svg: string): Node | null {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  return root.localName === 'svg' ? doc.importNode(root, true) : null
}

export function button(doc: Document, text: string, onClick: () => void, kind = 'btn'): HTMLButtonElement {
  return el(doc, 'button', { class: kind, text, attrs: { type: 'button' }, onClick })
}

export function linkButton(doc: Document, text: string, url: string, open: OpenLink): HTMLButtonElement {
  const address = el(doc, 'p', { class: 'small address', text: url })
  const link = button(doc, text, () => {
    if (open(url)) return
    link.parentElement?.classList.add('wrapped')
    link.after(address)
  })
  link.setAttribute('role', 'link')
  return link
}

export function switchButton(doc: Document, label: string, toggle: (on: boolean) => void, small = false): HTMLButtonElement {
  const node = button(doc, '', () => toggle(node.getAttribute('aria-checked') !== 'true'), small ? 'sw small' : 'sw')
  node.setAttribute('role', 'switch')
  node.setAttribute('aria-label', label)
  return node
}

export function setSwitch(node: HTMLElement, on: boolean, idle = false): void {
  node.setAttribute('aria-checked', String(on))
  node.classList.toggle('idle', idle)
  if (idle) node.setAttribute('aria-description', pageStrings.notRunning)
  else node.removeAttribute('aria-description')
}

export function setChosen(buttons: HTMLElement[], chosen: HTMLElement | undefined, reachable = chosen ?? buttons[0]): void {
  for (const node of buttons) {
    node.setAttribute('aria-checked', String(node === chosen))
    node.tabIndex = node === reachable ? 0 : -1
  }
}

export function chooseWithArrows(box: HTMLElement, buttons: HTMLElement[]): void {
  box.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    const shown = buttons.filter((b) => b.getClientRects().length > 0)
    const from = shown.findIndex((b) => b === event.target)
    if (from < 0) return
    const next = event.key === 'Home' ? shown[0] : event.key === 'End' ? shown[shown.length - 1] : step ? shown[(from + step + shown.length) % shown.length] : undefined
    if (!next) return
    event.preventDefault()
    next.click()
    next.focus()
  })
}

export function troubleCard(doc: Document, kind: 'warn' | 'news' = 'warn'): { element: HTMLElement; show(trouble: Trouble | null): void } {
  const title = el(doc, 'b')
  const text = el(doc, 'p')
  const row = el(doc, 'div', { class: 'row' })
  const element = el(doc, 'div', { class: `trouble ${kind}` }, [glyph(doc, kind), el(doc, 'div', { class: 'words' }, [title, text, row])])
  element.hidden = true
  let shown = ''
  return {
    element,
    show(trouble) {
      element.hidden = trouble === null
      if (!trouble) return
      setText(title, trouble.title)
      setText(text, lastWordsTogether(trouble.text))
      text.hidden = trouble.text === ''
      const now = trouble.isTicking ? trouble.key : trouble.key + trouble.text
      if (shown === now) return
      shown = now
      row.replaceChildren(...trouble.controls())
    },
  }
}

export function copier(win: Window, label: string, copied: string) {
  const doc = win.document
  const line = el(doc, 'p', { class: 'small', attrs: { role: 'status' } })
  const field = el(doc, 'textarea', { attrs: { readonly: '', 'aria-label': label, spellcheck: 'false' } })
  line.hidden = field.hidden = true
  const say = (text: string) => {
    line.hidden = text === ''
    line.textContent = text
  }
  return {
    line,
    field,
    say,
    copy(text: string) {
      copyText(win, text).then((ok) => {
        field.hidden = ok
        say(ok ? copied : exportMessage(false))
        if (ok) return
        field.value = text
        field.focus()
        field.select()
        field.scrollTop = 0
      })
    },
  }
}
