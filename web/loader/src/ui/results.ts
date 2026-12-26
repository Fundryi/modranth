import type { FeatureInfo } from '../modules.ts'
import { stateLine } from '../status.ts'
import { defineTexts, inEnglish, text } from '../texts.ts'
import { el } from './dom.ts'
import type { PanelModel, PanelModule } from './panel.ts'
import { button, pageStrings, setSwitch, setText, switchButton } from './parts.ts'

const strings = defineTexts('search', {
  nothing: 'Nothing matches “{query}”',
  found: '{count, plural, one {# feature matches} other {# features match}} “{query}”',
  tryAnother: 'Try a word from a feature, like ads, theme or search.',
  wordsForLogin: 'login account sign in',
})

interface ResultsSpec {
  modules: PanelModule[]
  features: Record<string, FeatureInfo>
  more: { id: string; title: string; text: string; words(): string; open(): void } | null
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

export function createResults(doc: Document, { modules, features, more, open, toggle, clear }: ResultsSpec): Results {
  const wordsOf = ({ id, options }: PanelModule) => {
    const about = features[id]?.about
    return [about?.title, about?.short, about?.what, about?.where, about?.words, about?.login ? strings.wordsForLogin : '', ...options.map((o) => text(`${id}.option.${o.spec.id}.title`))].join(' ')
  }
  const hit = (title: string, text: string, show: () => void, control: HTMLElement[]) =>
    el(doc, 'div', { class: 'hit' }, [el(doc, 'div', { class: 'words' }, [button(doc, title, show, 'open'), el(doc, 'p', { class: 'quiet', text })]), ...control])
  const rows = [
    ...(more ? [{ id: more.id, control: null, words: plain(`${more.words()} ${inEnglish(more.words)}`), element: hit(more.title, more.text, more.open, []) }] : []),
    ...modules.map((module) => {
      const control = switchButton(doc, module.title, (on) => toggle(module.id, on))
      return {
        id: module.id,
        control,
        words: plain(`${wordsOf(module)} ${inEnglish(() => wordsOf(module))}`),
        element: hit(module.title, features[module.id]?.about?.what ?? '', () => open(module.id), [control]),
      }
    }),
  ]
  const heading = el(doc, 'h1', { attrs: { tabindex: '-1' } })
  const none = el(doc, 'div', { class: 'none' }, [el(doc, 'p', { text: strings.tryAnother }), button(doc, pageStrings.clearSearch, clear)])
  const hits = el(doc, 'div', { class: 'hits' }, rows.map((r) => r.element))
  return {
    element: el(doc, 'div', { class: 'inner' }, [el(doc, 'header', { class: 'head', attrs: { 'aria-live': 'polite' } }, [heading]), hits, none]),
    heading,
    find(query) {
      const words = plain(query).split(/\s+/)
      const found = rows.filter((r) => words.every((w) => r.words.includes(w)))
      for (const row of rows) row.element.hidden = !found.includes(row)
      setText(heading, found.length === 0 ? strings.nothing({ query }) : strings.found({ count: found.length, query }))
      hits.hidden = found.length === 0
      none.hidden = found.length > 0
      return new Set(found.map((r) => r.id))
    },
    update(model) {
      for (const { id, control } of rows) {
        const module = model.modules.find((m) => m.id === id)
        if (module && control) setSwitch(control, module.on, stateLine(module.on, module.run).tone === 'warn')
      }
    },
  }
}
