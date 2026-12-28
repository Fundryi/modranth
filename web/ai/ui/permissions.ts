import { el } from '../../loader/src/ui/dom.ts'
import { button, setChosen, setSwitch, switchButton } from '../../loader/src/ui/parts.ts'
import { ALL_KINDS, isEveryday, isOffAtFirst, nameOfKind, textOfKind, type Kind } from '../kinds.ts'
import type { Choice, May } from '../may.ts'
import { strings } from './strings.ts'

type Line = (title: string, text: string, control: HTMLElement) => HTMLElement

const CHOICES: Choice[] = ['always', 'ask', 'never']

const CSS = `
.may .off{opacity:.5;cursor:default}
.may .off:hover{background:var(--m-control)}
.may .sw.risk[aria-checked="true"]{background:var(--m-risk)}
.may .skips p{color:var(--m-risk)}
.fold{border-top:1px solid var(--m-line)}
.fold>button{display:flex;flex-wrap:wrap;align-items:center;gap:var(--m-space-2) var(--m-space-3);width:100%;min-height:2.9375rem;padding:var(--m-space-3) 0}
.fold .chev{flex:none;width:.5rem;height:.5rem;margin:0 var(--m-space-1);border:solid var(--m-quiet);border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform var(--m-quick)}
.fold>button[aria-expanded="true"] .chev{transform:rotate(45deg)}
.sum{margin-left:auto;display:flex;flex-wrap:wrap;gap:var(--m-space-2);font-size:var(--m-size-small);line-height:var(--m-line-small);color:var(--m-quiet)}
.tag{display:inline-flex;align-items:center;gap:.375rem;padding:.125rem var(--m-space-2);border-radius:99px;box-shadow:inset 0 0 0 1px var(--m-line);white-space:nowrap}
.tag.always .dot{background:var(--m-brand)}
.tag.always.risk .dot{background:var(--m-warn)}
.tag.never .dot{background:var(--color-red,#ff496e)}
.kinds{padding:0 0 var(--m-space-3) 1.75rem}
.kind{display:flex;align-items:center;justify-content:space-between;gap:var(--m-space-2) var(--m-space-6);padding:var(--m-space-2) 0}
.kind+.kind{border-top:1px solid color-mix(in srgb,var(--m-line) 50%,transparent)}
.kind .words{min-width:0}
.kind .name{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 var(--m-space-2)}
.kind .note{margin-top:2px}
.kind .note,.kind .name span{font-size:var(--m-size-small);line-height:var(--m-line-small);color:var(--m-quiet)}
.kind .name span{visibility:hidden}
.kind.on .note,.kind.on .name span{visibility:visible;color:var(--m-risk)}
.kind .seg{flex:none}
.kind .seg button{text-align:center}
.kind .seg button::after{content:attr(data-text);display:block;height:0;overflow:hidden;visibility:hidden;font-weight:600}
.kind .seg button[aria-checked="true"]{background:var(--m-control);color:var(--m-strong);font-weight:600}
.kind .seg button.always[aria-checked="true"]{color:var(--m-good)}
.kind .seg button.always.risk[aria-checked="true"]{background:transparent;color:var(--m-risk);box-shadow:inset 0 0 0 1px var(--m-risk)}
@container (max-width:52.5rem){
.kind{flex-direction:column;align-items:flex-start}
.kinds{padding-left:0}
}
@media (forced-colors:active){
.may .btn,.tag{border:1px solid ButtonText}
.tag .dot{forced-color-adjust:none}
.kind .seg button[aria-checked="true"]{outline:1px solid Highlight}
}
`

