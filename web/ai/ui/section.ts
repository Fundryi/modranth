import { el } from '../../loader/src/ui/dom.ts'
import { button, copier, setSwitch, switchButton } from '../../loader/src/ui/parts.ts'
import { moment } from '../../modules/shared/days.ts'
import type { AiHelper, Change } from '../api.ts'
import type { SeenProgram } from '../seen.ts'
import { quoted, ways } from './connect.ts'
import { permissions } from './permissions.ts'
import { strings } from './strings.ts'

interface Parts {
  line(title: string, text: string, control: HTMLElement, below?: HTMLElement[], kind?: string): HTMLElement
  row(...controls: HTMLElement[]): HTMLElement
  set(title: string, lines: HTMLElement[]): HTMLElement
}

export const AI_PART = 'ai-helper'
const MOST_NAMES = 5

let forget = () => {}

export const leaveSection = () => forget()

function folded(doc: Document, text: HTMLElement | string, content: HTMLElement, kind = '') {
  const head = el(doc, 'button', { class: kind, attrs: { type: 'button', 'aria-controls': content.id }, onClick: () => open(content.hidden === true) }, [el(doc, 'span', { class: 'chev' }), text])
  const open = (on: boolean) => {
    content.hidden = !on
    head.setAttribute('aria-expanded', String(on))
  }
  open(false)
  return { head, open }
}

function programLine(doc: Document, { name, isConnected, at }: SeenProgram): HTMLElement {
  const shown = el(doc, 'b', { text: name === null ? strings.inTerminal : name || strings.noName, attrs: { dir: 'auto' } })
  const words = isConnected ? strings.isConnected.parts<HTMLElement>({ name: shown }) : strings.wasConnected.parts<HTMLElement>({ name: shown, ...moment(at) })
  return el(doc, 'p', { class: isConnected ? 'state good' : 'state' }, [el(doc, 'span', { class: 'dot' }), el(doc, 'span', {}, words)])
}

