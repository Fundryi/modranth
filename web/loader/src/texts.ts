export type Value = string | number
export type Values = Record<string, Value>
type Make = (values: Record<string, unknown>, count?: number) => unknown[]

interface TextWith {
  (values: Values): string
  parts<N>(values: Record<string, Value | N>): Array<string | N>
}
export type Texts<T extends Record<string, string>> = { readonly [K in keyof T]: T[K] extends `${string}{${string}` ? TextWith : string }

export const ENGLISH = 'en-US'
const NAME = /^\s*(\w+)\s*/
const CHOICE = /^\s*(=\d+|\w+)\s*\{/

const english = new Map<string, string>()
const compiled = new Map<string, Make>()
let languages: Record<string, string> = typeof MODRANTH_LANGUAGES === 'undefined' ? {} : MODRANTH_LANGUAGES
let translated: Record<string, string> = {}
let current = ENGLISH

export const language = () => current
export const forIntl = () => (current === ENGLISH ? 'en-GB' : current)
export const allEnglish = (): ReadonlyMap<string, string> => english

export function perLocale<T>(make: (locale: string) => T): (locale?: string) => T {
  const made = new Map<string, T>()
  return (locale = forIntl()) => {
    const known = made.get(locale) ?? make(locale)
    made.set(locale, known)
    return known
  }
}

const numbers = perLocale((locale) => new Intl.NumberFormat(locale))

const closest = (wanted: string): string => {
  const codes = Object.keys(languages)
  const base = (code: string) => code.toLowerCase().replace(/^(?!zh)(\w+)-.*/, '$1')
  return codes.find((code) => code.toLowerCase() === wanted.toLowerCase()) ?? codes.find((code) => base(code) === base(wanted)) ?? ENGLISH
}

export function setLanguage(wanted: string): boolean {
  const next = closest(wanted)
  if (next === current) return false
  translated = next === ENGLISH ? {} : (JSON.parse(languages[next] ?? '{}') as Record<string, string>)
  current = next
  compiled.clear()
  return true
}

export function useLanguages(all: Record<string, Record<string, string>>): void {
  languages = Object.fromEntries(Object.entries(all).map(([code, texts]) => [code, JSON.stringify(texts)]))
  current = ENGLISH
  translated = {}
  compiled.clear()
}

export function inEnglish<T>(make: () => T): T {
  const before = { current, translated }
  current = ENGLISH
  translated = {}
  compiled.clear()
  try {
    return make()
  } finally {
    ;({ current, translated } = before)
    compiled.clear()
  }
}

export function compile(text: string, locale: string, used = new Set<string>()): Make {
  let at = 0
  const fail = (why: string): never => {
    throw new Error(`${why} at ${at} in "${text}"`)
  }
  const sequence = (inside: boolean, counting: boolean): Make => {
    const nodes: Array<string | Make> = []
    let plain = ''
    const flush = () => {
      if (plain) nodes.push(plain)
      plain = ''
    }
    for (;;) {
      const char = text[at]
      if (char === undefined || char === '}') {
        if ((char === undefined) === inside) fail(inside ? 'missing }' : 'extra }')
        flush()
        return (values, count) => nodes.flatMap((node) => (typeof node === 'string' ? [node] : node(values, count)))
      }
      at++
      if (char === '{') {
        flush()
        nodes.push(placeholder())
      } else if (char === '#' && counting) {
        flush()
        nodes.push((_values, count = 0) => [numbers(locale).format(count)])
      } else {
        if (char === "'" && text[at] === "'") at++
        plain += char
      }
    }
  }
  const placeholder = (): Make => {
    const name = NAME.exec(text.slice(at)) ?? fail('no name after {')
    at += name[0].length
    const key = name[1] ?? ''
    used.add(key)
    if (text[at] === '}') {
      at++
      return (values) => {
        const value = values[key]
        return [typeof value === 'number' ? numbers(locale).format(value) : (value ?? `{${key}}`)]
      }
    }
    const kind = /^,\s*(plural|select)\s*,/.exec(text.slice(at)) ?? fail('expected } or plural or select')
    at += kind[0].length
    const plural = kind[1] === 'plural'
    const choices = new Map<string, Make>()
    for (let choice = CHOICE.exec(text.slice(at)); choice; choice = CHOICE.exec(text.slice(at))) {
      at += choice[0].length
      choices.set(choice[1] ?? '', sequence(true, plural))
      at++
    }
    const other = choices.get('other') ?? fail('no "other"')
    while (/\s/.test(text[at] ?? '')) at++
    if (text[at] !== '}') fail('missing }')
    at++
    const rules = plural ? new Intl.PluralRules(locale) : null
    return (values, count) => {
      const value = values[key]
      const chosen = rules ? (choices.get(`=${Number(value)}`) ?? choices.get(rules.select(Number(value)))) : choices.get(String(value))
      return (chosen ?? other)(values, rules ? Number(value) : count)
    }
  }
  return sequence(false, false)
}

function partsOf(key: string): Make {
  const known = compiled.get(key)
  if (known) return known
  const source = english.get(key) ?? key
  let node: Make
  try {
    const own = translated[key]
    node = own === undefined ? compile(source, 'en-GB') : compile(own, forIntl())
  } catch {
    node = compile(source, 'en-GB')
  }
  compiled.set(key, node)
  return node
}

export const text = (key: string, values: Values = {}): string => partsOf(key)(values).join('')

export function addEnglish(scope: string, texts: Record<string, string>): void {
  for (const [name, value] of Object.entries(texts)) english.set(`${scope}.${name}`, value)
}

export function defineTexts<const T extends Record<string, string>>(scope: string, texts: T): Texts<T> {
  addEnglish(scope, texts)
  const result = {}
  for (const [name, value] of Object.entries(texts)) {
    const key = `${scope}.${name}`
    const withValues = Object.assign((values: Values) => text(key, values), { parts: (values: Record<string, unknown>) => partsOf(key)(values) })
    Object.defineProperty(result, name, { enumerable: true, get: () => (value.includes('{') ? withValues : text(key)) })
  }
  return result as Texts<T>
}

const lists = perLocale((locale) => new Intl.ListFormat(locale, { type: 'conjunction' }))
export const listed = (names: readonly string[]): string => lists().format(names)
