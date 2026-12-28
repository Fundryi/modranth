const HIDDEN = '{REDACTED}'
const PLACES = ['REDACTED', 'DISCORD_WEBHOOK', 'COMPUTER_USERNAME', 'COMPUTER_NAME', 'MINECRAFT_USERNAME', 'MINECRAFT_UUID', 'MINECRAFT_ACCESS_TOKEN', 'MODRINTH_ACCESS_TOKEN', 'MINECRAFT_TOKEN', 'EMAIL_ADDRESS', 'AUTH_TOKEN', 'REFRESH_TOKEN', 'IPV4_ADDRESS', 'IPV6_ADDRESS', 'SERVER_ADDRESS'].join('|')
export const REPLACED = new RegExp(`\\{(?:${PLACES})\\}`)
const ALL_REPLACED = new RegExp(REPLACED, 'g')
const STARTS_REPLACED = new RegExp(`^${REPLACED.source}`)

const WEAK = 1
const STRONG = 2
const PASSWORD = 3
type Level = 0 | typeof WEAK | typeof STRONG | typeof PASSWORD

const IN_URL = '[^\\s"\'`,;<>()\\[\\]{}]'
const WEBHOOK = new RegExp(`https?://(?:[a-z\\d-]+\\.)?discord(?:app)?\\.com/api/(?:v\\d+/)?webhooks/${IN_URL}+`, 'gi')
const SHAPES = [
  new RegExp(`(https?://(?:hooks?\\.[\\w.-]+|[\\w.-]*webhooks?[\\w.-]*|maker\\.ifttt\\.com)(?::\\d+)?/)(?!${IN_URL}*\\{)${IN_URL}+`, 'gi'),
  new RegExp(`(https?://[\\w.:-]+/(?:[\\w.-]+/){0,6}(?:web)?hooks?/)(?=${IN_URL}*\\d)(?!${IN_URL}*\\{)${IN_URL}{16,}`, 'gi'),
  /(:\/\/)(?![A-Za-z]:[\\/])[^\s:/"'<>]*:(?!\d{1,5}(?:[/?#\s"'<>),]|$))[^\s"'<>]{1,256}(?=@)/g,
  /(:\/\/)(?=[^\s:@/"'<>]*\d)[^\s:@/"'<>]{8,256}(?=@)/g,
  /(\bauthorization\\*["']?\s*[:=]\s*\\*["']?)(?![^\r\n]{0,20}\{)(?:[\w-]+[ \t]+)?[^\s"',;}\]]+/gi,
  /((?<![a-z])(?:set-)?cookie\\*["']?\s?[:=]\s?\\*["']?)(?!\{)[^\r\n"'=\\]+=[^\r\n"'\\]+/gi,
  /(\bBearer[ \t]+)[\w.~+/=-]{16,}/gi,
  /(--[\w-]{0,20}(?:password|token|secret)["']?[ ,=]+["']?)(?![{-])[^\s"',\]]+/gi,
  /()(?<![A-Za-z\d])(?:gh[opusr]_\w{30,}|github_pat_\w{30,}|glpat-[\w-]{16,}|mr[aeop]_\w{30,}|[sr]k_(?:live|test)_\w{10,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|xapp-[\w-]{10,}|hf_\w{30,}|npm_\w{30,}|SG\.[\w-]{16,}\.[\w-]{16,}|AIza[\w-]{30,}|A[KS]IA[A-Z\d]{16}|(?:dop_v1_|dckr_pat_|pypi-|oauth:)[\w-]{20,}|[MNO][\w-]{22,27}\.[\w-]{6}\.[\w-]{27,})(?![\w-])/g,
  /()(?<!\d)\d{8,10}:[\w-]{35}(?![\w-])/g,
]
const BASIC = /(\bBasic[ \t]+)([A-Za-z\d+/]{6,}={0,2})(?![\w+/=])/gi
const PARAMETER = /([?&]|(?<=\S);)([\w.-]{2,40})=(?!\{)([^&\s"'<>;,)\]}]+)/g
const SIGNED = /^(?:key|auth|sig|signature|x-amz-(?:signature|credential|security-token))$/i
const PEM = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g

const MAYBE = /pass|pwd|pw|token|secret|webhook|credential|key|auth|session|cookie|bearer|jwt/i
const PASSWORDS = /(?:password|passwd|passphrase|passcode)s?$/
const OF_PASS = 'db|database|jdbc|my ?sql|mariadb|sql|postgres|mongo|mongodb|redis|rcon|smtp|mail|ftp|sftp|proxy|user|login|admin|root|server|key|store|key ?store|trust ?store|cert|ssl|group'
const PASS = new RegExp(`^pass$|(?:^| )(?:(?:${OF_PASS}) ?(?:pass|pwd|pw)|pwd|pw)$`)
const OF_KEY = 'api|private|secret|access|auth|encryption|signing|master|session|client|app|bot|licen[cs]e|webhook|service|account|server|rcon|ssh|proxy|deploy|shared|jwt|hmac|s3|aws|openai|modrinth|curseforge|steam'
const SECRETS = new RegExp(`(?:token|secret|webhook|credential|(?:${OF_KEY}|pass)key)s?$|^(?:authorization|sessionid|bearer|jwt)$`)
const KEYS = new RegExp(`(?:^| )(?:${OF_KEY}) keys?$|(?:^| )(?:session id|(?:proxy|basic) auth)$`)
const COOKIE = /^cookies?$/
const AFTER = /^(?:values?|strings?|texts?|here|urls?|uris?|lists?|raw|plain|hash|base|ids?|main|prod|dev|default|primary|backup|old|new|v|endpoint)?$/
const VALUE = /^["']?(?:values?|keys?|secrets?|data|strings?|texts?|urls?|uris?|lists?|ids?)["']?$/i
const ABOUT = /^(?:name|title|label|description|desc|icon|texture|model|sound|colou?r|chance|weight|rarity|item|block|entity|doors?|rooms?|radius|enabled|type|mode|min|max|length|regex|pattern|header|prefix|suffix|seconds|minutes|hours|days|ms|timeout|retries|count|size|algorithm|format|expires?|expiry|expiration|ttl|interval|delay|version|cost|price|amount|lore|tooltip|message|category|tier|policy|file|path)$/

const PLAIN = /^(?:true|false|null|nil|none|undefined|on|off|yes|no|~)$/i
const KEYBIND = /^key\.(?:keyboard|mouse)\./
const NUMBER = /^[-+]?[\d._]+$/
const RESOURCE = /^[\w.-]+:(?!\/\/)[a-z\d_./-]*$/
const LONG_NUMBER = 8
const LONGEST_KEY = 200
const LONGEST_VALUE = 1024
const SHORTEST_WORD = 16
const SHORTEST_NAMED = 12
const VANILLA = /^#?minecraft:/

const DATA = /\.(?:json[5c]?|hjson|toml|snbt|mcmeta)$/i
const CODE = /\.(?:[cm]?[jt]s|zs|groovy)$/i
const XML = /\.xml$/i
const YAML = /\.ya?ml$/i
const HJSON = /\.hjson$/i
const OPAQUE = /\.properties$/i
const PROSE = /\.(?:md|lang|log)$/i
const TOML = /\.toml$/i
const SECTIONS = /\.(?:toml|ini|cfg|conf|properties|txt)$/i

const QUOTED = '"""[\\s\\S]*?(?:"""|$)|\'\'\'[\\s\\S]*?(?:\'\'\'|$)|`[^`]*`|"(?:[^"\\\\\\r\\n]|\\\\.)*"?|\'(?:[^\'\\\\\\r\\n]|\\\\.)*\'?'
const KEY = /(?<![\w.?&-]|\S;)((?<=["'])[\w.-][^"'\\\r\n]{0,79}(?=\\*["'])|(?:(?:api|private|secret|access|auth|encryption|licen[cs]e|bot|rcon|server|master|signing|session) )?[\w.-]+)\\*["']?[ \t]*(?:\+?[:=]{1,3}(?!>)|(?=[<{]))[ \t]*/gi
const PART = new RegExp(`${REPLACED.source}|${QUOTED}|\\w[\\w+.-]*://[^\\s,\\]}"'\`]+|/\\*[\\s\\S]*?(?:\\*/|$)|(?:#|(?<![^\\s,[\\]{}"'])//)[^\\r\\n]*|[^\\s,:=[\\]{}"'\`#][^\\s,:=[\\]{}"'\`]*|[\\s\\S]`, 'g')
const HEADER = /^[ \t]*\[{1,2}([\w.\-"' ]+)\]{1,2}[ \t]*(?:[#;].*)?$/
const REMARK = /(?:^|\s)(?:#|\/\/)|^\s*(?:;|\*|<!--)/
const LEAF = /^("[^"]*"|'[^']*'|[\w.-]+)[ \t]*\+?[:=][ \t]*/
const ELEMENT = /<([\w:.-]+)(\s(?:"[^"]*"|'[^']*'|[^<>"'])*)?>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))\s*<\//dg
const ELEMENT_NAME = /\s(?:key|name|id)=["']([^"']+)["']/i
const TAG = /<[\w:.-]+(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))+/g
const TAG_VALUE = /\s(?:value|val|content|data)\s*=\s*(?:"([^"]*)"|'([^']*)')/di
const SINGLE = /'(?:[^'\r\n]|'')*'(?!')/y
const CALL = /(?<![\w$])((?:set|with|use|login|auth)\w*)\(\s*(?=["'`])/gi
const ARGUMENT = /(["'`])([\w -]{2,40})\1\s*,\s*(?=["'`])/g
const ASSIGNED = /(?<![\w.$/?&-]|\S;)((?:(?:api|private|secret|access|auth|bot|rcon|server|session|client|master|signing|encryption) )?[\w.-]{0,80}(?:pass|pwd|token|secret|credential|key|authorization|session)[\w.-]{0,80})(\\*["']?\s{0,4}(?:=|:(?![:/]))[ \t]*)(\\"(?:[^"\\\r\n]|\\\\\\"|\\[^"])*\\"|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\r\n]|'')*'|(?!\{[A-Z_\d]+\})[^\s,;)\]}"'<>]+)/gi
const PARSER = /(?:expected|illegal|unknown|missing|invalid character) $/i
const MULTILINE = /"(?:[^"\\]|\\[\s\S])*"|'(?:[^']|'')*'/y

export function levelOf(name: string): Level {
  const key = name.slice(-LONGEST_KEY)
  if (!MAYBE.test(key)) return 0
  const words = key.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/).map((word) => (word === 's3' ? word : word.replace(/\d+$/, '')))
  let level: Level = 0
  let end = words.length
  while (end > 1 && AFTER.test(words[end - 1] ?? '')) end--
  if (ABOUT.test(words[end - 1] ?? '') && !words.includes('authorization')) return 0
  for (const [i, word] of words.entries()) {
    const until = words.slice(0, i + 1).join(' ').trim()
    const last = i === end - 1
    if (PASSWORDS.test(word) || PASS.test(until)) level = last ? PASSWORD : STRONG
    else if (SECRETS.test(word) || KEYS.test(until)) level = Math.max(level, last || i === words.length - 1 || word === 'authorization' ? STRONG : WEAK) as Level
    else if (last && COOKIE.test(word)) level = Math.max(level, WEAK) as Level
  }
  return level
}

export const isSecretName = (name: string): boolean => levelOf(name) > WEAK

function isSecret(value: string, level: Level, isBare: boolean): boolean {
  const start = value.slice(0, LONGEST_VALUE)
  const own = (start.includes('{') ? start.replace(ALL_REPLACED, '') : start).trim()
  if (!own || (own !== start.trim() && !/[\p{L}\d]/u.test(own))) return false
  const plain = isBare ? own.replace(/(?<!\s)(?:\s*[,}\]]|\s+[#;])[\s\S]*/, '') : own
  if (KEYBIND.test(plain) || (level < PASSWORD && VANILLA.test(plain))) return false
  if (PLAIN.test(plain)) return false
  if (level > WEAK && !isBare) return true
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

const isAbout = (key: string): boolean => ABOUT.test(key.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/).filter(Boolean).at(-1) ?? '')
const inside = (key: string, level: Level): Level => (!VALUE.test(key) && isAbout(key) ? 0 : level)

function isLogin(code: string): boolean {
  try {
    return atob(code).includes(':')
  } catch {
    return false
  }
}

export function hideShapes(source: string): string {
  const hideLinesOf = (part: string) => part.replace(/[^\r\n]+/g, HIDDEN)
  return SHAPES.reduce((now, shape) => now.replace(shape, `$1${HIDDEN}`), source.replace(WEBHOOK, '{DISCORD_WEBHOOK}').replace(PEM, hideLinesOf))
    .replace(BASIC, (all: string, before: string, code: string) => (isLogin(code) ? before + HIDDEN : all))
    .replace(PARAMETER, (all: string, sign: string, name: string) => (levelOf(name) > WEAK || (sign !== ';' && SIGNED.test(name)) ? `${sign}${name}=${HIDDEN}` : all))
}

export function hideInLines(source: string): string {
  return hideShapes(source).replace(ASSIGNED, (all: string, key: string, sign: string, value: string, at: number, whole: string) => {
    const level = levelOf(key)
    const isClose = /:$/.test(sign)
    if (!level || STARTS_REPLACED.test(value) || (isClose && (level === WEAK || RESOURCE.test(key + sign + value))) || PARSER.test(whole.slice(Math.max(at - 20, 0), at))) return all
    const [, mark = '', own = value] = /^(\\*["'])(.*?)\\*["']$/.exec(value) ?? []
    if (!isSecret(own, level, !mark) || (!mark && level < PASSWORD && !/\d/.test(own) && own.length < (sign === '=' || key.includes('-') ? SHORTEST_NAMED : SHORTEST_WORD))) return all
    return key + sign + mark + HIDDEN + mark
  })
}

export function hideSecrets(source: string, file: string): string {
  const text = hideShapes(source)
  const isCode = CODE.test(file)
  const isData = DATA.test(file)
  const isYaml = YAML.test(file)
  const isHjson = HJSON.test(file)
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
    if (isYaml && found.startsWith("'") && !found.startsWith("'''")) {
      SINGLE.lastIndex = at
      found = SINGLE.exec(text)?.[0] ?? found
    }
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
  const hideStrings = (at: number, level: Level) => {
    for (const { index } of text.slice(at, lineEnd(at)).matchAll(new RegExp(QUOTED, 'g'))) hideString(at + index, level)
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
        const sign: RegExpExecArray | null = isValue ? null : /^\s*\+?([:=])(\s?)/.exec(text.slice(end, end + 80))
        if (sign) {
          key = one
          isValue = sign[1] === '=' || sign[2] !== ''
        } else {
          const own = key ? (Math.max(inside(key, here), levelOf(key)) as Level) : here
          if (/^["'`]/.test(one)) hideString(from, own, true)
          else hide(from, end, own, true)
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
      if (indent <= column && /^\s*#/.test(content)) continue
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
      else if (text.startsWith('//', at) || (isHjson && text[at] === '#')) at = nextLine(at)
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
    } else if (/^<[ \t]*(?:#.*)?$/.test(rest)) hideList(at, level)
    else if (/[[{]/.test(first) && !STARTS_REPLACED.test(rest)) hideGroup(at, level)
    else if (isCode) {
      const from = rest.trim() ? at : afterComments(at)
      if (from < (scanned[level] ?? 0)) return
      scanned[level] = lineEnd(from)
      hideStrings(from, level)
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
      hide(at, until, said, !OPAQUE.test(file))
      if (goesOn) hideBlock(at, level, true)
    }
  }

  for (const found of text.matchAll(KEY)) {
    const [from, to] = spans.at(-1) ?? [0, 0]
    if (found.index >= from && found.index + found[0].length < to) continue
    const level = levelOf(found[1] ?? '')
    if (level && (/[:=][ \t]*$/.test(found[0]) || !(isCode || isData || XML.test(file)))) hideValue(found.index, found.index + found[0].length, level)
  }
  if (isCode) {
    for (const { index, 0: call, 1: name = '' } of text.matchAll(CALL)) if (/^login$/i.test(name) || levelOf(name) > WEAK) hideStrings(index + call.length, STRONG)
    for (const { index, 0: argument, 2: name = '' } of text.matchAll(ARGUMENT)) if (levelOf(name) > WEAK) hideString(index + argument.length, STRONG)
  }
  const ofFile = PROSE.test(file) || isCode || /webhook/i.test(file) ? 0 : levelOf((file.split('/').at(-1) ?? '').replace(/\.[^.]*$/, ''))
  if (ofFile > WEAK && isData && !TOML.test(file)) {
    groupEnd = 0
    hideGroup(0, ofFile)
  } else if (SECTIONS.test(file) || ofFile > WEAK) {
    groupEnd = 0
    let level: Level = ofFile > WEAK ? ofFile : 0
    for (let line = 0; line < text.length; line = nextLine(line)) {
      const content = text.slice(line, lineEnd(line))
      const header = HEADER.exec(content)
      if (header) level = Math.max(ofFile > WEAK ? ofFile : 0, ...(header[1] ?? '').split('.').map(levelOf), levelOf(header[1] ?? '')) as Level
      else if (level && LEAF.test(content.replace(/^[\s#]*/, ''))) hideLine(line, level, false)
      else if (ofFile > WEAK && !/^\s*(?:[#;<]|\/\/|$)/.test(content)) hide(line, lineEnd(line), ofFile)
    }
  }
  if (XML.test(file)) {
    for (const { indices, 1: tag = '', 2: more = '' } of text.matchAll(ELEMENT)) {
      const level = Math.max(levelOf(tag), levelOf(ELEMENT_NAME.exec(more)?.[1] ?? '')) as Level
      const [from, to] = indices?.[3] ?? indices?.[4] ?? [0, 0]
      hide(from, to, level)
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
