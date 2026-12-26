import { words } from '../../../modules/shared/words.ts'
import { BASE_CSS, createHost, el, icon, leave, titleBarBottom, type Host } from './dom.ts'

const CSS = `${BASE_CSS}
.card{position:fixed;right:12px;z-index:100;width:276px;max-width:calc(100vw - 24px);padding:12px 12px 14px 16px;
background:var(--m-raised);border:1px solid var(--m-line);border-radius:var(--m-radius-l);box-shadow:var(--m-shadow)}
.head{display:flex;align-items:center;justify-content:space-between}
h2{font-size:14px;font-weight:600;color:var(--m-strong)}
p{padding-right:4px;margin-top:4px;overflow-wrap:anywhere}
p.strong{color:var(--m-strong)}
p.meta{font-size:12px;color:var(--m-quiet);margin-top:8px}
.link{padding:0;color:var(--m-strong);text-decoration:underline;text-underline-offset:2px}
.link:hover{color:var(--m-brand)}
.actions{display:flex;gap:8px;margin-top:12px}
`

const FALLBACK_TOP = 56
const GAP = 12

export interface CardAction {
  label: string
  style: 'primary' | 'quiet' | 'normal'
  run(): void
}

interface CardContent {
  lines: string[]
  strongFirstLine?: boolean
  meta?: string
  link?: { label: string; run(): void; sentence?(link: HTMLElement): Array<string | HTMLElement> }
  actions?: CardAction[]
  onClose(): void
}

export interface Card {
  close(): void
}

const openCards = new Map<HTMLElement, () => void>()
let covered = false

export function coverCards(on: boolean): void {
  covered = on
  for (const element of openCards.keys()) element.style.display = on ? 'none' : ''
}

export function redrawCards(): void {
  for (const redraw of openCards.values()) redraw()
}

export function showCard(win: Window, name: string, content: () => CardContent): Card {
  const doc = win.document
  const host: Host = createHost(doc, name, CSS)
  const close = () => {
    openCards.delete(host.element)
    leave(win, host, card)
  }
  let card = drawCard(doc, content(), close)
  host.root.append(card)
  if (covered) host.element.style.display = 'none'
  openCards.set(host.element, () => {
    const next = drawCard(doc, content(), close)
    card.replaceWith(next)
    card = next
  })
  doc.body.append(host.element)
  return { close }
}

function drawCard(doc: Document, content: CardContent, close: () => void): HTMLElement {
  const lines = content.lines.map((line, i) => el(doc, 'p', { text: line, ...(i === 0 && content.strongFirstLine ? { class: 'strong' } : {}) }))
  if (content.link) {
    const { label, run, sentence } = content.link
    const link = el(doc, 'button', { class: 'link', text: label, attrs: { type: 'button' }, onClick: run })
    lines.push(el(doc, 'p', {}, sentence?.(link) ?? [link]))
  }
  const actions = (content.actions ?? []).map((a) => el(doc, 'button', { class: a.style === 'normal' ? 'btn' : `btn ${a.style}`, text: a.label, attrs: { type: 'button' }, onClick: a.run }))
  const card = el(doc, 'section', { class: 'card fade', attrs: { role: 'status', 'aria-label': 'Modranth' } }, [
    el(doc, 'div', { class: 'head' }, [
      el(doc, 'h2', { text: 'Modranth' }),
      el(doc, 'button', {
        class: 'x',
        attrs: { type: 'button', 'aria-label': words.close },
        onClick() {
          close()
          content.onClose()
        },
      }, [icon(doc, 16, [['path', { d: 'M6 6l12 12M18 6L6 18' }]])]),
    ]),
    ...lines,
    ...(actions.length > 0 ? [el(doc, 'div', { class: 'actions' }, actions)] : []),
    ...(content.meta ? [el(doc, 'p', { class: 'meta', text: content.meta })] : []),
  ])
  const bottom = titleBarBottom(doc)
  card.style.top = `${bottom === null ? FALLBACK_TOP : bottom + GAP}px`
  return card
}