export function permissions(doc: Document, may: May, line: Line): { element: HTMLElement; draw(): void } {
  const drawn: Array<() => void> = []
  const openGroups = new Set<string>()

  const kindRow = (kind: Kind): HTMLElement => {
    const isRisky = !isEveryday(kind)
    const name = nameOfKind(kind)
    const picks = CHOICES.map((choice) => {
      const pick = button(doc, strings[choice], () => may.set(kind, choice), `${choice}${isRisky ? ' risk' : ''}`)
      pick.setAttribute('role', 'radio')
      pick.setAttribute('aria-label', strings.choice({ name, choice: strings[choice] }))
      pick.setAttribute('data-text', strings[choice])
      return pick
    })
    const note = el(doc, 'p', { class: 'note', text: textOfKind(kind), attrs: { id: `may-${kind}` } })
    const warning = isRisky ? [el(doc, 'span', { text: strings.withoutAsking, attrs: { id: `may-${kind}-always` } })] : []
    const chosen = () => picks[CHOICES.indexOf(may.of(kind))]
    const seg = el(doc, 'div', { class: 'seg', attrs: { role: 'radiogroup', 'aria-label': name } }, picks)
    seg.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
      const from = picks.findIndex((pick) => pick === event.target)
      if (!step || from < 0) return
      event.preventDefault()
      const next = picks[(from + step + picks.length) % picks.length]
      setChosen(picks, chosen(), next)
      next?.focus()
    })
    seg.addEventListener('focusout', (event) => {
      if (!picks.some((pick) => pick === event.relatedTarget)) setChosen(picks, chosen())
    })
    drawn.push(() => {
      const root = seg.getRootNode() as Partial<DocumentOrShadowRoot>
      setChosen(picks, chosen(), picks.find((pick) => pick === root.activeElement))
      const isWarned = isRisky && may.of(kind) === 'always'
      row.classList.toggle('on', isWarned)
      seg.setAttribute('aria-describedby', isWarned ? `${note.id} ${note.id}-always` : note.id)
    })
    const row = el(doc, 'div', { class: 'kind' }, [el(doc, 'div', { class: 'words' }, [el(doc, 'div', { class: 'name' }, [el(doc, 'b', { text: name }), ...warning]), note]), seg])
    return row
  }

  const fold = (id: 'everyday' | 'risky', kinds: Kind[]): HTMLElement => {
    const rows = el(doc, 'div', { class: 'kinds', attrs: { id: `may-${id}` } }, kinds.map(kindRow))
    const sum = el(doc, 'span', { class: 'sum' })
    const head = el(doc, 'button', {
      attrs: { type: 'button', 'aria-controls': rows.id },
      onClick() {
        if (!openGroups.delete(id)) openGroups.add(id)
        show()
      },
    }, [el(doc, 'span', { class: 'chev' }), el(doc, 'b', { text: strings[id] }), sum])
    const show = () => {
      rows.hidden = !openGroups.has(id)
      head.setAttribute('aria-expanded', String(!rows.hidden))
    }
    show()
    const tag = (choice: Choice, text: string) => el(doc, 'span', { class: `tag ${choice}${id === 'risky' ? ' risk' : ''}` }, [el(doc, 'span', { class: 'dot' }), text])
    drawn.push(() => {
      const counted = kinds.filter((kind) => !isOffAtFirst(kind) || may.of(kind) !== 'never')
      const off = kinds.length - counted.length
      const count = (choice: Choice) => counted.filter((kind) => may.of(kind) === choice).length
      const [always, never, ask] = [count('always'), count('never'), count('ask')]
      sum.replaceChildren(...(ask === counted.length && counted.every((kind) => !isOffAtFirst(kind))
        ? [off ? strings.allAskButOff({ count: off }) : strings.allAsk]
        : [
            ...(always ? [tag('always', strings.countAlways({ count: always }))] : []),
            ...(never ? [' ', tag('never', strings.countNever({ count: never }))] : []),
            ...(ask ? [' ', tag('ask', strings.countAsk({ count: ask }))] : []),
          ]))
    })
    return el(doc, 'div', { class: 'fold' }, [head, rows])
  }

  const again = button(doc, strings.backToDefault, () => {
    if (!may.isDefault) may.reset()
  })
  const skip = switchButton(doc, strings.skip, (on) => may.skip(on))
  skip.classList.add('risk')
  const skipping = line(strings.skip, strings.skipText, skip)
  drawn.push(() => {
    again.classList.toggle('off', may.isDefault)
    again.setAttribute('aria-disabled', String(may.isDefault))
    setSwitch(skip, may.skips)
    skipping.classList.toggle('skips', may.skips)
  })

  const element = el(doc, 'div', { class: 'may' }, [
    el(doc, 'style', { text: CSS }),
    line(strings.may, strings.mayText, el(doc, 'div', { class: 'row' }, [again])),
    skipping,
    fold('everyday', ALL_KINDS.filter(isEveryday)),
    fold('risky', ALL_KINDS.filter((kind) => !isEveryday(kind))),
  ])
  const draw = () => {
    for (const one of drawn) one()
  }
  return { element, draw }
}
