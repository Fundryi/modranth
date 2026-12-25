import type { FeatureInfo } from '../modules.ts'
import { stateLine } from '../status.ts'
import { el } from './dom.ts'
import type { PanelModel, PanelModule } from './panel.ts'
import { button, setSwitch, setText, switchButton } from './parts.ts'

interface ResultsSpec {
  modules: PanelModule[]
  features: Record<string, FeatureInfo>
  open(id: string): void
  toggle(id: string, on: boolean): void
  clear(): void
}

interface Results {
  element: HTMLElement
  heading: HTMLElement
  find(query: string): Set<string>
  update(model: PanelModel): void
}

const plain = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"')

export function createResults(doc: Document, { modules, features, open, toggle, clear }: ResultsSpec): Results {
  const rows = modules.map((module) => {
    const about = features[module.id]?.about
    const control = switchButton(doc, module.title, (on) => toggle(module.id, on))
    return {
      id: module.id,
      control,
      words: plain([module.title, about?.short, about?.what, about?.where, about?.words, about?.login ? 'login account sign in' : '', ...module.options.map((o) => o.spec.title)].join(' ')),
      element: el(doc, 'div', { class: 'hit' }, [el(doc, 'div', { class: 'words' }, [button(doc, module.title, () => open(module.id), 'open'), el(doc, 'p', { class: 'quiet', text: about?.what ?? '' })]), control]),
    }
  })
  const heading = el(doc, 'h1', { attrs: { tabindex: '-1' } })
  const none = el(doc, 'div', { class: 'none' }, [el(doc, 'p', { text: 'Try a word from a feature, like ads, theme or search.' }), button(doc, 'Clear search', clear)])
  const hits = el(doc, 'div', { class: 'hits' }, rows.map((r) => r.element))
  return {
    element: el(doc, 'div', { class: 'inner' }, [el(doc, 'header', { class: 'head', attrs: { 'aria-live': 'polite' } }, [heading]), hits, none]),
    heading,
    find(query) {
      const words = plain(query).split(/\s+/)
      const found = rows.filter((r) => words.every((w) => r.words.includes(w)))
      for (const row of rows) row.element.hidden = !found.includes(row)
      setText(heading, found.length === 0 ? `Nothing matches “${query}”` : `${found.length} ${found.length === 1 ? 'feature matches' : 'features match'} “${query}”`)
      hits.hidden = found.length === 0
      none.hidden = found.length > 0
      return new Set(found.map((r) => r.id))
    },
    update(model) {
      for (const { id, control } of rows) {
        const module = model.modules.find((m) => m.id === id)
        if (module) setSwitch(control, module.on, stateLine(module.on, module.run).tone === 'warn')
      }
    },
  }
}
