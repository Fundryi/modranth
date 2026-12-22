import { AWARDS, BASES, type Base, type Variables } from './base.ts'
import { fade, mixGrey, readableOn, withLightness } from './colour.ts'
import type { Theme } from './presets.ts'

const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]

function scale(name: string, colour: string, base: Base): Variables {
  const own = STEPS.indexOf(base === 'light' ? 600 : 500)
  return Object.fromEntries(STEPS.map((step, i) => [`--color-${name}-${step}`, i <= own ? mixGrey(colour, 255, 1 - (own - i) / (own + 0.5)) : mixGrey(colour, 0, 1 - (i - own) * 0.14)]))
}

function tints(name: string, colour: string, base: Base): Variables {
  return {
    ...scale(name, colour, base),
    [`--color-${name}`]: colour,
    [`--color-${name}-highlight`]: fade(colour, 0.25),
    [`--color-${name}-bg`]: fade(colour, base === 'dark' ? 0.2 : 0.1),
    [`--color-${name}-stroke`]: mixGrey(colour, 0, base === 'dark' ? 0.5 : 0.65),
  }
}

function accentVariables(accent: string, base: Base, text: string): Variables {
  const dark = base === 'dark'
  const low = dark ? fade(mixGrey(accent, 0, 0.16), 0.2) : fade(accent, 0.1)
  const high = dark ? fade(mixGrey(accent, 0, 0.63), 0.1) : fade(accent, 0.07)
  const foot = `color-mix(in srgb, ${dark ? mixGrey(accent, 0, 0.16) : accent} ${dark ? 20 : 10}%, var(--surface-1))`
  const pale = mixGrey(accent, 255, 0.3)
  return {
    ...tints('green', accent, base),
    '--color-brand': accent,
    '--color-brand-highlight': fade(accent, 0.25),
    '--color-brand-shadow': fade(accent, 0.7),
    '--color-brand-stroke': 'var(--color-green-stroke)',
    '--color-accent-contrast': text,
    '--brand-gradient-bg': `linear-gradient(0deg, ${low} 0%, ${high} 100%)`,
    '--brand-gradient-strong-bg': dark ? `linear-gradient(270deg, ${mixGrey(accent, 8, 0.04)} 10%, ${mixGrey(accent, 18, 0.06)} 100%)` : `linear-gradient(270deg, ${fade(accent, 0.175)} 0%, ${fade(accent, 0.12)} 100%)`,
    '--brand-gradient-border': dark ? fade(mixGrey(accent, 255, 0.5), 0.08) : fade(mixGrey(accent, 0, 0.3), 0.15),
    '--brand-gradient-fade-out-color': `linear-gradient(to bottom, transparent, ${foot} ${dark ? 80 : 70}%)`,
    '--loading-bar-gradient': `linear-gradient(to right, ${accent} 0%, ${fade(accent, 0.5)} 100%)`,
    '--splash-tint-top': dark ? fade(mixGrey(accent, 0, 0.6), 0.275) : fade(pale, 0.465),
    ...(dark ? {} : { '--splash-overlay': fade(pale, 0.315) }),
  }
}

function themeVariables(theme: Theme): Variables {
  const { base, surfaces, text, colors } = theme
  const dark = base === 'dark'
  const names = ['1', '1-5', '2', '2-5', '3', '4', '5']
  return {
    ...BASES[base],
    ...Object.fromEntries(names.map((name, i) => [`--surface-${name}`, surfaces[i] ?? ''])),
    ...Object.assign({}, ...Object.entries(colors).map(([name, colour]) => tints(name, colour, base))),
    ...tints('gray', text.tertiary, base),
    '--color-text-primary': text.primary,
    '--color-text-default': text.default,
    '--color-text-tertiary': text.tertiary,
    '--color-divider-dark': theme.divider,
    '--color-scrollbar': dark ? 'var(--surface-5)' : theme.divider,
    '--color-gradient-button-bg': `linear-gradient(180deg, ${surfaces[5]} 0%, ${surfaces[6]} 100%)`,
    '--color-ad': fade(colors.purple, 0.2),
    '--color-ad-raised': fade(colors.purple, 0.5),
    '--splash-tint-bottom': dark ? fade(mixGrey(colors.blue, 0, 0.25), 0.5) : fade(mixGrey(colors.blue, 255, 0.35), 0.56),
    ...(dark ? { '--splash-overlay': fade(surfaces[0], 0.64) } : {}),
  }
}

