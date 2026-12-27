import { BASE_CSS, createHost, el, type Host } from '../../loader/src/ui/dom.ts'
import type { AskUser, Consent } from '../api.ts'
import { strings } from './strings.ts'

const WAIT_MS = 20_000

const CSS = `${BASE_CSS}
.stack{position:fixed;left:calc(var(--left-bar-width,4rem) + 9px);bottom:9px;z-index:300;display:grid;gap:8px;width:22.5rem;max-width:calc(100vw - var(--left-bar-width,4rem) - 18px);max-height:calc(100vh - 80px);overflow:hidden auto;padding:3px}
.ask{padding:14px 16px 16px;background:var(--m-raised);border:1px solid var(--m-brand);border-radius:var(--m-radius-l);box-shadow:var(--shadow-floating,var(--m-shadow))}
.ask:focus-visible{outline:2px solid var(--m-brand);outline-offset:1px}
.from{font-size:12px;color:var(--m-quiet)}
h2{margin-top:2px;font-size:14px;font-weight:600;color:var(--m-strong);overflow-wrap:anywhere}
p{margin-top:6px}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (forced-colors:active){.ask{border-color:Highlight}}
`

interface Question {
  close(): void
  name(title: string): void
  isLeft: boolean
  waiting: Set<(answer: Consent) => void>
}

const focused = (doc: Document): Element | null => {
  let node = doc.activeElement
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement
  return node
}

const takesTyping = (node: Element | null) => node instanceof HTMLElement && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName))

export function createAsk(win: Window): AskUser {
  const doc = win.document
  const open = new Map<string, Question>()
  let host: Host | null = null
  let stack: HTMLElement | null = null
  let said: HTMLElement | null = null
  let next = 0

  const show = (id: string, decide: (answer: 'yes' | 'no') => void, title: string, text: string): Question => {
    if (!host || !stack || !said || !host.element.isConnected) {
      host = createHost(doc, 'ask', CSS)
      said = el(doc, 'p', { class: 'said', attrs: { role: 'alert' } })
      stack = el(doc, 'div', { class: 'stack' }, [said])
      host.root.append(stack)
      doc.body.append(host.element)
    }
    const box = stack
    const before = focused(doc)
    const number = next++
    const close = () => {
      const inside = card.contains(host?.root.activeElement ?? null)
      card.remove()
      open.delete(id)
      const other = box.querySelector<HTMLElement>('.ask')
      if (!other) host?.element.remove()
      if (!inside) return
      if (other) other.focus({ preventScroll: true })
      else if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
    const heading = el(doc, 'h2', { text: title, attrs: { id: `ask-${number}` } })
    const name = (title: string) => {
      heading.textContent = title
    }
    const question: Question = { close, name, isLeft: false, waiting: new Set() }
    const answer = (consent: 'yes' | 'no') => () => {
      close()
      decide(consent)
      for (const tell of question.waiting) tell(consent)
    }
    const card = el(doc, 'section', { class: 'ask fade', attrs: { role: 'alertdialog', tabindex: '-1', 'aria-labelledby': `ask-${number}`, 'aria-describedby': `ask-text-${number}` } }, [
      el(doc, 'p', { class: 'from', text: `Modranth: ${strings.title}` }),
      heading,
      el(doc, 'p', { text, attrs: { id: `ask-text-${number}` } }),
      el(doc, 'div', { class: 'actions' }, [
        el(doc, 'button', { class: 'btn', text: strings.allow, attrs: { type: 'button' }, onClick: answer('yes') }),
        el(doc, 'button', { class: 'btn', text: strings.deny, attrs: { type: 'button' }, onClick: answer('no') }),
      ]),
    ])
    box.append(card)
    if (takesTyping(before) || box.contains(host.root.activeElement)) said.textContent = title
    else card.focus({ preventScroll: true })
    return question
  }

  const ask: AskUser = (about, decide, { until, signal }) => {
    const id = typeof about === 'string' ? about : about.id
    const known = open.get(id)
    if (typeof about !== 'string') known?.name(strings.question({ name: about.name }))
    let question = known
    if (!question) {
      try {
        question = about === 'new' ? show(id, decide, strings.questionNew, strings.questionNewText)
          : about === 'modranth' ? show(id, decide, strings.questionModranth, strings.questionModranthText)
          : show(id, decide, strings.question({ name: about.name }), strings.questionText)
      } catch {
        return Promise.resolve('no')
      }
      open.set(id, question)
    }
    const { waiting, close } = question
    const shown = question
    const request = signal instanceof AbortSignal ? signal : null
    return new Promise((resolve, reject) => {
      const leave = () => {
        win.clearTimeout(timer)
        request?.removeEventListener('abort', giveUp)
        waiting.delete(tell)
      }
      const tell = (answer: Consent) => {
        leave()
        resolve(answer)
      }
      const giveUp = () => {
        leave()
        if (!waiting.size && !shown.isLeft) close()
        reject(request?.reason)
      }
      const timer = win.setTimeout(() => {
        shown.isLeft = true
        tell('waiting')
      }, typeof until === 'number' ? Math.min(WAIT_MS, until - Date.now()) : WAIT_MS)
      request?.addEventListener('abort', giveUp)
      waiting.add(tell)
    })
  }
  ask.end = () => {
    for (const { close } of open.values()) close()
  }
  return ask
}
