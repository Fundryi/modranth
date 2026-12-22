type Rgb = [number, number, number]

export const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

function rgb(hex: string): Rgb {
  const digits = hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1)
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as Rgb
}

const toHex = (channels: number[]) => '#' + channels.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')

export function normalHex(text: string): string | null {
  const value = text.trim().replace(/^#?/, '#')
  return HEX.test(value) ? toHex(rgb(value)) : null
}

export function mixGrey(hex: string, grey: number, amount: number): string {
  return toHex(rgb(hex).map((c) => c * amount + grey * (1 - amount)))
}

export function fade(hex: string, alpha: number): string {
  return `rgba(${rgb(hex).join(', ')}, ${alpha})`
}

export function withLightness(hex: string, lightness: number): string {
  const channels = rgb(hex)
  const sum = Math.max(...channels) + Math.min(...channels)
  return sum === 0 ? mixGrey(hex, 255 * lightness, 0) : toHex(channels.map((c) => (c * lightness * 510) / sum))
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

export const MIN_CONTRAST = 2.5

export function readableOn(background: string, preferred: string): string {
  if (contrast(background, preferred) >= MIN_CONTRAST) return preferred
  return contrast(background, '#000000') >= contrast(background, '#ffffff') ? '#000000' : '#ffffff'
}