const block = (selector: string, values: Variables) => `${selector}{${Object.entries(values).map(([name, value]) => `${name}:${value}`).join(';')}}`

const MODES = [
  { classes: ['light-mode'], base: 'light', text: '#ffffff' },
  { classes: ['dark-mode', 'oled-mode'], base: 'dark', text: '#000000' },
  { classes: ['retro-mode'], base: 'dark', text: '#ffffff' },
] as const

const activeTab = (root: string) => `${root} .tab-frame:not([data-color="neutral"]) .tab-frame-active{background-color:color-mix(in srgb,var(--tab-frame-color) 30%,var(--surface-3))}`
const activeTabText = (root: string, colour: string) => `${root} .tab-frame [class*="text-[#118741]"]{color:${colour}}`
const LIGHT_TAB_TEXT = 'color-mix(in srgb,var(--tab-frame-color) 75%,var(--color-contrast))'

function themeCss(root: string, theme: Theme, accent: string | null): string {
  const { base, surfaces } = theme
  const other = base === 'light' ? 'dark' : 'light'
  const shade = (lightness: number, alpha: number) => fade(withLightness(surfaces[0], lightness), alpha)
  const values = { ...themeVariables(theme), ...accentVariables(accent ?? theme.accent, base, accent ? readableOn(accent, theme.accentContrast) : theme.accentContrast) }
  return [
    block(`${root},${root} .splash-screen`, values),
    `${root} .splash-screen${base === 'light' ? ':not(.light-mode)' : '.light-mode'}{--splash-cube-opacity:0}`,
    `${root} .modal-overlay.standard{background:linear-gradient(${shade(0.15, 0.52)} 0%,${shade(0.08, 0.95)} 100%)}`,
    activeTab(root),
    activeTabText(root, base === 'light' ? LIGHT_TAB_TEXT : 'var(--tab-frame-color)'),
    `${root} .tab-frame [class*="text-[#474c54]"]{color:var(--color-base)}`,
    `${root} .motd-renderer{filter:${base === 'light' ? 'brightness(.75)' : 'none'}}`,
    `${root} .background-pattern.${base}-pattern{display:block}`,
    `${root} .background-pattern.${other}-pattern{display:none}`,
    `${root} [class*="[.light-mode_&]:block"]{display:${base === 'light' ? 'block' : 'none'}}`,
    `${root} [class*="[.light-mode_&]:hidden"]{display:${base === 'light' ? 'none' : 'block'}}`,
    `${root} [class*="[.light-mode_&]:shadow-none"]{box-shadow:${base === 'light' ? 'none' : '0 5px 8px rgba(0,0,0,.03),0 2px 4px rgba(0,0,0,.03)'}}`,
    `${root} .dot-pattern[class*="top-[-31px]"]{opacity:${base === 'light' ? 1 : 0.1}}`,
    block(`${root} .game-awards-nominee-card`, AWARDS[base]),
    `${root} .markdown-body img[src$="#gh-${base}-mode-only"]{display:inline-block}`,
    `${root} .markdown-body img[src$="#gh-${other}-mode-only"]{display:none}`,
  ].join('\n')
}

function accentCss(root: string, accent: string): string {
  return [
    ...MODES.map(({ classes, base, text }) => block(classes.flatMap((name) => [`${root}.${name}`, `${root} .splash-screen.${name}`]).join(','), accentVariables(accent, base, readableOn(accent, text)))),
    activeTab(root),
    activeTabText(`${root}.light-mode`, LIGHT_TAB_TEXT),
  ].join('\n')
}

export function buildCss(root: string, theme: Theme | null, accent: string | null): string {
  if (theme) return themeCss(root, theme, accent)
  return accent ? accentCss(root, accent) : ''
}
