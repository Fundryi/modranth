import type { ModuleManifest } from '../../loader/src/api.ts'
import { el } from '../../loader/src/ui/dom.ts'
import { chooseWithArrows, glyph, setChosen } from '../../loader/src/ui/parts.ts'
import { colourAppTile, themeTile, THEMES_OFF } from '../../loader/src/ui/tile.ts'
import { contrast, MIN_CONTRAST, normalHex } from './colour.ts'
import manifest from './manifest.json'
import { PRESETS } from './presets.ts'
import { TEXT } from './strings.ts'

export type ThemeValues = { theme: string; accent: string }

export interface OptionsView {
  element: HTMLElement
  update(values: ThemeValues, on: boolean): void
}

export const OPTIONS_CSS = `
.themes{display:grid;gap:var(--m-space-6)}
.accent{display:flex;align-items:center;gap:var(--m-space-2)}
.accent input{appearance:none;height:var(--m-control-height);border-radius:var(--m-radius-s);background:var(--m-control)}
.accent .well{width:var(--m-control-height);padding:var(--m-space-1);cursor:pointer}
.accent .well::-webkit-color-swatch-wrapper{padding:0}
.accent .well::-webkit-color-swatch{border:0;border-radius:var(--m-radius-xs)}
.accent .hex{position:relative;width:7rem}
.accent .hex input{width:100%;padding:0 var(--m-space-3);color:var(--m-strong)}
.accent .hex input::placeholder{color:var(--m-strong);opacity:1}
.accent .hex input[aria-invalid="true"]{box-shadow:inset 0 0 0 2px var(--m-warn)}
.accent .x{position:absolute;right:var(--m-space-2);top:var(--m-space-2)}
`

const choices = (manifest as ModuleManifest).options?.flatMap((option) => (option.kind === 'choice' ? option.choices : [])) ?? []

export function renderOptions(doc: Document, initial: ThemeValues, onChange: (option: keyof ThemeValues, value: string) => void): OptionsView {
  let values = initial
  const applied = (name: string) => normalHex(getComputedStyle(doc.documentElement).getPropertyValue(name))

  const tiles = choices.map((choice) => themeTile(doc, choice, () => onChange('theme', choice.value)))
  const buttons = tiles.map((t) => t.button)
  const group = (label: string, own: HTMLElement[]) => el(doc, 'div', { class: 'tiles', attrs: { role: 'radiogroup', 'aria-label': label } }, own)
  const ofBase = (base: string) => tiles.filter((t) => PRESETS.some((p) => p.id === t.value && p.base === base)).map((t) => t.button)

  const picker = el(doc, 'input', { class: 'well', attrs: { type: 'color', 'aria-label': TEXT.pickAccent } })
  const hex = el(doc, 'input', { attrs: { type: 'text', 'aria-label': TEXT.hexAccent, 'aria-describedby': 'themes-note', placeholder: TEXT.fromTheme, spellcheck: 'false', autocomplete: 'off', maxlength: '7' } })
  const clear = el(doc, 'button', { class: 'x', attrs: { type: 'button', 'aria-label': TEXT.clear }, onClick: () => {
    onChange('accent', '')
    hex.focus()
  } }, [glyph(doc, 'clear')])
  const off = el(doc, 'p', { class: 'quiet', text: THEMES_OFF })
  const note = el(doc, 'p', { attrs: { id: 'themes-note', role: 'status' } })
  const say = (text: string) => {
    note.textContent = text
    note.hidden = text === ''
  }
  picker.addEventListener('input', () => onChange('accent', picker.value))
  hex.addEventListener('input', () => {
    const value = normalHex(hex.value)
    if (hex.value.trim() === '' || (value && hex.value.trim().replace('#', '').length === 6)) onChange('accent', value ?? '')
  })
  hex.addEventListener('change', () => {
    const value = normalHex(hex.value)
    if (value || hex.value.trim() === '') {
      hex.value = value ?? ''
      return onChange('accent', hex.value)
    }
    hex.setAttribute('aria-invalid', 'true')
    say(TEXT.invalid)
  })

  const element = el(doc, 'div', { class: 'themes' }, [
    el(doc, 'section', { class: 'part' }, [
      el(doc, 'div', { class: 'top' }, [
        el(doc, 'h2', { text: TEXT.theme }),
        el(doc, 'div', { class: 'accent' }, [el(doc, 'span', { class: 'small quiet', text: TEXT.accent }), picker, el(doc, 'div', { class: 'hex' }, [hex, clear])]),
      ]),
      note,
      off,
      group(TEXT.theme, tiles.filter((t) => t.value === 'none').map((t) => t.button)),
    ]),
    el(doc, 'section', { class: 'part' }, [el(doc, 'h3', { text: TEXT.dark }), group(TEXT.darkThemes, ofBase('dark'))]),
    el(doc, 'section', { class: 'part' }, [el(doc, 'h3', { text: TEXT.light }), group(TEXT.lightThemes, ofBase('light'))]),
  ])
  chooseWithArrows(element, buttons)

  const update = (next: ThemeValues, on: boolean) => {
    values = next
    setChosen(buttons, (tiles.find((t) => t.value === values.theme) ?? tiles[0])?.button)
    for (const tile of tiles) if (tile.value === 'none') colourAppTile(tile, values.theme !== 'none')
    off.hidden = on
    const accent = normalHex(values.accent)
    const surface = applied('--surface-3')
    picker.value = accent ?? applied('--color-brand') ?? '#000000'
    if (!accent || normalHex(hex.value) !== accent) hex.value = accent ?? ''
    hex.removeAttribute('aria-invalid')
    clear.hidden = !accent
    say(accent && surface && contrast(accent, surface) < MIN_CONTRAST ? TEXT.hardToRead : '')
  }
  return { element, update }
}
