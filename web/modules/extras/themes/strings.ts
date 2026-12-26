import { defineTexts } from '../../../loader/src/texts.ts'

export const TEXT = defineTexts('themes', {
  theme: 'Theme',
  dark: 'Dark',
  light: 'Light',
  darkThemes: 'dark themes',
  lightThemes: 'light themes',
  accent: 'Accent color',
  fromTheme: 'From theme',
  pickAccent: 'Pick an accent color',
  hexAccent: 'Accent color as a hex value',
  clear: 'Clear accent color',
  invalid: 'Enter a hex color, for example #3b82f6.',
  hardToRead: 'This accent is hard to read on the background of the current theme.',
})
