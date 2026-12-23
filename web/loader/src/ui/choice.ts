import type { Preset } from '../api.ts'
import { PRESET_MODULES } from '../settings.ts'
import { el } from './dom.ts'
import type { Setting } from './general.ts'
import type { PanelActions, PanelModel } from './panel.ts'

const TITLE = 'Quick choice'
const CHOICES: Array<{ preset: Preset; title: string; text: string }> = [
  { preset: 'no-ads', title: 'No ads', text: 'Ads, upgrade links, Hosting offers and surveys are gone.' },
  { preset: 'keep-ads', title: 'Keep the ads', text: 'Ads pay mod authors too, so you can keep them and still use everything else. The links, offers and surveys are gone.' },
  { preset: 'nothing', title: 'Change nothing yet', text: 'Ads, links, offers and surveys stay as Modrinth ships them.' },
]

const matches = (model: PanelModel, preset: Preset) => Object.entries(PRESET_MODULES[preset]).every(([id, on]) => model.modules.find((m) => m.id === id)?.on === on)

export function createChoice(doc: Document, actions: PanelActions, refresh: () => void): Setting {
  const radios = CHOICES.map(({ preset, title, text }) => {
    const radio = el(doc, 'input', { attrs: { type: 'radio', name: 'preset', value: preset } })
    radio.addEventListener('change', () => {
      const now = actions.model().modules
      for (const [id, on] of Object.entries(PRESET_MODULES[preset])) if (now.find((m) => m.id === id)?.on !== on) actions.setModule(id, on)
      refresh()
    })
    return { preset, radio, row: el(doc, 'label', { class: 'option' }, [radio, el(doc, 'span', {}, [el(doc, 'b', { text: title }), text])]) }
  })
  return {
    element: el(doc, 'div', { class: 'choices', attrs: { role: 'radiogroup', 'aria-label': TITLE } }, radios.map((r) => r.row)),
    words: [TITLE, ...CHOICES.flatMap((c) => [c.title, c.text])].join(' ').toLowerCase(),
    update(model) {
      for (const { preset, radio } of radios) radio.checked = matches(model, preset)
    },
  }
}