export function aiSection(win: Window, ai: AiHelper, { line, row, set }: Parts): HTMLElement {
  const doc = win.document
  const status = (text: string) => {
    const node = el(doc, 'p', { class: 'small', text, attrs: { role: 'status' } })
    node.hidden = true
    return node
  }

  const failed = status(strings.notChanged)
  const toggle = switchButton(doc, strings.use, async (wanted) => {
    toggle.disabled = true
    const on = await ai.turn(wanted).catch(() => ai.on)
    toggle.disabled = false
    failed.textContent = strings.notChanged
    failed.hidden = on === wanted
    draw()
    toggle.focus()
  })

  const forAi = copier(win, strings.forAi, strings.copiedForAi)
  const own = copier(win, strings.setup, strings.copied)
  const how = el(doc, 'p')
  const merge = el(doc, 'p', { class: 'small quiet', text: strings.howMerge })
  const text = el(doc, 'pre')
  const all = ways(ai.program)
  const chosen = el(doc, 'div', { class: 'paste' }, [how, text, merge, button(doc, strings.copy, () => own.copy(text.textContent ?? '')), own.line, own.field])
  chosen.hidden = true
  const picks = all.map((way) => {
    const pick = button(doc, way.name, () => {
      for (const other of picks) other.setAttribute('aria-pressed', String(other === pick))
      how.textContent = strings[way.how]
      text.textContent = way.text
      merge.hidden = way.how === 'howTerminal'
      own.say('')
      own.field.hidden = true
      chosen.hidden = false
    }, '')
    pick.setAttribute('aria-pressed', 'false')
    return pick
  })
  const program = quoted(ai.program)
  const prompt = () => [strings.promptAbout, strings.promptAdd, `${program} mcp`, strings.promptElse, `${program} ai`].join('\n')
  const connect = line(strings.connect, strings.connectText, row(button(doc, strings.copyForAi, () => forAi.copy(prompt()))), [
    forAi.line,
    forAi.field,
    el(doc, 'div', { class: 'paste' }, [el(doc, 'p', { class: 'small', text: strings.choose }), el(doc, 'div', { class: 'seg wrap', attrs: { role: 'group', 'aria-label': strings.programs } }, picks)]),
    chosen,
  ])

  const setup = el(doc, 'div', { attrs: { id: 'ai-setup' } }, [connect])
  const another = folded(doc, el(doc, 'b', { text: strings.connectAnother }), setup)
  const connecting = el(doc, 'div', { class: 'fold setup' }, [another.head, setup])

  const points = el(doc, 'ul', { class: 'points', attrs: { id: 'ai-sees' } }, [strings.seesFiles, strings.seesAccounts, strings.seesCompany, strings.seesModrinth].map((text) => el(doc, 'li', { text })))
  const sees = folded(doc, strings.sees, points, 'more')

  const programs = el(doc, 'div', { class: 'programs', attrs: { role: 'status' } })
  let knowsAny: boolean | null = null
  let timer = 0
  const drawPrograms = () => {
    win.clearTimeout(timer)
    programs.hidden = connecting.hidden = !ai.on
    if (!ai.on) return
    const all = ai.seen.list()
    const lines = all.length ? all.map((one) => programLine(doc, one)) : [el(doc, 'p', { class: 'state' }, [el(doc, 'span', { class: 'dot' }), strings.noneYet])]
    if (lines.map((one) => one.outerHTML).join('') !== programs.innerHTML) programs.replaceChildren(...lines)
    if (knowsAny !== all.length > 0) {
      const root = setup.getRootNode() as Partial<DocumentOrShadowRoot>
      const isInside = setup.contains(root.activeElement ?? null)
      knowsAny = all.length > 0
      another.head.hidden = !knowsAny
      another.open(!knowsAny)
      if (isInside && knowsAny) another.head.focus({ preventScroll: true })
    }
    const next = ai.seen.changesIn()
    if (next !== null) timer = win.setTimeout(drawPrograms, next + 100)
  }

  const may = permissions(doc, ai.may, line)

  const changes = el(doc, 'div')
  const left = status('')
  const say = (text: string) => {
    left.textContent = text
    left.hidden = !text
  }
  const change = ({ instance, name, count, steps }: Change) => {
    const all: HTMLButtonElement[] = []
    const add = (text: string, label: string, last: boolean) => {
      const back = button(doc, text, () => putBack(last))
      back.setAttribute('aria-label', label)
      all.push(back)
    }
    const putBack = async (last: boolean) => {
      for (const one of all) one.disabled = true
      try {
        const names = await ai.putBack(instance, last)
        say(names.length ? strings.leftOut({ name, what: names.slice(0, MOST_NAMES).join(', '), more: Math.max(names.length - MOST_NAMES, 0) }) : '')
      } catch {
        say(strings.notPutBack)
      }
      draw()
    }
    if (steps > 1) add(strings.putBackLast, strings.putBackLastOf({ name }), true)
    add(strings.putBack, strings.putBackOf({ name }), false)
    return line(name, strings.changed({ count }), row(...all))
  }

  const draw = () => {
    const root = changes.getRootNode() as Partial<DocumentOrShadowRoot>
    const inside = changes.contains(root.activeElement ?? null)
    setSwitch(toggle, ai.on)
    if (ai.problem) {
      failed.textContent = strings.notRunning({ why: ai.problem })
      failed.hidden = false
    }
    may.draw()
    drawPrograms()
    may.element.hidden = changes.hidden = !ai.on
    if (!ai.on) say('')
    changes.replaceChildren(...ai.changes().map(change))
    if (inside) (changes.querySelector('button') ?? toggle).focus()
  }
  draw()
  forget()
  const ends = [ai.onChange(draw), ai.seen.onChange(drawPrograms), () => win.clearTimeout(timer)]
  forget = () => ends.forEach((end) => end())

  const part = set(strings.title, [line(strings.use, strings.find, toggle, [failed, programs, sees.head, points], 'line level'), connecting, may.element, changes, left])
  part.id = AI_PART
  return part
}
