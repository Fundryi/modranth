import { BASE_CSS, createHost, el, type Host } from '../../loader/src/ui/dom.ts'
import type { AskUser, Consent, Once } from '../api.ts'
import { ALL_KINDS, alwaysOfKind, buttonOfKind, isEveryday, nameOfKind, textOfKind, wantsOfKind, type Kind } from '../kinds.ts'
import type { May } from '../may.ts'
import { strings } from './strings.ts'

const WAIT_MS = 20_000
const HIDDEN_LETTERS = /[\p{Cc}\p{Cf}\u2028\u2029]/gu

const CSS = `${BASE_CSS}
.stack{position:fixed;left:calc(var(--left-bar-width,4rem) + 9px);bottom:9px;z-index:300;display:grid;gap:8px;width:22.5rem;max-width:calc(100vw - var(--left-bar-width,4rem) - 18px);max-height:calc(100vh - 80px);overflow:hidden auto;padding:3px}
.ask{padding:14px 16px 16px;background:var(--m-raised);border:1px solid var(--m-brand);border-radius:var(--m-radius-l);box-shadow:var(--shadow-floating,var(--m-shadow))}
.ask:focus-visible{outline:2px solid var(--m-brand);outline-offset:1px}
.from{font-size:12px;color:var(--m-quiet)}
h2{margin-top:2px;font-size:14px;font-weight:600;color:var(--m-strong);overflow-wrap:anywhere}
p{margin-top:6px}
.lines{margin-top:10px;padding:8px 10px;max-height:14rem;overflow:hidden auto;background:var(--m-deep);border:1px solid var(--m-line);border-radius:var(--m-radius-s);font:12px/1.5 var(--mono-font,ui-monospace,Consolas,Menlo,monospace);color:var(--m-strong);white-space:pre-wrap;overflow-wrap:anywhere}
.lines:focus-visible{outline:2px solid var(--m-brand);outline-offset:1px}
.lines div+div{margin-top:4px}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.more{margin-top:14px;padding-top:10px;border-top:1px solid var(--m-line)}
.more p{font-size:12px;line-height:1.45}
.more .risk{color:var(--m-risk)}
.more .where{color:var(--m-quiet)}
.always{margin-top:10px;padding:6px 12px;border-radius:var(--m-radius-s);box-shadow:inset 0 0 0 1px var(--m-line);color:var(--m-strong);font-weight:600;text-align:left}
.always:hover{background:var(--m-hover)}
.always.risk{box-shadow:inset 0 0 0 1px var(--m-risk);color:var(--m-risk)}
.said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (forced-colors:active){.ask{border-color:Highlight}.btn,.always{border:1px solid ButtonText}}
`

interface Words {
  title: string
  text: string
  allow: string
  lines: string[]
}

type About = Parameters<AskUser>[0]

interface Question {
  about: About
  kinds: Kind[]
  close(): void
  say(words: Words): void
  isLeft: boolean
  waiting: Map<(answer: Consent) => void, Kind[]>
}

const ONCE: Record<Once['action'], (name: string) => [title: string, text: string]> = {
  deleteInstance: (name) => [strings.deleteInstance({ name }), strings.deleteInstanceText],
  signInMinecraft: () => [strings.signInMinecraft, strings.signInMinecraftText],
  signInModrinth: () => [strings.signInModrinth, strings.signInModrinthText],
  switchMinecraft: (name) => [strings.switchMinecraft({ name }), strings.switchMinecraftText],
  switchModrinth: (name) => [strings.switchModrinth({ name }), strings.switchModrinthText],
  signOutMinecraft: (name) => [strings.signOutMinecraft({ name }), strings.signOutMinecraftText],
  signOutModrinth: (name) => [strings.signOutModrinth({ name }), strings.signOutModrinthText],
  closeGame: (name) => [strings.closeGame({ name }), strings.closeGameText],
  java: (name) => [strings.java({ name }), strings.javaText],
  hooks: (name) => [strings.hooks({ name }), strings.hooksText],
  environment: (name) => [strings.environment({ name }), strings.environmentText],
  addFile: (name) => [strings.addFile({ name }), strings.addFileText],
  unpack: (name) => [strings.unpack({ name }), strings.unpackText],
  sandbox: (name) => [strings.sandbox({ name }), strings.sandboxText],
  collections: () => [strings.collections, strings.collectionsText],
  skins: () => [strings.skins, strings.skinsText],
  exportSecrets: (name) => [strings.exportSecrets({ name }), strings.exportSecretsText],
}

const visible = (text: string) => text.replace(HIDDEN_LETTERS, (letter) => `\\u{${letter.codePointAt(0)?.toString(16)}}`)

function wordsOf(about: About, kinds: Kind[], may: May): Words {
  const isLimited = ALL_KINDS.some((kind) => isEveryday(kind) && may.of(kind) === 'never')
  const { title, text, ...rest } = plainWords(about)
  if (typeof about === 'string' || !about.once) return { title, text: isLimited ? `${text} ${strings.neverStays}` : text, ...rest }
  return { title, text: [text, ...kinds.filter(isEveryday).map((kind) => strings.alsoWants({ what: wantsOfKind(kind) }))].join(' '), ...rest }
}

