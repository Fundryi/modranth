import type { ToggleOption } from '../api.ts'
import type { FeatureInfo } from '../modules.ts'
import { optionText, type OptionValue } from '../settings.ts'
import { hasProblem, SKIPPED_TEXT, stateLine } from '../status.ts'
import { el, icon } from './dom.ts'
import { NEWEST_VERSION } from './general.ts'
import { isStopped, stoppedTrouble } from './overview.ts'
import type { PanelActions, PanelModel, PanelModule, PanelOption } from './panel.ts'
import { button, copier, firstSentence, lastWordsTogether, linkButton, pictureOf, setSwitch, setText, switchButton, troubleCard, type OpenLink, type Trouble, type View } from './parts.ts'
import { REPORT_COPIED } from './report.ts'

const APP_CHANGED = {
  title: 'This version of the Modrinth App changed something this feature needs',
  text: 'So it stays off, and the app looks as Modrinth ships it here. A newer version of modranth usually brings the fix. With automatic updates on, it arrives by itself.',
}

export interface FeatureSpec {
  actions: PanelActions
  openLink: OpenLink
  report(): string
  refresh(): void
}

function tick(doc: Document, { id, title }: ToggleOption, set: (value: boolean) => void) {
  const mark = icon(doc, 12, [['path', { d: 'M2.5 6.5l2.5 2.5 4.5-5.5' }]], 12, 1.5)
  const node: HTMLButtonElement = el(doc, 'button', { class: 'tick', attrs: { type: 'button', role: 'checkbox' }, onClick: () => set(node.getAttribute('aria-checked') !== 'true') }, [el(doc, 'span', { class: 'box' }, [mark]), el(doc, 'span', { text: title })])
  return {
    node,
    update(options: PanelOption[]) {
      node.setAttribute('aria-checked', String(options.find((o) => o.spec.id === id)?.value === true))
    },
  }
}

export function createFeature(win: Window, module: PanelModule, { about, picture }: FeatureInfo, spec: FeatureSpec): View {
  const doc = win.document
  const { actions } = spec
  const heading = el(doc, 'h1', { text: module.title, attrs: { tabindex: '-1' } })
  const stateText = el(doc, 'span')
  const state = el(doc, 'p', { attrs: { role: 'status' } }, [el(doc, 'span', { class: 'dot' }), stateText])
  const turn = (on: boolean) => {
    actions.setModule(module.id, on)
    spec.refresh()
  }
  const toggle = switchButton(doc, module.title, turn)
  const card = troubleCard(doc)
  const report = copier(win, 'Report', REPORT_COPIED)
  const details = el(doc, 'pre')
  card.element.lastElementChild?.append(report.line, report.field, details)
  const unavailable = el(doc, 'p')

  const drawn = picture ? pictureOf(doc, picture) : null
  const figure = el(doc, 'figure', { class: 'picture' }, drawn ? [drawn] : [])
  const look = (on: boolean) => {
    figure.className = on ? 'picture with' : 'picture without'
    withIt.setAttribute('aria-pressed', String(on))
    without.setAttribute('aria-pressed', String(!on))
  }
  const withIt = button(doc, 'With it', () => look(true), '')
  const without = button(doc, 'Without it', () => look(false), '')
  const show = el(doc, 'div', { class: 'show' }, [figure, el(doc, 'div', { class: 'seg', attrs: { role: 'group', 'aria-label': 'Picture' } }, [withIt, without])])

  const fact = (name: string, text: string) => [el(doc, 'dt', { text: name }), el(doc, 'dd', { text: lastWordsTogether(text) })]
  const facts = el(doc, 'dl', { class: 'facts' }, [
    ...fact('Where', about.where),
    ...fact('Loads', about.network ?? 'Nothing from the internet'),
    ...fact('Login', about.login ? 'Needs your Modrinth account' : 'Not needed'),
  ])

  let on: boolean | null = null
  const set = (option: string, value: OptionValue) => {
    actions.setOption(module.id, option, value)
    spec.refresh()
  }
  const values = (options: PanelOption[]) => Object.fromEntries(options.map((o) => [o.spec.id, optionText(o.value)]))
  const view = module.view?.render(doc, values(module.options), (option, value) => {
    if (!on && value !== '') actions.setModule(module.id, true)
    set(option, value)
  })
  const ticks = view ? [] : module.options.flatMap(({ spec: option }) => (option.kind === 'choice' || option.kind === 'colour' ? [] : [tick(doc, option, (value) => set(option.id, value))]))
  const options = el(doc, 'div', { class: 'opts', attrs: { role: 'group', 'aria-label': 'Options' } }, [el(doc, 'h3', { text: 'Options' }), ...ticks.map((t) => t.node)])

  const trouble = (model: PanelModel, { run }: PanelModule): Trouble | null => {
    if (run.kind === 'stopped' && isStopped(model)) return stoppedTrouble(doc, model, actions)
    const newest = () => linkButton(doc, 'See the newest version', NEWEST_VERSION, spec.openLink)
    const copy = () => button(doc, 'Copy report', () => report.copy(spec.report()))
    if (run.kind === 'skipped') {
      const [title, text] = firstSentence(run.text)
      return { ...(run.text === SKIPPED_TEXT ? APP_CHANGED : { title, text }), key: 'skipped', controls: () => [newest(), copy()] }
    }
    if (!hasProblem(run)) return null
    const more = () => {
      const node = button(doc, 'Details', () => {
        details.hidden = !details.hidden
        node.setAttribute('aria-expanded', String(!details.hidden))
      })
      node.setAttribute('aria-expanded', 'false')
      return node
    }
    return { key: 'problem', title: 'It is running, but something did not go as planned', text: 'Parts of it may be missing.', controls: () => [more(), copy()] }
  }
  details.hidden = true

  return {
    element: el(doc, 'div', { class: 'inner', attrs: { 'data-feature': module.id } }, [
      el(doc, 'header', { class: 'head' }, [el(doc, 'div', { class: 'titles' }, [heading, state]), toggle]),
      card.element,
      unavailable,
      ...(drawn ? [show] : []),
      el(doc, 'p', { class: 'lead', text: lastWordsTogether(about.what) }),
      ...(view ? [view.element, facts] : [el(doc, 'div', { class: ticks.length > 0 ? 'cols' : 'cols one' }, [facts, ...(ticks.length > 0 ? [options] : [])])]),
    ]),
    heading,
    update(model) {
      const now = model.modules.find((m) => m.id === module.id)
      if (!now) return
      const { text, tone } = stateLine(now.on, now.run)
      setText(stateText, text)
      state.className = `state ${tone}`
      setSwitch(toggle, now.on, tone === 'warn')
      card.show(now.on ? trouble(model, now) : null)
      setText(details, now.run.kind === 'active' ? now.run.details.join('\n') : '')
      unavailable.hidden = !now.on || now.run.kind !== 'unavailable'
      setText(unavailable, now.run.kind === 'unavailable' ? now.run.reason : '')
      if (on !== now.on) look(now.on)
      on = now.on
      for (const { update } of ticks) update(now.options)
      view?.update(values(now.options), now.on)
    },
  }
}
