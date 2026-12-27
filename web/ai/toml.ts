const SPACE = /[ \t]*/y
const BLANK = /(?:[ \t\r\n]|#[^\n]*)*/y
const LINE_END = /[ \t]*(?:#[^\n]*)?(?:\r?\n|$)/y
const LONG_TEXT = /"""(?:[^"\\]|\\[\s\S]|"{1,2}(?!"))*"{3,5}|'''(?:[^']|'{1,2}(?!'))*'{3,5}/y
const TEXT = /"(?:[^"\\\r\n]|\\(?:[btnfre"\\]|x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}))*"|'[^'\r\n]*'/y
const PLAIN = /(?:true|false|[+-]?(?:inf|nan)|0x[\da-fA-F_]+|0o[0-7_]+|0b[01_]+|\d{4}-\d\d-\d\d(?:[Tt ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:[Zz]|[+-]\d\d:\d\d)?)?|\d\d:\d\d(?::\d\d(?:\.\d+)?)?|[+-]?\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?[\d_]+)?)(?=[\s,\]}#]|$)/y
const BARE_KEY = /[\w-]+/y
const DEEPEST = 256

export function tomlError(source: string): number | null {
  const text = source.replace(/^\uFEFF/, '')
  const defined = new Set<string>()
  const lists = new Map<string, number>()
  let at = 0
  let depth = 0
  let table = ''
  const take = (pattern: RegExp): string | null => {
    pattern.lastIndex = at
    const found = pattern.exec(text)?.[0] ?? null
    at += found?.length ?? 0
    return found
  }
  const sign = (one: string): boolean => {
    if (!text.startsWith(one, at)) return false
    at += one.length
    return true
  }
  const isNew = (name: string): boolean => !defined.has(name) && !!defined.add(name)
  const key = (): string[] | null => {
    const parts: string[] = []
    do {
      take(SPACE)
      const quoted = take(TEXT)
      const part = quoted === null ? take(BARE_KEY) : quoted.slice(1, -1)
      if (part === null) return null
      parts.push(JSON.stringify(part))
      take(SPACE)
    } while (sign('.'))
    return parts
  }
  const list = (end: string, entry: () => boolean): boolean => {
    if (++depth > DEEPEST) return false
    for (take(BLANK); !sign(end); take(BLANK)) {
      if (!entry()) return false
      take(BLANK)
      if (!sign(',') && !text.startsWith(end, at)) return false
    }
    depth--
    return true
  }
  const pair = (name: (parts: string[]) => boolean): boolean => {
    const start = at
    const parts = key()
    if (parts && !name(parts)) {
      at = start
      return false
    }
    return !!parts && sign('=') && value()
  }
  const value = (): boolean => {
    take(SPACE)
    if (sign('[')) return list(']', value)
    if (sign('{')) return list('}', () => pair(() => true))
    return (take(LONG_TEXT) ?? take(TEXT) ?? take(PLAIN)) !== null
  }
  const header = (): boolean => {
    const start = at
    const isList = sign('[[')
    if (!isList) sign('[')
    const parts = key()
    if (!parts || !sign(isList ? ']]' : ']')) return false
    table = parts.reduce((path, part, i) => {
      const name = `${path}.${part}`
      if (isList && i === parts.length - 1) lists.set(name, (lists.get(name) ?? 0) + 1)
      return lists.has(name) ? `${name}#${lists.get(name)}` : name
    }, '')
    if (isList || isNew(`[${table}]`)) return true
    at = start
    return false
  }
  for (take(BLANK); at < text.length; take(BLANK)) {
    const isRead = text[at] === '[' ? header() : pair((parts) => isNew([table, ...parts].join('.')))
    if (!isRead || take(LINE_END) === null) return text.slice(0, at).split('\n').length
  }
  return null
}
