const STRING = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y
const PLAIN = /true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const DEEPEST = 512
const SPACE = /[ \t\r\n]*/y

export function jsonError(source: string): number | null {
  const text = source.replace(/^\uFEFF/, '')
  try {
    JSON.parse(text)
    return null
  } catch {}
  let at = 0
  let depth = 0
  const take = (pattern: RegExp): boolean => {
    pattern.lastIndex = at
    const found = pattern.exec(text)
    if (found) at += found[0].length
    return !!found
  }
  const sign = (one: string): boolean => {
    take(SPACE)
    if (text[at] !== one) return false
    at++
    return true
  }
  const closed = () => {
    depth--
    return true
  }
  const list = (end: string, entry: () => boolean): boolean => {
    if (++depth > DEEPEST) return false
    if (sign(end)) return closed()
    while (entry()) {
      if (sign(end)) return closed()
      if (!sign(',')) return false
    }
    return false
  }
  const value = (): boolean => {
    if (sign('{')) return list('}', () => (take(SPACE), take(STRING)) && sign(':') && value())
    if (sign('[')) return list(']', value)
    return take(STRING) || take(PLAIN)
  }
  value()
  take(SPACE)
  return text.slice(0, at).split('\n').length
}