function plainWords(about: About): Words {
  const always = { allow: strings.allow, lines: [] }
  if (about === 'new') return { title: strings.questionNew, text: strings.questionNewText, ...always }
  if (about === 'app') return { title: strings.questionApp, text: strings.questionAppText, ...always }
  if (about === 'modranth') return { title: strings.questionModranth, text: strings.questionModranthText, ...always }
  if (!about.once) return { title: strings.question({ name: about.name }), text: strings.questionText, ...always }
  const [title, own] = ONCE[about.once.action](visible(about.name))
  const text = [own, ...(about.once.also ?? []).map((action) => ONCE[action](about.name)[1])].join(' ')
  return { title, text: about.once.isExpired ? `${text} ${strings.switchModrinthExpired}` : text, allow: strings.allowOnce, lines: (about.once.lines ?? []).map(visible) }
}

function alwaysPart(doc: Document, kinds: Kind[], number: number, always: () => void): HTMLElement {
  const [first] = kinds
  const isRisky = kinds.some((kind) => !isEveryday(kind))
  const say = (text: string, kind?: Kind) => el(doc, 'p', { class: kind && !isEveryday(kind) ? 'risk' : '', text })
  const isOne = kinds.length === 1 && first
  const texts = isOne
    ? [say(isEveryday(first) ? `${strings.asksNow({ what: wantsOfKind(first) })} ${alwaysOfKind(first)}` : alwaysOfKind(first), first)]
    : [say(strings.alwaysSeveral), ...kinds.map((kind) => say(strings.alwaysOne({ name: nameOfKind(kind), text: textOfKind(kind) }), kind))]
  return el(doc, 'div', { class: 'more' }, [
    el(doc, 'div', { attrs: { id: `ask-always-${number}` } }, texts),
    el(doc, 'p', { class: 'where', text: strings.alwaysWhere }),
    el(doc, 'button', { class: `always${isRisky ? ' risk' : ''}`, text: isOne ? buttonOfKind(first) : strings.alwaysAll({ names: kinds.map(nameOfKind).join(', ') }), attrs: { type: 'button', 'aria-describedby': `ask-always-${number}` }, onClick: always }),
  ])
}

const focused = (doc: Document): Element | null => {
  let node = doc.activeElement
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement
  return node
}

const takesTyping = (node: Element | null) => node instanceof HTMLElement && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName))

export function createAsk(win: Window, may: May): AskUser {
  const doc = win.document
  const open = new Map<string, Question>()
  let host: Host | null = null
  let stack: HTMLElement | null = null
  let said: HTMLElement | null = null
  let next = 0

  const show = (id: string, about: About, kinds: Kind[], decide: (answer: 'yes' | 'no') => void, { title, text, allow, lines }: Words): Question => {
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
    const body = el(doc, 'p', { text, attrs: { id: `ask-text-${number}` } })
    const say = (words: Words) => {
      if (heading.textContent !== words.title) heading.textContent = words.title
      if (body.textContent !== words.text) body.textContent = words.text
    }
    const question: Question = { about, kinds, close, say, isLeft: false, waiting: new Map() }
    const answer = (consent: 'yes' | 'no') => () => {
      close()
      decide(consent)
      for (const tell of question.waiting.keys()) tell(consent)
    }
    const exact = lines.length ? [el(doc, 'div', { class: 'lines', attrs: { id: `ask-lines-${number}`, role: 'group', 'aria-label': strings.exactly, tabindex: '0' } }, lines.map((line) => el(doc, 'div', { text: line })))] : []
    const card = el(doc, 'section', { class: 'ask fade', attrs: { role: 'alertdialog', tabindex: '-1', 'aria-labelledby': `ask-${number}`, 'aria-describedby': `ask-text-${number}${exact.length ? ` ask-lines-${number}` : ''}` } }, [
      el(doc, 'p', { class: 'from', text: `Modranth: ${strings.title}` }),
      heading,
      body,
      ...exact,
      el(doc, 'div', { class: 'actions' }, [
        el(doc, 'button', { class: 'btn', text: allow, attrs: { type: 'button' }, onClick: answer('yes') }),
        el(doc, 'button', { class: 'btn', text: strings.deny, attrs: { type: 'button' }, onClick: answer('no') }),
      ]),
      alwaysPart(doc, kinds, number, () => may.always(kinds)),
    ])
    box.append(card)
    if (takesTyping(before) || box.contains(host.root.activeElement)) said.textContent = title
    else card.focus({ preventScroll: true })
    return question
  }

  const ask: AskUser = (about, kinds, decide, { until, signal }) => {
    const id = typeof about === 'string' ? about : about.id
    const known = open.get(id)
    let question = known
    if (known) {
      known.about = about
      known.say(wordsOf(about, known.kinds, may))
    }
    if (!question) {
      try {
        question = show(id, about, kinds, decide, wordsOf(about, kinds, may))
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
      waiting.set(tell, kinds)
    })
  }
  ask.follow = () => {
    const isDecided = (kinds: Kind[]) => kinds.some((kind) => may.of(kind) === 'never') || kinds.every((kind) => may.of(kind) !== 'ask')
    for (const question of [...open.values()]) {
      const isOver = isDecided(question.kinds)
      if (isOver) question.close()
      else question.say(wordsOf(question.about, question.kinds, may))
      const told = [...question.waiting].filter(([, kinds]) => isOver || isDecided(kinds))
      for (const [tell] of told) tell('changed')
      if (!isOver && told.length && !question.waiting.size && !question.isLeft) question.close()
    }
  }
  ask.end = () => {
    for (const { close } of open.values()) close()
  }
  return ask
}
