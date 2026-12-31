import type { Item } from '../../shared/content.ts'

interface Named {
  name: string
  file?: string
}

interface Need {
  name: string
  title?: string
  version?: string
}

export interface Proof {
  file: string
  line: number
  text: string
}

export interface Cause {
  id: string
  what: string
  sure: 'low' | 'medium' | 'high'
  mods?: Named[]
  noticed_in?: Named[]
  needs?: Need[]
  fix: string
  proof: Proof[]
}

export interface Found {
  at: number
  ended: boolean
  report: boolean
  crashed: boolean
  exit?: string
  causes: Cause[]
}

export interface Change {
  do: 'update' | 'turnOff' | 'turnOn'
  item: Item
  mod: string
}

export type Act = Change | { do: 'versions'; item: Item; mod: string } | { do: 'find'; mod: string } | { do: 'java' } | { do: 'installation' }

export interface Rights {
  toggle(item: Item): boolean
  changeVersion(item: Item): boolean
}

export type Part = string | { name: string }

const MOST = 3
const NEEDS = ['missing-mod', 'missing-or-wrong-mod', 'wrong-mod-version']
const PICK_ONE = ['mods-conflict', 'duplicate-mod', 'mods-in-a-circle']
const JAVA = ['wrong-java', 'java-too-new', 'wrong-java-options', 'out-of-memory', 'too-much-memory', 'computer-out-of-memory', 'out-of-code-memory']
const INSTALLATION = ['wrong-loader-version', 'broken-game-file']
const NOT_THE_MOD = ['broken-config']
const IS_A_MOD = ['mod-crashed', 'mods-do-not-fit', 'mixin-failed', 'broke-here', 'mods-conflict', 'ticking-block', 'ticking-entity']
const NEEDS_A_WORD = ['broken-mod-file', 'locked-mod-file', 'wrong-minecraft', 'wrong-loader-mod']
const FOR_AN_AI = /read_log|by halving|Change nothing/
const BROKE_OUTSIDE_JAVA = /0xc|signal: (?:6|11)\b/
const VERSION = /(?<![\w.])\d+(?:\.\d+)+(?:[\w.+-]*\w)?/g

export function asFound(answer: unknown): Found | null {
  const found = answer as Partial<Found> | null
  return typeof found?.at === 'number' && typeof found.crashed === 'boolean' && Array.isArray(found.causes) ? (found as Found) : null
}

export const isSure = ({ causes }: Found): boolean => causes[0]?.sure === 'high'

export const isCrash = (found: Found): boolean => found.crashed && (isSure(found) || found.report || BROKE_OUTSIDE_JAVA.test(found.exit ?? ''))

const fileOf = (path: string) => (path.split(/[\\/]/).at(-1) ?? path).replace(/\.disabled$/i, '')
const letters = (name: string) => name.toLowerCase().replace(/[^\p{L}\d]/gu, '')
export const nameOf = (item: Item): string => item.project?.title ?? fileOf(item.file_name)

const named = (items: Item[], { name, file }: Named) => items.find((item) => file && fileOf(item.file_path ?? item.file_name) === fileOf(file)) ?? items.find((item) => nameOf(item) === name)

const needed = (items: Item[], { name, title }: Need) => {
  const wanted = [name, title].flatMap((one) => (one ? [letters(one)] : []))
  return items.find(({ project_type: type, project }) => type === 'mod' && [project?.slug, project?.title].some((one) => one && wanted.includes(letters(one))))
}

function isOlder(version: string, wanted: string): boolean {
  const [a, b] = [version, wanted].map((text) => (/\d+(?:\.\d+)*/.exec(text)?.[0] ?? '').split('.').map(Number))
  for (let i = 0; a && b && i < b.length; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0)
  return false
}

