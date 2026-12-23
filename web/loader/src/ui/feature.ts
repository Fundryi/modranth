import type { ModuleOption } from '../api.ts'
import type { FeatureInfo } from '../modules.ts'
import { optionText, type OptionValue } from '../settings.ts'
import { stateLine } from '../status.ts'
import { el, icon } from './dom.ts'
import type { PanelModule, PanelOption } from './panel.ts'

const PROBLEM_TEXT = 'It is running, but something did not go as planned. Parts of it may be missing.'

export interface FeatureCard {
  id: string
  element: HTMLElement
  heading: HTMLElement
  words: string
  update(module: PanelModule): void
}

export interface FeatureActions {
  toggle(on: boolean): void
  option(id: string, value: OptionValue): void
}

interface OptionRow {
  id: string
  element: HTMLElement
  update(value: OptionValue): void
}

export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text
}

export function troubleText(module: PanelModule): string | null {
  if (!module.on) return null
  const { run } = module
  if (run.kind === 'skipped') return run.text
  if (run.kind === 'unavailable') return run.reason
  return run.kind === 'active' && run.details.length > 0 ? PROBLEM_TEXT : null
}

function optionRow(doc: Document, spec: ModuleOption, set: (value: OptionValue) => void): OptionRow {
  const title = el(doc, 'span', { text: spec.title })
  if (spec.kind === 'choice') {
    const select = el(doc, 'select', {}, spec.choices.map((c) => el(doc, 'option', { text: c.label, attrs: { value: c.value } })))
    select.addEventListener('change', () => set(select.value))
    return {
      id: spec.id,
      element: el(doc, 'label', { class: 'option field-row' }, [title, select]),
      update(value) {
        select.value = String(value)
      },
    }
  }
  if (spec.kind === 'colour') {
    const picker = el(doc, 'input', { attrs: { type: 'color', 'aria-label': spec.title } })
    const clear = el(doc, 'button', { class: 'link small', text: 'Clear', attrs: { type: 'button', 'aria-label': `Clear ${spec.title}` }, onClick: () => set('') })
    picker.addEventListener('input', () => set(picker.value))
    return {
      id: spec.id,
      element: el(doc, 'div', { class: 'option field-row' }, [title, picker, clear]),
      update(value) {
        picker.value = String(value) || '#000000'
        clear.hidden = value === ''
      },
    }
  }
  const box = el(doc, 'input', { attrs: { type: 'checkbox' } })
  box.addEventListener('change', () => set(box.checked))
  return {
    id: spec.id,
    element: el(doc, 'label', { class: 'option' }, [box, title]),
    update(value) {
      box.checked = value === true
    },
  }
}

export function pictureBox(doc: Document, svg: string): HTMLElement | null {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  return root.localName === 'svg' ? el(doc, 'div', { class: 'picture', attrs: { 'aria-hidden': 'true' } }, [doc.importNode(root, true)]) : null
}

