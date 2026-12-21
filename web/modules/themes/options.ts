import { el } from '../../loader/src/ui/dom.ts'
import { contrast, MIN_CONTRAST, normalHex } from './colour.ts'
import type { FeatureManifest } from '../shared/features/contract.ts'
import manifest from './manifest.json'
import { PRESETS, type Theme } from './presets.ts'
import { TEXT } from './strings.ts'

export type ThemeValues = { theme: string; accent: string }

export interface OptionsView {
  element: HTMLElement
  update(values: ThemeValues): void
}

export const OPTIONS_CSS = `
.themes{display:flex;flex-direction:column;gap:8px;margin-top:12px}
.themes h4{margin:0;font-size:14px;font-weight:600;color:var(--m-strong)}
.themes h5{grid-column:1/-1;margin:8px 0 0;font-size:12px;font-weight:500;color:var(--m-quiet)}
.themes .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}
.themes .tile{display:flex;flex-direction:column;gap:6px;min-width:0;padding:6px;border-radius:var(--m-radius-m);text-align:left;font-size:12px;color:var(--m-text);box-shadow:inset 0 0 0 1px var(--m-line)}
.themes .tile:hover{color:var(--m-strong);background:var(--m-control)}
.themes .tile[aria-checked="true"]{color:var(--m-strong);font-weight:600;box-shadow:inset 0 0 0 2px var(--m-brand)}
.themes .tile span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.themes .sample{display:flex;align-items:center;gap:6px;height:36px;padding:0 8px;border-radius:var(--m-radius-s)}
.themes .sample i{height:6px;border-radius:3px}
.themes .sample i:first-child{flex:none;width:14px;height:14px;border-radius:50%}
.themes .sample i:last-child{flex:1}
.themes .accent{display:flex;align-items:center;gap:8px}
.themes .accent h4{flex:1}
.themes .accent input{width:104px;height:32px;margin:0;padding:0 10px;border:0;border-radius:var(--m-radius-s);background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-line);color:var(--m-strong);font:inherit}
.themes .accent input::placeholder{color:var(--m-quiet);opacity:1}
.themes .accent input[aria-invalid="true"]{box-shadow:inset 0 0 0 1px var(--m-warn)}
.themes .accent input[type="color"]{width:40px;padding:4px;cursor:pointer}
.themes .accent input::-webkit-color-swatch-wrapper{padding:0}
.themes .accent input::-webkit-color-swatch{border:0;border-radius:4px}
.themes .btn:disabled{opacity:.5;cursor:default;filter:none}
.themes .note{margin:0;font-size:12px;color:var(--m-warn)}
`

const names = new Map((manifest as FeatureManifest).options?.flatMap((option) => (option.kind === 'choice' ? option.choices.map((choice) => [choice.value, choice.label] as const) : [])))

type SampleColours = [surface: string, edge: string, accent: string, text: string]

const APP_DARK: SampleColours = ['#27292e', '#42444a', '#1bd96a', '#ffffff']
const APP_SAMPLES: Record<string, SampleColours> = {
  'light-mode': ['#f8f8f8', '#dddddd', '#00af5c', '#1a202c'],
  'oled-mode': ['#101013', '#35363c', '#1bd96a', '#ffffff'],
  'retro-mode': ['#232421', '#5a5c58', '#4d9227', '#e6e2d1'],
}

function appSample(doc: Document): SampleColours {
  const mode = Object.keys(APP_SAMPLES).find((name) => doc.documentElement.classList.contains(name))
  return (mode && APP_SAMPLES[mode]) || APP_DARK
}

function sample(doc: Document, [surface, edge, accent, text]: SampleColours): HTMLElement {
  const [dot, line] = [el(doc, 'i'), el(doc, 'i')]
  dot.style.background = accent
  line.style.background = text
  const box = el(doc, 'div', { class: 'sample', attrs: { 'aria-hidden': 'true' } }, [dot, line])
  box.style.background = surface
  box.style.boxShadow = `inset 0 0 0 1px ${edge}`
  return box
}

