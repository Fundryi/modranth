import { defineTexts, text as textOf } from '../texts.ts'
import { drawing, el } from './dom.ts'

type TileColours = [ground: string, text: string, accent: string]

export const tileStrings = defineTexts('tile', { themesOff: 'Themes are off. Picking one switches them on.' })

const APP_NOW: TileColours = ['var(--m-raised)', 'var(--m-strong)', 'var(--m-brand)']
const APP_DARK: TileColours = ['#27292e', '#ffffff', '#1bd96a']
const APP_MODES: Record<string, TileColours> = {
  'light-mode': ['#f8f8f8', '#1a202c', '#00af5c'],
  'oled-mode': ['#101013', '#ffffff', '#1bd96a'],
  'retro-mode': ['#232421', '#e6e2d1', '#4d9227'],
}

interface ThemeTile {
  value: string
  button: HTMLButtonElement
}

export function themeTile(doc: Document, choice: { value: string; label: string; swatches?: string[] }, onClick: () => void): ThemeTile {
  const [ground, text, accent] = choice.swatches ?? ['var(--tile-ground)', 'var(--tile-text)', 'var(--tile-accent)']
  const box = (x: number, y: number, width: number, height: number, fill = '', more = {}) => ['rect', { x: String(x), y: String(y), width: String(width), height: String(height), fill, ...more }] as [string, Record<string, string>]
  const sample = drawing(doc, { viewBox: '0 0 96 56' }, [
    box(0, 0, 96, 56, ground),
    box(0, 0, 96, 10, text, { opacity: '.1' }),
    box(0, 10, 14, 46, text, { opacity: '.1' }),
    ['circle', { cx: '7', cy: '20', r: '3', fill: accent ?? '' }],
    box(24, 20, 32, 4, text, { rx: '2' }),
    box(24, 30, 48, 4, text, { rx: '2', opacity: '.45' }),
    box(66, 42, 20, 8, accent, { rx: '4' }),
  ])
  return {
    value: choice.value,
    button: el(doc, 'button', { class: 'tile', attrs: { type: 'button', role: 'radio' }, onClick }, [sample, el(doc, 'span', { class: 'small', text: choice.swatches ? choice.label : textOf(`themes.option.theme.choice.${choice.value}`) })]),
  }
}

export function colourAppTile({ button }: ThemeTile, themed: boolean): void {
  const mode = Object.keys(APP_MODES).find((name) => button.ownerDocument.documentElement.classList.contains(name))
  const [ground, text, accent] = themed ? (mode && APP_MODES[mode]) || APP_DARK : APP_NOW
  button.style.setProperty('--tile-ground', ground)
  button.style.setProperty('--tile-text', text)
  button.style.setProperty('--tile-accent', accent)
}
