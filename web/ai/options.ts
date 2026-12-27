import { compareVersions } from '../loader/src/facts.ts'

export const OPTIONS = 'options.txt'

type Lines = Map<string, string>

const VERSION = 'version'
const ABOVE_EVERY_VERSION = '99999'
const PRESET = 'graphicsPreset'
const PRESET_SINCE = '1.21.11'
const CUSTOM = '"custom"'
const IN_PRESET = new Set(['ao', 'biomeBlendRadius', 'cloudRange', 'cutoutLeaves', 'entityDistanceScaling', 'entityShadows', 'improvedFog', 'improvedTransparency', 'maxAnisotropyBit', 'menuBackgroundBlurriness', 'mipmapLevels', 'particles', 'prioritizeChunkUpdates', 'renderClouds', 'renderDistance', 'simulationDistance', 'textureFiltering', 'weatherRadius'])
const NUMBER = /^-?\d+(?:\.\d+)?$/

function partsOf(line: string): [key: string, value: string] {
  const at = line.indexOf(':')
  return at > 0 ? [line.slice(0, at).replace('\uFEFF', ''), line.slice(at + 1).replace(/\r$/, '')] : ['', '']
}

export function linesOf(text: string | null): Lines {
  const lines = new Map((text ?? '').split('\n').map(partsOf))
  lines.delete('')
  return lines
}

export function setLines(text: string, wanted: Map<string, string | null>): string {
  const end = text.includes('\r\n') ? '\r' : ''
  const lines = text.split('\n').filter((line) => wanted.get(partsOf(line)[0]) !== null)
  for (const [key, value] of wanted) {
    if (value === null) continue
    const at = lines.map((line) => partsOf(line)[0]).lastIndexOf(key)
    const line = lines[at]
    if (line !== undefined) lines[at] = line.replace(/:[^\r]*/, () => `:${value}`)
    else {
      if (lines.length && lines.at(-1) !== '') lines.push(`${lines.pop()}${end}`, '')
      lines.splice(-1, 0, `${key}:${value}${end}`)
    }
  }
  return lines.join('\n')
}

export function withVersion(next: string, now: string | null): string {
  const version = now === null ? ABOVE_EVERY_VERSION : linesOf(now).get(VERSION)
  return version === undefined || (now === null && linesOf(next).has(VERSION)) ? next : setLines(next, new Map([[VERSION, version]]))
}

export const isEmpty = (text: string): boolean => [...linesOf(text).keys()].every((key) => key === VERSION)

export function changedKeys(now: Lines, next: Lines): string[] {
  return [...new Set([...now.keys(), ...next.keys()])].filter((key) => key !== VERSION && now.get(key) !== next.get(key))
}

export function withCustomPreset(next: string, now: string | null, minecraft: string): string {
  const [before, after] = [linesOf(now), linesOf(next)]
  const [was, preset] = [before.get(PRESET), after.get(PRESET)]
  if (preset === CUSTOM || (preset !== undefined && preset !== was)) return next
  if (was === undefined && preset === undefined && compareVersions(minecraft, PRESET_SINCE) < 0) return next
  return changedKeys(before, after).some((key) => IN_PRESET.has(key) && after.has(key)) ? setLines(next, new Map([[PRESET, CUSTOM]])) : next
}

export function plainValue(value: string): string {
  const bare = value.replace(/^"(.*)"$/, '$1')
  return NUMBER.test(bare) ? String(Number(bare)) : bare
}

const kindOf = (value: string) => (NUMBER.test(value) ? 'number' : value.match(/^(?:"|key\.)/)?.[0])

export const isAlike = (a: string, b: string): boolean => kindOf(a) === kindOf(b)
