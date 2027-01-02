import { decodeBinary } from '../../shared/binary.ts'
import type { Item } from '../../shared/content.ts'
import { escapeRest } from './options.ts'

export interface ShaderMod {
  file: string
  switched: boolean
  needsFile: boolean
}

const IRIS = { id: 'YL57xq9U', file: /^iris-(?:fabric|neoforge|quilt|mc|v?\d)/i }
const OCULUS = { id: 'GchcoXML', file: /^oculus-(?:mc|v?\d)/i }
const OPTIFINE = /(?:^|_)optifine_/i
const OWN_DEFAULTS = ['WwbubTsV', 'WEg59z5b']

const PACK = 'shaderPack'
const ON = 'enableShaders'
const NONE = 'OFF'
const INTERNAL = '(internal)'

export function findShaderMod(items: readonly Item[]): ShaderMod | null {
  const mods = items.filter((item) => item.enabled && item.project_type === 'mod')
  const has = ({ id, file }: { id: string; file: RegExp }) => mods.some((mod) => mod.project?.id === id || (!mod.project && file.test(mod.file_name)))
  const needsFile = mods.some((mod) => OWN_DEFAULTS.includes(mod.project?.id ?? ''))
  if (has(IRIS)) return { file: 'config/iris.properties', switched: true, needsFile }
  if (has(OCULUS)) return { file: 'config/oculus.properties', switched: true, needsFile }
  if (mods.some((mod) => OPTIFINE.test(mod.file_name))) return { file: 'optionsshaders.txt', switched: false, needsFile: true }
  return null
}

function find(text: string, key: string): { start: number; end: number; value: string } | null {
  const found = [...text.matchAll(new RegExp(`(^|[\\r\\n])[ \\t\\f]*${key}(?:[ \\t\\f]*[=:][ \\t\\f]*|[ \\t\\f]+)([^\\r\\n]*)`, 'g'))].at(-1)
  if (!found) return null
  const raw = found[2] ?? ''
  if (/(?:^|[^\\])(?:\\\\)*\\$/.test(raw)) throw new Error(`${key} goes over several lines`)
  const end = found.index + found[0].length
  const letters: Record<string, string> = { t: '\t', n: '\n', r: '\r', f: '\f' }
  const value = raw.replace(/\\(?:u([\da-f]{4})|(.))/gi, (_, code: string | undefined, letter: string) => (code ? String.fromCharCode(parseInt(code, 16)) : (letters[letter] ?? letter)))
  return { start: end - raw.length, end, value }
}

function set(text: string, key: string, value: string): string {
  const found = find(text, key)
  const written = escapeRest(value.replace(/[\\=:#!]/g, '\\$&').replace(/^ /, '\\ '))
  if (found) return text.slice(0, found.start) + written + text.slice(found.end)
  const newLine = /\r?\n/.exec(text)?.[0] ?? '\n'
  return `${text}${text && !/[\r\n]$/.test(text) ? newLine : ''}${key}=${written}${newLine}`
}

export function readShader(file: string, { switched }: ShaderMod): string | null {
  const text = switched ? file : decodeBinary(file).text
  const name = find(text, PACK)?.value ?? ''
  if (!switched && name.trim() === INTERNAL) throw new Error('the shader is the one inside OptiFine')
  if (switched ? !name || name === INTERNAL || find(text, ON)?.value === 'false' : !name.trim() || name.trim() === NONE) return null
  return switched ? name : name.trim()
}

export function writeShader(text: string, { switched }: ShaderMod, name: string | null): string {
  if (!switched) return set(text, PACK, name ?? NONE)
  if (name === null) return set(text, ON, 'false')
  const named = set(text, PACK, name)
  return find(named, ON)?.value === 'false' ? set(named, ON, 'true') : named
}
