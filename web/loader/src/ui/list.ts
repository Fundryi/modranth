import type { FeatureGroup, FeatureInfo } from '../modules.ts'
import { stateLine, systems } from '../status.ts'
import { defineTexts, text } from '../texts.ts'
import { el } from './dom.ts'
import type { PanelModel, PanelModule } from './panel.ts'
import { button, glyph, pageStrings, setSwitch, setText, switchButton } from './parts.ts'

const strings = defineTexts('list', { notNeeded: 'Not needed', onlyOn: '{system} only' })

export const OVERVIEW = 'overview'
export const SERVER = 'mcp-server'

interface ListSpec {
  modules: PanelModule[]
  features: Record<string, FeatureInfo>
  groups: FeatureGroup[]
  found: string
  setup(model: PanelModel): { name: string; isOwn: boolean }
  open(id: string): void
  toggle(id: string, on: boolean): void
  search(): void
}

interface List {
  element: HTMLElement
  input: HTMLInputElement
  update(model: PanelModel): void
  pick(id: string): void
  filter(hits: Set<string> | null): void
  focus(id: string): void
}

export function createList(doc: Document, spec: ListSpec): List {
  const names = new Map<string, HTMLButtonElement>()
  const row = (id: string, title: string, more: Node[] = []) => {
    const name = button(doc, title, () => spec.open(id), 'name')
    names.set(id, name)
    return el(doc, 'li', { class: 'item' }, [name, ...more])
  }
  const single = (id: string, title: string, kind: string, more: Node[] = []) => el(doc, 'ul', { class: kind }, [row(id, title, more)])

  const features = spec.modules.map((module) => {
    const toggle = switchButton(doc, module.title, (on) => spec.toggle(module.id, on), true)
    const warn = glyph(doc, 'warn')
    warn.setAttribute('class', 'warn')
    const label = module.experimental ? [el(doc, 'span', { class: 'quiet', attrs: { role: 'img', title: pageStrings.experimental, 'aria-label': pageStrings.experimental } }, [glyph(doc, 'flask')])] : []
    const instead = el(doc, 'span', { class: 'small quiet' })
    instead.hidden = true
    return { id: module.id, toggle, warn, instead, element: row(module.id, spec.features[module.id]?.about.short ?? module.title, [...label, toggle, instead]) }
  })
  const groups = spec.groups.map((group) => {
    const own = group.features.flatMap((id) => features.find((f) => f.id === id) ?? [])
    const heading = `list-${group.id}`
    const element = el(doc, 'section', { class: group.major ? 'group major' : 'group' }, [
      el(doc, 'h2', { text: text(`group.${group.id}`), attrs: { id: heading } }),
      el(doc, 'ul', { attrs: { 'aria-labelledby': heading } }, own.map((f) => f.element)),
    ])
    return { element, own }
  })

  const input = el(doc, 'input', { attrs: { type: 'search', placeholder: pageStrings.search, 'aria-label': pageStrings.searchFeatures, autocomplete: 'off', spellcheck: 'false' } })
  const clear = el(doc, 'button', {
    class: 'x',
    attrs: { type: 'button', 'aria-label': pageStrings.clearSearch },
    onClick() {
      input.value = ''
      spec.search()
      input.focus()
    },
  }, [glyph(doc, 'clear')])
  const setup = el(doc, 'span', { class: 'setup' })
  const overview = single(OVERVIEW, pageStrings.overview, 'single', [setup])
  const server = single(SERVER, spec.found, 'single')
  server.hidden = true
  const scroll = el(doc, 'div', { class: 'scroll' }, [overview, server, ...groups.map((g) => g.element)])

  const column = (kind: string) => [...scroll.querySelectorAll<HTMLElement>(kind)].filter((n) => n.getClientRects().length > 0)

  input.addEventListener('input', () => spec.search())
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return
    event.preventDefault()
    column('.name')[0]?.focus()
  })
  scroll.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLElement)) return
    const same = column(event.target.matches('.sw') ? '.sw' : '.name')
    const at = same.indexOf(event.target)
    const next = { ArrowDown: same[at + 1], ArrowUp: same[at - 1], Home: same[0], End: same[same.length - 1] }[event.key]
    if (next) next.focus()
    else if (event.key === 'ArrowUp' && at === 0) input.focus()
    else return
    event.preventDefault()
  })

  return {
    element: el(doc, 'nav', { class: 'index', attrs: { 'aria-label': pageStrings.features } }, [el(doc, 'label', { class: 'field' }, [glyph(doc, 'search'), input, clear]), scroll]),
    input,
    update(model) {
      const { name, isOwn } = spec.setup(model)
      setText(setup, name)
      setup.classList.toggle('own', isOwn)
      for (const { id, toggle, warn, instead } of features) {
        const module = model.modules.find((m) => m.id === id)
        if (!module) continue
        const idle = stateLine(module.on, module.run).tone === 'warn'
        setSwitch(toggle, module.on, idle)
        const { run } = module
        instead.hidden = run.kind !== 'needless' || (!module.on && !run.only)
        toggle.hidden = !instead.hidden
        if (run.kind === 'needless') setText(instead, run.only ? strings.onlyOn({ system: systems(run.only) }) : strings.notNeeded)
        if (idle && !warn.isConnected) toggle.before(warn)
        else if (!idle) warn.remove()
      }
    },
    pick(id) {
      for (const [own, name] of names) {
        name.parentElement?.classList.toggle('picked', own === id)
        if (own === id) name.setAttribute('aria-current', 'true')
        else name.removeAttribute('aria-current')
      }
    },
    filter(hits) {
      clear.hidden = hits === null
      overview.hidden = hits !== null
      server.hidden = !hits?.has(SERVER)
      for (const { element, own } of groups) {
        for (const feature of own) feature.element.hidden = hits !== null && !hits.has(feature.id)
        element.hidden = own.every((f) => f.element.hidden)
      }
    },
    focus: (id) => names.get(id)?.focus(),
  }
}
