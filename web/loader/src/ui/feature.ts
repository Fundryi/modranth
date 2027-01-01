import type { ToggleOption } from '../api.ts'
import type { FeatureInfo } from '../modules.ts'
import { optionText, type OptionValue } from '../settings.ts'
import { hasProblem, stateLine, systems, type OffReason } from '../status.ts'
import { defineTexts, text } from '../texts.ts'
import { el, icon } from './dom.ts'
import { NEWEST_VERSION } from './general.ts'
import { stoppedTrouble } from './overview.ts'
import type { PanelActions, PanelModel, PanelModule, PanelOption } from './panel.ts'
import { button, copier, glyph, lastWordsTogether, linkButton, pageStrings, pictureOf, setSwitch, setText, switchButton, troubleCard, type OpenLink, type Trouble, type View } from './parts.ts'

const strings = defineTexts('feature', {
  appChanged: 'This version of the Modrinth App changed something this feature needs',
  appChangedText: 'So it stays off, and the app looks as Modrinth ships it here. A newer version of Modranth usually brings the fix. With automatic updates on, it arrives by itself.',
  requestsHidden: 'This feature has to see the requests of the app, and that does not work right now',
  requestsHiddenText: 'Restart the app to try again.',
  stopped: 'This feature stopped after an error',
  stoppedText: 'The rest of the app is not affected.',
  problem: 'It is running, but something did not go as planned',
  problemText: 'Parts of it may be missing.',
  seeNewest: 'See the newest version',
  details: 'Details',
  preview: 'Preview',
  on: 'On',
  off: 'Off',
  nothingToDo: 'The Modrinth App on this system does not have the problem that this solves, so there is nothing to switch on here. It is only for {system}.',
  where: 'Where',
  loads: 'Loads',
  loadsNothing: 'Nothing from the internet',
  login: 'Login',
  loginNeeded: 'Needs your Modrinth account',
  loginNotNeeded: 'Not needed',
  options: 'Options',
  experimentalText: 'This can still cause trouble. If the app does not start properly, Modranth turns it off again.',
})

const offTexts = {
  'app changed': ['appChanged', 'appChangedText'],
  requests: ['requestsHidden', 'requestsHiddenText'],
  error: ['stopped', 'stoppedText'],
} as const satisfies Record<OffReason, [keyof typeof strings, keyof typeof strings]>

interface FeatureSpec {
  actions: PanelActions
  openLink: OpenLink
  report(): string
  refresh(): void
}

function tick(doc: Document, module: string, { id }: ToggleOption, set: (value: boolean) => void) {
  const mark = icon(doc, 12, [['path', { d: 'M2.5 6.5l2.5 2.5 4.5-5.5' }]], 12, 1.5)
  const node: HTMLButtonElement = el(doc, 'button', { class: 'tick', attrs: { type: 'button', role: 'checkbox' }, onClick: () => set(node.getAttribute('aria-checked') !== 'true') }, [el(doc, 'span', { class: 'box' }, [mark]), el(doc, 'span', { text: text(`${module}.option.${id}.title`) })])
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
  const report = copier(win, pageStrings.report, pageStrings.reportCopied)
  const details = el(doc, 'pre')
  card.element.lastElementChild?.append(report.line, report.field, details)
  const unavailable = el(doc, 'p', { class: 'why' })
  const experiment = el(doc, 'section', {}, [el(doc, 'h3', { class: 'state' }, [glyph(doc, 'flask'), pageStrings.experimental]), el(doc, 'p', { class: 'quiet', text: lastWordsTogether(strings.experimentalText) })])

  const drawn = picture ? pictureOf(doc, picture) : null
  const figure = el(doc, 'figure', { class: 'picture' }, drawn ? [drawn] : [])
  const look = (on: boolean) => {
    figure.className = on ? 'picture with' : 'picture without'
    withIt.setAttribute('aria-pressed', String(on))
    without.setAttribute('aria-pressed', String(!on))
  }
  const withIt = button(doc, strings.on, () => look(true), 'on')
  const without = button(doc, strings.off, () => look(false), '')
  const show = el(doc, 'div', { class: 'show' }, [figure, el(doc, 'div', { class: 'previews' }, [el(doc, 'span', { class: 'small quiet', text: strings.preview }), el(doc, 'div', { class: 'seg', attrs: { role: 'group', 'aria-label': strings.preview } }, [without, withIt])])])

  const fact = (name: string, text: string) => [el(doc, 'dt', { text: name }), el(doc, 'dd', { text: lastWordsTogether(text) })]
  const facts = el(doc, 'dl', { class: 'facts' }, [
    ...fact(strings.where, about.where),
    ...fact(strings.loads, about.network ?? strings.loadsNothing),
    ...fact(strings.login, about.login ? strings.loginNeeded : strings.loginNotNeeded),
  ])

  let on: boolean | null = null
  const set = (option: string, value: OptionValue) => {
    actions.setOption(module.id, option, value)
    spec.refresh()
  }
  const values = (options: PanelOption[]) => Object.fromEntries(options.map((o) => [o.spec.id, optionText(o.value)]))
  const view = module.view?.render(doc, (option, value) => {
    if (!on && value !== '') actions.setModule(module.id, true)
    set(option, value)
  })
  const ticks = view ? [] : module.options.flatMap(({ spec: option }) => (option.kind === 'choice' || option.kind === 'colour' ? [] : [tick(doc, module.id, option, (value) => set(option.id, value))]))
  const options = el(doc, 'div', { class: 'opts', attrs: { role: 'group', 'aria-label': strings.options } }, [el(doc, 'h3', { text: strings.options }), ...ticks.map((t) => t.node)])

  const trouble = (model: PanelModel, { run }: PanelModule): Trouble | null => {
    if (run.kind === 'stopped') return stoppedTrouble(doc, model, actions)
    const newest = () => linkButton(doc, strings.seeNewest, NEWEST_VERSION, spec.openLink)
    const copy = () => button(doc, pageStrings.copyReport, () => report.copy(spec.report()))
    if (run.kind === 'skipped') {
      const [title, more] = offTexts[run.why]
      return { key: 'skipped', title: strings[title], text: strings[more], controls: () => [newest(), copy()] }
    }
    if (!hasProblem(run)) return null
    const more = () => {
      const node = button(doc, strings.details, () => {
        details.hidden = !details.hidden
        node.setAttribute('aria-expanded', String(!details.hidden))
      })
      node.setAttribute('aria-expanded', 'false')
      return node
    }
    return { key: 'problem', title: strings.problem, text: strings.problemText, controls: () => [more(), copy()] }
  }
  details.hidden = true

  return {
    element: el(doc, 'div', { class: 'inner', attrs: { 'data-feature': module.id } }, [
      el(doc, 'header', { class: 'head' }, [el(doc, 'div', { class: 'titles' }, [heading, state]), toggle]),
      experiment,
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
      const { run } = now
      const isNeedless = run.kind === 'needless' && (now.on || run.only !== null)
      toggle.hidden = isNeedless
      experiment.hidden = !module.experimental || isNeedless
      unavailable.hidden = !isNeedless && !(now.on && run.kind === 'unavailable')
      setText(unavailable, run.kind === 'unavailable' ? run.reason : run.kind !== 'needless' ? '' : run.only ? strings.nothingToDo({ system: systems(run.only) }) : run.reason ?? '')
      if (on !== now.on) look(now.on)
      on = now.on
      for (const { update } of ticks) update(now.options)
      view?.update(values(now.options), now.on)
    },
  }
}
