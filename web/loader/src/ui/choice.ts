import type { Preset } from '../api.ts'
import { featureCount } from '../status.ts'
import { el } from './dom.ts'
import { setText } from './feature.ts'
import type { PanelActions, PanelModel } from './panel.ts'

export type StartsOn = (preset: Preset, module: string) => boolean

export interface Choice {
  element: HTMLElement
  update(model: PanelModel): void
}

const CHOICES: Array<{ preset: Preset; title: string; text: string }> = [
  { preset: 'no-ads', title: 'Default', text: 'No ads and offers, and more on project pages.' },
  { preset: 'keep-ads', title: 'Default, with ads', text: 'The same, but the ads stay. They pay mod authors too.' },
  { preset: 'nothing', title: 'Everything off', text: 'The app as Modrinth ships it. Switch on what you like.' },
]

export function createChoice(doc: Document, actions: PanelActions, startsOn: StartsOn, refresh: () => void): Choice {
  let undo: { preset: Preset; before: Array<[string, boolean]> } | null = null
  const differing = (model: PanelModel, preset: Preset) => model.modules.filter((m) => m.on !== startsOn(preset, m.id))

  const radios = CHOICES.map(({ preset, title, text }) => {
    const radio = el(doc, 'input', { attrs: { type: 'radio', name: 'preset', value: preset } })
    const count = el(doc, 'span', { class: 'count' })
    radio.addEventListener('change', () => {
      const changing = differing(actions.model(), preset)
      undo = { preset, before: changing.map((m) => [m.id, m.on]) }
      for (const module of changing) actions.setModule(module.id, !module.on)
      refresh()
    })
    return { preset, radio, count, row: el(doc, 'label', { class: 'option' }, [radio, el(doc, 'span', {}, [el(doc, 'b', { text: title }), text, count])]) }
  })

  const heading = el(doc, 'h2', { text: 'Quick choice', attrs: { id: 'choice' } })
  const line = el(doc, 'p', { class: 'small', attrs: { role: 'status' } })
  const back = el(doc, 'button', {
    class: 'link small',
    text: 'Undo',
    attrs: { type: 'button' },
    onClick() {
      const before = undo?.before ?? []
      undo = null
      for (const [id, on] of before) actions.setModule(id, on)
      refresh()
      ;(radios.find((r) => r.radio.checked) ?? radios[0])?.radio.focus()
    },
  })

  return {
    element: el(doc, 'section', { class: 'choice' }, [
      heading,
      el(doc, 'div', { class: 'choices', attrs: { role: 'radiogroup', 'aria-labelledby': 'choice' } }, radios.map((r) => r.row)),
      el(doc, 'div', { class: 'actions' }, [line, back]),
    ]),
    update(model) {
      let now: string | null = null
      for (const { preset, radio, count } of radios) {
        const changes = differing(model, preset).length
        radio.checked = changes === 0
        count.hidden = changes === 0
        setText(count, `Changes ${featureCount(changes)}.`)
        if (changes === 0) now = preset
      }
      if (undo && undo.preset !== now) undo = null
      back.hidden = undo === null
      setText(line, undo ? `${featureCount(undo.before.length)} changed.` : now === null ? 'Now: your own setup.' : '')
      line.hidden = line.textContent === ''
    },
  }
}