export function renderOptions(doc: Document, initial: ThemeValues, onChange: (option: keyof ThemeValues, value: string) => void): OptionsView {
  let values = initial
  const applied = (name: string) => normalHex(getComputedStyle(doc.documentElement).getPropertyValue(name))

  const tile = (theme: Theme | null) => {
    const id = theme?.id ?? 'none'
    const button = el(doc, 'button', { class: 'tile', attrs: { type: 'button', role: 'radio' }, onClick: () => change('theme', id) }, [sample(doc, theme ? [theme.surfaces[4], theme.surfaces[6], theme.accent, theme.text.primary] : appSample(doc)), el(doc, 'span', { text: names.get(id) ?? id })])
    return { id, button }
  }
  const stock = tile(null)
  const dark = PRESETS.filter((theme) => theme.base === 'dark').map(tile)
  const light = PRESETS.filter((theme) => theme.base === 'light').map(tile)
  const tiles = [stock, ...dark, ...light]
  const grid = el(doc, 'div', { class: 'grid', attrs: { role: 'radiogroup', 'aria-labelledby': 'themes-title' } }, [
    stock.button,
    el(doc, 'h5', { text: TEXT.dark }),
    ...dark.map((t) => t.button),
    el(doc, 'h5', { text: TEXT.light }),
    ...light.map((t) => t.button),
  ])
  grid.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    const from = tiles.findIndex((t) => t.button.tabIndex === 0)
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? tiles.length - 1 : step ? (from + step + tiles.length) % tiles.length : -1
    const next = tiles[to]
    if (!next) return
    event.preventDefault()
    change('theme', next.id)
    next.button.focus()
  })

  const picker = el(doc, 'input', { attrs: { type: 'color', 'aria-label': TEXT.pickAccent } })
  const hex = el(doc, 'input', { attrs: { type: 'text', 'aria-label': TEXT.hexAccent, 'aria-describedby': 'themes-note', spellcheck: 'false', autocomplete: 'off', maxlength: '7' } })
  const clear = el(doc, 'button', { class: 'btn', text: TEXT.clear, attrs: { type: 'button' }, onClick: () => {
    change('accent', '')
    hex.focus()
  } })
  const note = el(doc, 'p', { class: 'note', attrs: { id: 'themes-note', role: 'status' } })
  picker.addEventListener('input', () => change('accent', picker.value))
  hex.addEventListener('input', () => {
    const value = normalHex(hex.value)
    if (hex.value.trim() === '' || (value && hex.value.trim().replace('#', '').length === 6)) change('accent', value ?? '')
  })
  hex.addEventListener('change', () => {
    const value = normalHex(hex.value)
    if (value || hex.value.trim() === '') {
      hex.value = value ?? ''
      return change('accent', hex.value)
    }
    hex.setAttribute('aria-invalid', 'true')
    note.textContent = TEXT.invalid
  })

  const update = (next: ThemeValues) => {
    values = next
    const current = tiles.find((t) => t.id === values.theme) ?? stock
    for (const { button } of tiles) {
      button.setAttribute('aria-checked', String(button === current.button))
      button.tabIndex = button === current.button ? 0 : -1
    }
    const accent = normalHex(values.accent)
    const brand = applied('--color-brand') ?? '#000000'
    const surface = applied('--surface-3')
    picker.value = accent ?? brand
    if (!accent || normalHex(hex.value) !== accent) hex.value = accent ?? ''
    hex.placeholder = brand
    hex.removeAttribute('aria-invalid')
    clear.disabled = !accent
    note.textContent = accent && surface && contrast(accent, surface) < MIN_CONTRAST ? TEXT.hardToRead : ''
  }
  const change = (option: keyof ThemeValues, value: string) => {
    if (values[option] !== value) onChange(option, value)
    update({ ...values, [option]: value })
  }
  update(initial)

  const element = el(doc, 'div', { class: 'themes' }, [
    el(doc, 'div', { class: 'accent' }, [el(doc, 'h4', { text: TEXT.accent }), picker, hex, clear]),
    note,
    el(doc, 'h4', { text: TEXT.theme, attrs: { id: 'themes-title' } }),
    grid,
  ])
  return { element, update }
}