export function createFeature(doc: Document, module: PanelModule, info: FeatureInfo, actions: FeatureActions): FeatureCard {
  const { about } = info
  const id = (part: string) => `${module.id}-${part}`
  const what = about.what || module.description
  const heading = el(doc, 'h3', { text: module.title, attrs: { id: id('name'), tabindex: '-1' } })
  const state = el(doc, 'span', { class: 'state', attrs: { id: id('state') } })
  const toggle = el(doc, 'button', { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-labelledby': id('name'), 'aria-describedby': `${id('state')} ${id('what')}` } })
  let on = module.on
  toggle.addEventListener('click', () => {
    actions.toggle(!on)
    if (on && module.options.length > 0) unfold(true)
  })

  const facts: Array<[string, string]> = [
    ...(about.where ? [['Where', about.where] as [string, string]] : []),
    ...(about.network ? [['Internet', about.network] as [string, string]] : []),
    ...(about.login ? [['Login', 'Needs your Modrinth account.'] as [string, string]] : []),
  ]
  const picture = info.picture ? pictureBox(doc, info.picture) : null

  const more = el(doc, 'button', {
    class: 'more',
    attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': id('more') },
    onClick: () => unfold(foldBox.hidden === true),
  })
  const moreText = el(doc, 'span')
  more.append(moreText, icon(doc, 16, [['path', { d: 'M6 9l6 6 6-6' }]]))
  const unfold = (open: boolean) => {
    foldBox.hidden = !open
    more.setAttribute('aria-expanded', String(open))
  }

  const trouble = el(doc, 'p')
  const raw = el(doc, 'pre', { attrs: { id: id('details') } })
  raw.hidden = true
  const details = el(doc, 'button', {
    class: 'link small',
    text: 'Details',
    attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': id('details') },
    onClick() {
      raw.hidden = !raw.hidden
      details.setAttribute('aria-expanded', String(!raw.hidden))
    },
  })
  const troubleBox = el(doc, 'div', { class: 'below trouble' }, [trouble, details, raw])

  const values = (list: PanelOption[]) => Object.fromEntries(list.map((o) => [o.spec.id, optionText(o.value)]))
  const view = module.view?.render(doc, values(module.options), actions.option)
  const rows = view ? [] : module.options.map(({ spec }) => optionRow(doc, spec, (value) => actions.option(spec.id, value)))
  const optionBox = el(doc, 'div', { class: 'options', attrs: { role: 'group', 'aria-label': `Options of ${module.title}` } }, view ? [view.element] : rows.map((r) => r.element))

  const factList = el(doc, 'dl', { class: 'facts' }, facts.flatMap(([name, text]) => [el(doc, 'dt', { text: name }), el(doc, 'dd', { text })]))
  const foldBox = el(doc, 'div', { class: 'below', attrs: { id: id('more') } }, [optionBox, factList])
  foldBox.hidden = true

  const element = el(doc, 'article', { class: picture ? 'feature card pictured' : 'feature card', attrs: { 'aria-labelledby': id('name'), 'data-feature': module.id } }, [
    ...(picture ? [picture] : []),
    el(doc, 'div', { class: 'about' }, [
      el(doc, 'div', { class: 'name' }, [heading, state]),
      el(doc, 'p', { text: what, attrs: { id: id('what') } }),
      more,
    ]),
    toggle,
    troubleBox,
    foldBox,
  ])

  return {
    id: module.id,
    element,
    heading,
    words: [module.title, module.description, what, about.where, ...module.options.map((o) => o.spec.title)].join(' ').toLowerCase(),
    update(next) {
      on = next.on
      const line = stateLine(on, next.run)
      setText(state, line.text)
      state.className = `state ${line.tone}`
      toggle.setAttribute('aria-checked', String(on))
      toggle.classList.toggle('idle', line.tone === 'warn')
      const problem = troubleText(next)
      const lines = [
        ...(next.run.kind === 'skipped' || next.run.kind === 'active' ? next.run.details : []),
        ...(next.clientCalls.length > 0 ? [`Requests with your Modrinth login: ${next.clientCalls.join(', ')}`] : []),
      ]
      troubleBox.hidden = !on || (problem === null && lines.length === 0)
      trouble.hidden = problem === null
      setText(trouble, problem ?? '')
      details.hidden = lines.length === 0
      if (details.hidden) raw.hidden = true
      setText(raw, lines.join('\n'))
      optionBox.hidden = !on || next.options.length === 0
      setText(moreText, optionBox.hidden ? 'More' : 'Options')
      more.setAttribute('aria-label', `${moreText.textContent}: ${module.title}`)
      more.hidden = optionBox.hidden && facts.length === 0
      for (const row of rows) {
        const option = next.options.find((o) => o.spec.id === row.id)
        if (option) row.update(option.value)
      }
      view?.update(values(next.options))
    },
  }
}
