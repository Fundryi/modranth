const HIDDEN = '{REDACTED}'
const PLACES = ['REDACTED', 'DISCORD_WEBHOOK', 'COMPUTER_USERNAME', 'COMPUTER_NAME', 'MINECRAFT_USERNAME', 'MINECRAFT_UUID', 'MINECRAFT_ACCESS_TOKEN', 'AUTH_TOKEN', 'REFRESH_TOKEN', 'IPV4_ADDRESS', 'IPV6_ADDRESS', 'SERVER_ADDRESS'].join('|')
export const REPLACED = new RegExp(`\\{(?:${PLACES})\\}`)
const ALL_REPLACED = new RegExp(REPLACED, 'g')
const STARTS_REPLACED = new RegExp(`^${REPLACED.source}`)

const WEAK = 1
const STRONG = 2
const PASSWORD = 3
type Level = 0 | typeof WEAK | typeof STRONG | typeof PASSWORD

const WEBHOOK = /https?:\/\/(?:[a-z\d-]+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/[^\s"',]+/gi
const SHAPES = [
  /(https:\/\/hooks\.slack\.com\/services\/)[^\s"',]+/gi,
  /(:\/\/[^\s:@/"']*:)[^\s@"']{1,256}(?=@)/g,
  /(\bBearer[ \t]+)[\w.~+/=-]{16,}/gi,
  /()\b(?:gh[opusr]_\w{30,}|github_pat_\w{30,}|mr[aeop]_\w{30,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|AKIA[A-Z\d]{16}|[MNO][\w-]{22,27}\.[\w-]{6}\.[\w-]{27,}|\d{8,10}:[\w-]{35})(?![\w-])/g,
]
const PEM = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g

const MAYBE = /pass|pwd|pw|token|secret|webhook|credential|key|authorization/i
const PASSWORDS = /(?:password|passwd|passphrase|passcode)s?$|^(?:pwd|pw)$/
const SECRETS = /(?:token|secret|webhook|credential|(?:api|private|secret|access|auth|licen[cs]e)key)s?$|^authorization$/
const PASS = /^pass$|(?:^| )(?:db|database|jdbc|mysql|mariadb|sql|postgres|mongo|mongodb|redis|rcon|smtp|mail|ftp|sftp|proxy|user|login|admin|server|keystore) pass$/
const KEYS = /(?:^| )(?:api|private|secret|access|auth|encryption|signing|master|session|client|app|bot|licen[cs]e|webhook|service|account|server|rcon) keys?$/
const AFTER = /^(?:values?|strings?|texts?|here|urls?|uris?|lists?|raw|plain|hash|base)?$/
const VALUE = /^["']?(?:values?|keys?|secrets?|data|strings?|texts?|urls?|uris?|lists?|ids?)["']?$/i

const PLAIN = /^(?:true|false|null|nil|none|undefined|on|off|yes|no|~)$/i
const KEYBIND = /^key\.(?:keyboard|mouse)\./
const NUMBER = /^[-+]?[\d._]+$/
const RESOURCE = /^[\w.-]+:(?!\/\/)[a-z\d_./-]*$/
const LONG_NUMBER = 8
const LONGEST_KEY = 200
const LONGEST_VALUE = 1024

const DATA = /\.(?:json[5c]?|toml|snbt|mcmeta)$/i
const CODE = /\.(?:[cm]?[jt]s|zs|groovy)$/i
const XML = /\.xml$/i
const YAML = /\.ya?ml$/i
const SECTIONS = /\.(?:toml|ini|cfg|conf|properties|txt)$/i

const QUOTED = '"""[\\s\\S]*?(?:"""|$)|\'\'\'[\\s\\S]*?(?:\'\'\'|$)|`[^`]*`|"(?:[^"\\\\\\r\\n]|\\\\.)*"?|\'(?:[^\'\\\\\\r\\n]|\\\\.)*\'?'
const KEY = /(?<![\w.-])((?:(?:api|private|secret|access|auth|encryption|licen[cs]e) )?[\w.-]+)\\*["']?[ \t]*(?:[:=]{1,3}(?!>)|(?=[<{]))[ \t]*/gi
const PART = new RegExp(`${REPLACED.source}|${QUOTED}|\\w[\\w+.-]*://[^\\s,\\]}"'\`]+|/\\*[\\s\\S]*?(?:\\*/|$)|(?:#|(?<![^\\s,[\\]{}"'])//)[^\\r\\n]*|[^\\s,:=[\\]{}"'\`#][^\\s,:=[\\]{}"'\`]*|[\\s\\S]`, 'g')
const HEADER = /^[ \t]*\[{1,2}([\w.\-"' ]+)\]{1,2}[ \t]*(?:[#;].*)?$/
const REMARK = /(?:^|\s)(?:#|\/\/)|^\s*(?:;|\*|<!--)/
const LEAF = /^("[^"]*"|'[^']*'|[\w.-]+)[ \t]*[:=][ \t]*/
const ELEMENT = /<([\w:.-]+)(\s[^<>]*)?>((?:<!\[CDATA\[)?)([^<]*?)(?:\]\]>)?<\//g
const ELEMENT_NAME = /\s(?:key|name|id)=["']([^"']+)["']/
const TAG = /<[\w:.-]+(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))+/g
const TAG_VALUE = /\svalue\s*=\s*(?:"([^"]*)"|'([^']*)')/d
const MULTILINE = /"(?:[^"\\]|\\[\s\S])*"|'(?:[^']|'')*'/y

export function levelOf(name: string): Level {
  const key = name.slice(-LONGEST_KEY)
  if (!MAYBE.test(key)) return 0
  const words = key.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/).map((word) => word.replace(/\d+$/, ''))
  let level: Level = 0
  let end = words.length
  while (end > 1 && AFTER.test(words[end - 1] ?? '')) end--
  for (const [i, word] of words.entries()) {
    const until = words.slice(0, i + 1).join(' ').trim()
    const last = i === end - 1
    if (PASSWORDS.test(word) || PASS.test(until)) level = last ? PASSWORD : STRONG
    else if (SECRETS.test(word) || KEYS.test(until)) level = Math.max(level, last ? STRONG : WEAK) as Level
  }
  return level
}

function isSecret(value: string, level: Level, isBare: boolean): boolean {
  const start = value.slice(0, LONGEST_VALUE)
  const own = (start.includes('{') ? start.replace(ALL_REPLACED, '') : start).trim()
  if (!own || (own !== start.trim() && !/[\p{L}\d]/u.test(own))) return false
  const plain = isBare ? own.replace(/(?<!\s)(?:\s*[,}\]]|\s+[#;])[\s\S]*/, '') : own
  if (PLAIN.test(plain) || KEYBIND.test(plain)) return false
  if (NUMBER.test(plain)) return level === PASSWORD || (level === STRONG && plain.replace(/\D/g, '').length >= LONG_NUMBER)
  return level > WEAK || (level === WEAK && /\d/.test(own) && !/\s/.test(own) && !RESOURCE.test(own))
}

function seek(find: (at: number) => number): (at: number) => number {
  let from = 0
  let to = -1
  return (at) => {
    if (at < from || at > to) [from, to] = [at, find(at)]
    return to
  }
}

const inside = (key: string, level: Level): Level => (level === PASSWORD || VALUE.test(key) ? level : (Math.min(level, WEAK) as Level))

export function hideSecrets(source: string, file: string): string {
  const hideLinesOf = (part: string) => part.replace(/[^\r\n]+/g, HIDDEN)
  const text = SHAPES.reduce((now, shape) => now.replace(shape, `$1${HIDDEN}`), source.replace(WEBHOOK, '{DISCORD_WEBHOOK}').replace(PEM, hideLinesOf))
  const isCode = CODE.test(file)
  const isData = DATA.test(file)
  const isYaml = YAML.test(file)
  const quoted = new RegExp(QUOTED, 'y')
  const part = new RegExp(PART)
  const spans: Array<[number, number]> = []
  let groupEnd = 0
  let listEnd = 0
  const scanned: Record<number, number> = {}

  const indexFrom = (pattern: RegExp) => (at: number) => {
    pattern.lastIndex = at
    return pattern.exec(text)?.index ?? text.length
  }
  const newline = seek(indexFrom(/\n/g))
  const quote = seek(indexFrom(/["'`]/g))
  const commentEnd = seek(indexFrom(/\*\//g))
  const lineEnd = (at: number) => {
    const end = newline(at)
    return text[end] === '\n' && text[end - 1] === '\r' && end > at ? end - 1 : end
  }
  const nextLine = (at: number) => Math.min(newline(at) + 1, text.length)
  let line = { from: 0, to: -1, remark: 0 }
  const lineOf = (at: number) => {
    if (at < line.from || at > line.to) {
      const from = text.lastIndexOf('\n', at - 1) + 1
      const to = newline(at)
      const remark = REMARK.exec(text.slice(from, to))
      line = { from, to, remark: remark ? from + remark.index + remark[0].length : Infinity }
    }
    return line
  }
  const hide = (from: number, to: number, level: Level, isBare = false) => {
    for (let start = from; start < to; start = nextLine(start)) {
      const end = Math.min(to, lineEnd(start))
      const last = spans.at(-1)
      if (last && start >= last[0] && end <= last[1]) continue
      const own = text.slice(start, end).trimStart()
      const at = end - own.length
      const shown = own.trimEnd()
      if (isSecret(shown, level, isBare)) spans.push([at, at + shown.length])
    }
  }
  const hideString = (at: number, level: Level, isInGroup = false): number => {
    quoted.lastIndex = at
    let found = quoted.exec(text)?.[0]
    if (!found) return at
    if (isYaml && !isInGroup && !/^("|').*\1$/s.test(found)) {
      MULTILINE.lastIndex = at
      found = MULTILINE.exec(text)?.[0] ?? found
    }
    const mark = /^("""|'''|["'`])/.exec(found)?.[0] ?? ''
    const isClosed = found.length >= 2 * mark.length && found.endsWith(mark)
    const end = at + found.length
    if (!isClosed || (!isInGroup && !isData && !isCode && /[^\s,;}\])>/?&#"'`]/.test(text[end] ?? ' '))) {
      const until = Math.max(end, lineEnd(end))
      hide(at + mark.length, until, level)
      return until
    }
    hide(at + mark.length, end - mark.length, level)
    return end
  }
  const hideGroup = (at: number, level: Level) => {
    if (at < groupEnd) return
    const levels = [level]
    let key = ''
    let isValue = false
    part.lastIndex = at
    for (let found = part.exec(text); found; found = part.exec(text)) {
      const [one] = found
      const from = found.index
      const end = from + one.length
      const here = levels.at(-1) ?? level
      groupEnd = end
      if (one === ',' || (one === '\n' && isValue)) {
        key = ''
        isValue = false
      } else if (one === '[' || one === '{') {
        levels.push(Math.max(here, levelOf(key)) as Level)
        key = ''
        isValue = false
      } else if (one === ']' || one === '}') {
        levels.pop()
        if (levels.length === 1) return
      } else if (/^(?:#|\/[/*])/.test(one)) hide(from, end, /["'`]/.test(one) ? here : WEAK)
      else if (/^[^\s,:=]/.test(one) && !STARTS_REPLACED.test(one)) {
        const sign: RegExpExecArray | null = isValue ? null : /^\s*([:=])(\s?)/.exec(text.slice(end, end + 80))
        if (sign) {
          key = one
          isValue = sign[1] === '=' || sign[2] !== ''
        } else {
          const own = key ? (Math.max(inside(key, here), levelOf(key)) as Level) : here
          if (/^["'`]/.test(one)) hideString(from, own, true)
          else hide(from, end, own)
        }
      }
    }
  }
  const hideLine = (at: number, level: Level, isText: boolean) => {
    const end = lineEnd(at)
    const [lead = ''] = /^\s*(?:#+[ \t]*)?(?:-[ \t]+)*/.exec(text.slice(at, end)) ?? []
    const from = at + lead.length
    const key = isText ? null : LEAF.exec(text.slice(from, end))
    const start = from + (key?.[0].length ?? 0)
    const own = lead.includes('#') ? (Math.min(level, WEAK) as Level) : key ? (Math.max(inside(key[1] ?? '', level), levelOf(key[1] ?? '')) as Level) : level
    if (isText) hide(start, end, own)
    else if (/["'`]/.test(text[start] ?? '')) hideString(start, own)
    else if (/[[{]/.test(text[start] ?? '') && !STARTS_REPLACED.test(text.slice(start, end))) hideGroup(start, own)
    else hide(start, end, own, true)
  }
  const hideBlock = (at: number, level: Level, isText: boolean) => {
    const column = /^[\s-]*/.exec(text.slice(lineOf(at).from, at))?.[0].length ?? 0
    for (let line = nextLine(at); line < text.length; line = nextLine(line)) {
      const content = text.slice(line, lineEnd(line))
      if (!content.trim()) continue
      const indent = content.search(/\S/)
      if (indent < column || (indent === column && !/^\s*- /.test(content))) return
      hideLine(line, level, isText)
    }
  }
  const hideList = (at: number, level: Level) => {
    if (at < listEnd) return
    for (listEnd = nextLine(at); listEnd < text.length && !/^\s*>/.test(text.slice(listEnd, lineEnd(listEnd))); listEnd = nextLine(listEnd)) hide(listEnd, lineEnd(listEnd), level)
  }
  const afterComments = (from: number): number => {
    let at = from
    for (;;) {
      if (/\s/.test(text[at] ?? '')) at++
      else if (text.startsWith('/*', at)) at = Math.min(commentEnd(at + 2) + 2, text.length)
      else if (text.startsWith('//', at)) at = nextLine(at)
      else return at
    }
  }
  const hideValue = (key: number, at: number, level: Level) => {
    const end = lineEnd(at)
    const rest = text.slice(at, end)
    const first = text[at] ?? ''
    const isRemark = lineOf(key).remark <= key
    const said = !isRemark ? level : /\s/.test(rest.slice(0, LONGEST_VALUE).trim()) ? 0 : level === PASSWORD ? level : WEAK
    const goesOn = isYaml && !isRemark
    const escaped = /^\\+(["'])/.exec(rest)
    if (escaped) {
      const close = rest.indexOf(`\\${escaped[1]}`, escaped[0].length)
      hide(at, close < 0 ? end : at + close + 2, level)
    } else if (/["'`]/.test(first)) {
      hideString(at, level)
      if (goesOn) hideBlock(at, level, true)
    } else if (/^<[ \t]*$/.test(rest)) hideList(at, level)
    else if (/[[{]/.test(first) && !STARTS_REPLACED.test(rest)) hideGroup(at, level)
    else if (isCode) {
      if (at < (scanned[level] ?? 0)) return
      scanned[level] = end
      for (const { index } of rest.matchAll(new RegExp(QUOTED, 'g'))) hideString(at + index, level)
    } else if (isData) {
      const next = afterComments(at)
      if (next !== at) hideValue(key, next, level)
      else hide(at, Math.min(quote(at), end), said, true)
    } else if (/^(?:[|>][-+\d]*|[&!]\S+(?!\S))?[ \t]*(?:#.*)?$/.test(rest)) {
      if (!isRemark) hideBlock(at, level, /^[|>]/.test(rest))
    } else {
      let until = end
      if (at >= (scanned[level] ?? 0)) while (text[until - 1] === '\\' && until < text.length) until = lineEnd(nextLine(until))
      if (until > end) scanned[level] = until
      hide(at, until, said, true)
      if (goesOn) hideBlock(at, level, true)
    }
  }

  for (const found of text.matchAll(KEY)) {
    const [from, to] = spans.at(-1) ?? [0, 0]
    if (found.index >= from && found.index + found[0].length < to) continue
    const level = levelOf(found[1] ?? '')
    if (level && (/[:=][ \t]*$/.test(found[0]) || !(isCode || isData))) hideValue(found.index, found.index + found[0].length, level)
  }
  if (SECTIONS.test(file)) {
    groupEnd = 0
    let level: Level = 0
    for (let line = 0; line < text.length; line = nextLine(line)) {
      const content = text.slice(line, lineEnd(line))
      const header = HEADER.exec(content)
      if (header) level = levelOf(header[1] ?? '')
      else if (level && LEAF.test(content.replace(/^[\s#]*/, ''))) hideLine(line, level, false)
    }
  }
  if (XML.test(file)) {
    for (const { index, 0: whole, 1: tag = '', 2: more = '', 3: data = '', 4: content = '' } of text.matchAll(ELEMENT)) {
      const level = Math.max(levelOf(tag), levelOf(ELEMENT_NAME.exec(more)?.[1] ?? '')) as Level
      const from = index + whole.indexOf('>', tag.length + more.length) + 1 + data.length
      if (level) hide(from, from + content.length, level)
    }
    for (const { index, 0: tag } of text.matchAll(TAG)) {
      const level = levelOf(ELEMENT_NAME.exec(tag)?.[1] ?? '')
      const { indices } = (level && TAG_VALUE.exec(tag)) || {}
      const [from, to] = indices?.[1] ?? indices?.[2] ?? [0, 0]
      hide(index + from, index + to, level)
    }
  }

  let shown = ''
  let done = 0
  for (const [from, to] of spans.sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
    if (from >= done) shown += text.slice(done, from) + HIDDEN
    done = Math.max(done, to)
  }
  return shown + text.slice(done)
}