export function actsFor(cause: Cause, items: Item[], can: Rights): { acts: Act[]; isPick: boolean; saysAll: boolean } {
  const { id, mods = [], needs = [], what } = cause
  if (JAVA.includes(id)) return { acts: [{ do: 'java' }], isPick: false, saysAll: false }
  if (INSTALLATION.includes(id)) return { acts: [{ do: 'installation' }], isPick: false, saysAll: false }
  const update = (item: Item): Act[] => (item.has_update && item.update_version_id && item.project && !item.locked && can.changeVersion(item) ? [{ do: 'update', item, mod: nameOf(item) }] : [])
  if (NEEDS.includes(id)) {
    const has = needs.length === 1 ? / but (\S+) is installed/.exec(what)?.[1] : undefined
    const acts = needs.slice(0, MOST).flatMap((need): Act[] => {
      const item = needed(items, need)
      if (!item) return [{ do: 'find', mod: need.title ?? need.name }]
      const mod = nameOf(item)
      if (!item.enabled) return can.toggle(item) ? [{ do: 'turnOn', item, mod }] : []
      const isTooNew = !!has && !!need.version && !isOlder(has, need.version)
      const newer = isTooNew ? [] : update(item)
      return newer.length || !item.project ? newer : [{ do: 'versions', item, mod }]
    })
    return { acts, isPick: false, saysAll: acts.length > 0 }
  }
  if (NOT_THE_MOD.includes(id)) return { acts: [], isPick: false, saysAll: false }
  const blamed = mods.flatMap((mod) => named(items, mod) ?? []).filter((item) => item.enabled).slice(0, MOST)
  const isPick = PICK_ONE.includes(id) || blamed.length > 1
  const isTwice = new Set(blamed.map(nameOf)).size < blamed.length
  const turnOff = (item: Item): Act[] => (can.toggle(item) ? [{ do: 'turnOff', item, mod: isTwice ? fileOf(item.file_name) : nameOf(item) }] : [])
  const acts = blamed.flatMap((item) => [...(isPick ? [] : update(item)), ...turnOff(item)])
  return { acts, isPick, saysAll: acts.length > 0 && !NEEDS_A_WORD.includes(id) }
}

export function related({ causes }: Found, items: Item[]): Item[] {
  const [cause] = causes
  if (!cause) return []
  return [...[...(cause.mods ?? []), ...(cause.noticed_in ?? [])].map((mod) => named(items, mod)), ...(cause.needs ?? []).map((need) => needed(items, need))].flatMap((item) => item ?? [])
}

export const isSettled = (found: Found, items: Item[]): boolean => / By now .+ is turned off\./.test(found.causes[0]?.what ?? '') || related(found, items).some((item) => Date.parse(item.date_added ?? '') > found.at)

export const partsOf = (text: string): Part[] => text.split(/"([^"]+)"/).map((part, i) => (i % 2 ? { name: part } : part)).filter((part) => part !== '')

const sentences = (text: string) => text.split(/(?<=\.) (?=[A-Z])/)

export const isAboutJava = ({ causes: [cause] }: Found): boolean => !!cause && JAVA.includes(cause.id)

export const isFindable = ({ causes: [cause] }: Found): boolean => !cause || IS_A_MOD.includes(cause.id)

export const isInTheWorld = ({ id }: Cause): boolean => id.startsWith('ticking-')

export function whatHappened(cause: Cause): Part[] {
  const { needs = [] } = cause
  const what = isInTheWorld(cause) && cause.sure !== 'high' ? (sentences(cause.what)[0] ?? '') : cause.what
  const isExact = needs.some(({ version }) => version?.includes('+'))
  const text = isExact ? what : what.replace(/ but (\d[\w.-]*)\+[\w.+-]+ is installed/g, ' but $1 is installed')
  return partsOf(needs.reduce((all, { version }) => (version ? all.replace(`" (version ${version})`, `" ${version}`).replace(`" (${version})`, `" ${version}`) : all), text))
}

export const whatToDo = (cause: Cause): Part[] => partsOf(sentences(cause.fix).filter((sentence) => !FOR_AN_AI.test(sentence) && (cause.sure === 'high' || !isInTheWorld(cause) || /\bworld\b/.test(sentence))).join(' '))

export const seenIn = ({ causes: [cause] }: Found): string[] => [...new Set([...(cause?.mods ?? []), ...(cause?.noticed_in ?? [])].map(({ name }) => name))].slice(0, MOST)

export function marked(line: string, { what, needs = [] }: Cause): Array<{ text: string; isHit: boolean }> {
  const words = [...needs.flatMap(({ version }) => version ?? []), ...(what.match(VERSION) ?? [])].filter((word) => line.includes(word)).sort((a, b) => b.length - a.length)
  if (!words.length) return [{ text: line, isHit: false }]
  const pattern = new RegExp(`((?:requires )?(?:version )?(?:${words.map((word) => word.replace(/[^\w ]/g, '\\$&')).join('|')}))`)
  return line.split(pattern).map((text, i) => ({ text, isHit: i % 2 === 1 })).filter(({ text }) => text)
}

export const personIn = (folder: string): string | null => /[\\/](?:Users|home)[\\/]([^\\/]+)/i.exec(folder)?.[1] ?? null

export const withoutPerson = (text: string, person: string | null): string => (person ? text.replaceAll(new RegExp(`(?<=[\\\\/])${person.replace(/[^\p{L}\d ]/gu, '\\$&')}(?=[\\\\/])`, 'gu'), '{COMPUTER_USERNAME}') : text)
