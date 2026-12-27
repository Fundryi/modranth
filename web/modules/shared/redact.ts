const GAP = '(?:[\\\\/]|%5[Cc]|%2[Ff]){1,16}'
const CHAR = `(?:[^\\s\\\\/"'<>|:*?,;=()[\\]{}%&]|'(?=\\p{L})|%(?!5[Cc]|2[Ff])[0-9A-Fa-f]{2})`
const SURNAME = '(?: \\p{Lu}\\p{Ll}+(?![\\p{L}\\d_=(:.\\\\/]))?'
const SPACED = `${CHAR}+(?: (?!-)${CHAR}+){1,3}`
const START = '(?<![\\w.~\\\\/])'
const PROFILES = '(?:[Uu][Ss][Ee][Rr][Ss]|[Dd]ocuments(?: |%20)and(?: |%20)[Ss]ettings)'
const WITH_SPACES = `(?:[A-Za-z](?::|%3[Aa]|\\$)${GAP}${PROFILES}|\\\\{2,16}[\\w.-]+\\\\{1,16}Users|${START}(?:${GAP}(?:System${GAP}Volumes${GAP}Data|Volumes${GAP}[^\\\\/\\r\\n]+|(?:mnt${GAP}|cygdrive${GAP})?[A-Za-z]))?${GAP}Users)${GAP}`
const WITHOUT_SPACES = `(?:(?:[A-Za-z]:|${START}(?:${GAP}(?:var|usr|export))?)${GAP}home|${START}(?:${GAP}run)?${GAP}media)${GAP}|${START}${GAP}var${GAP}(?:spool${GAP})?mail${GAP}|hsperfdata_|[\\\\/]runtime-`
const SETTING = `(?<![\\w.])(?:-D)?user\\.name["']?(?: *[=:] *)["']?|(?<![A-Za-z0-9])(?:USERNAME|USER|LOGNAME)(?:["']?=["']?|["']: *["'])`
const NAMES = [
  new RegExp(`((?:user\\.home|HOMEPATH|HOME|USERPROFILE)["']?[=:] *["']?${WITH_SPACES})(${SPACED})(?= +-|["']?[ \\t]*$)`, 'gmu'),
  new RegExp(`([=:][ \\t]*["']?${WITH_SPACES})(${SPACED})(?=["']?[ \\t]*$)`, 'gmu'),
  new RegExp(`(${WITH_SPACES})(${SPACED}(?=[\\\\/"]|%5[Cc]|%2[Ff]|'(?!\\w))|${CHAR}+(?: ${CHAR}+){0,3} \\([^()\\\\/\\r\\n]{1,30}\\)(?=[\\\\/])|${CHAR}+${SURNAME})`, 'gu'),
  new RegExp(`(${WITHOUT_SPACES})(${CHAR}+)`, 'gu'),
  new RegExp(`(${SETTING})(${SPACED}(?=["'])|(?:\\{COMPUTER_USERNAME\\}${CHAR}*|${CHAR}+)${SURNAME})`, 'gu'),
]
const PROFILE_HINT = /users|settings/i
const NAME_HINTS = [PROFILE_HINT, PROFILE_HINT, PROFILE_HINT, /home|media|mail|hsperfdata_|runtime-/, /user\.name|USER|LOGNAME/]
const namesIn = (text: string): RegExp[] => NAMES.filter((_, i) => NAME_HINTS[i]?.test(text))
const IN_GAME = /(?<=(?:command|cmd|alias)\w*["']?\s*[:=]\s*\[?\s*["']?)\/home\/\w+(?![\w\\/])|\/media\/(?:icons?|images?|sounds?|textures?|audio|music|models?)\//iy
const COMPUTER = /((?<![A-Za-z0-9])(?:USERDOMAIN(?:_ROAMINGPROFILE)?|USERDNSDOMAIN|LOGONSERVER|COMPUTERNAME|HOSTNAME)["']?[=:] *["']?\\*|^Host: (?=[\w.-]+, )|^Host: "(?=[\w.-]+")|^uname: ?\w+ (?=[\w.-]+ \d))([\w-][\w.-]+)/gm
const SHARE = /((?<![\w:\\?])\\{4}(?=[\w-][\w.-]+\\\\(?!\\))|(?<=^|[\s=;,"'(])\\\\(?=[\w-][\w.-]+\\(?!\\)))([\w-][\w.-]+)(?=\\{1,2}[\w$])/gm
const NOBODY = new Set(['public', 'shared', 'default', 'all users', 'null'])
const WORDS = new Set('net com org java javax error warn warning info debug trace fatal main client server render thread sound mixin mixins minecraft forge neoforge fabric quilt mod mods world player entity block item null none true false loader failed crash caused exception game'.split(' '))
const OWN_PLAYER = /(?:Setting user: |--username["']?[ ,=]+["']?)(\w{1,64})(?!\w)/g
const NAME = '[^\\s"\',>\\]{}/|]{1,64}'
const NO_NAME = '(?!(?:init|clinit|null|unknown|none)\\b)'
const PLAYER_PLACES = [
  new RegExp(`((?:Player\\w*\\[')|Player\\w*\\{name=|UUID of player (?=[^\\r\\n]{1,64} is ))(${NAME})(?!\\w)`, 'g'),
  new RegExp(`(\\bGameProfile(?:@\\w+)?[\\[{][^\\]}\\r\\n]{0,120}?\\bname='?)(${NAME})(?=[',\\]}])`, 'g'),
  new RegExp(`((?:^|\\]:? |\\[CHAT\\] )<)${NO_NAME}(\\w{2,16})(?=> )`, 'gm'),
  new RegExp(`((?:^|: |\\] ))${NO_NAME}(\\w{2,16})(?=(?: \\(formerly known as \\w+\\))? (?:joined|left) the game\\b| lost connection: | \\(/|\\[/|\\[local)`, 'gm'),
]
const ABOUT_PLAYERS = /Player|UUID of|GameProfile|> |the game|lost connection|\(\/|\[\/|\[local/
const OTHER_PLACES = '(?:Entity Name: |chat session from |Disconnecting |Kicked |Banned |[Pp]layer )'
const ID = '[0-9a-fA-F]{8}-?(?:[0-9a-fA-F]{4}-?){3}[0-9a-fA-F]{12}'
const ACCOUNT = new RegExp(`(?:--uuid["']?[ ,=]+["']?|UUID of player [^\\r\\n]{1,64} is |\\bGameProfile(?:@\\w+)?[\\[{]id=)(${ID})`, 'g')

const COMPUTER_NAME = '{COMPUTER_USERNAME}'
const COMPUTER_ITSELF = '{COMPUTER_NAME}'
const PLAYER_NAME = '{MINECRAFT_USERNAME}'
const PLAYER_ID = '{MINECRAFT_UUID}'
const TOKEN = '{MINECRAFT_ACCESS_TOKEN}'
const SERVER = '{SERVER_ADDRESS}'
const LONGEST_NAME = 256
const MOST_NAMES = 256
const OPEN_ADDRESS = /^(?:127\.|1\.[01]\.[01]\.1$|8\.8\.[84]\.[84]$)/
const IPV4 = /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g
const IPV6 = /(?<![A-Za-z0-9.])[0-9A-Fa-f]{0,4}:[0-9A-Fa-f:.]*[0-9A-Fa-f:](?:%[\w-]+)?(?![A-Za-z0-9])/g
const PRIVATE_NET = /^(?:10|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./
const HIGHEST_VERSION = 64
const before = (...forms: string[]) => new RegExp(`(?<=${forms.join('|')})`, 'imy')
const after = (...forms: string[]) => new RegExp(forms.join('|'), 'imy')
const QUOTE_OR_SPACE = '["\']?\\s{0,2}[:=]?\\s{0,2}["\'(\\[]{0,2}'
const LOADERS = 'forge|neoforge|fabric|quilt'
const PORT = after(':\\d{2,5}(?![\\d.:])')
const RESOLVED = before('(?:^|[\\s(=,"\'\\[:])(?:[\\w-]+\\.[\\w.-]+)?/')
const NAMED_NET = before('(?:hosts?|address|addr|ip|servers?|multiplayer|disconnect|lan|node\\d*|relay|proxy)[_-]')
const DRIVER = before('\\bdriver["\']?[ :=(]{1,3}["\']?')
const VERSION_BEFORE = before(`versions?${QUOTE_OR_SPACE}`, '\\bver["\']?\\s?[:=]\\s?["\']?', '\\b(?:java|jdk|jre|jvm|vm|openjdk|lwjgl|opengl|platform binary|loader|environment|build)["\']?[ :(@/=]{1,3}(?:["\']|\\d+/)?', '[<>=]=\\s?', '[~^]', '\\.(?:jar|zip)[^\\r\\n]{0,200}\\|\\s*')
const VERSION_AFTER = after('(?:[-+.][\\w.+-]*)?\\.(?:jar|zip|disabled)\\b', ',\\s?[)\\]]', '\\+\\w')
const MODULE = before('\\w@')
const IN_MODULE = after('/[a-z]\\w*[./]')
const JOINED_VERSION = before('\\d[-_]', `(?:${LOADERS})[-_]`)
const LISTED = after(',\\s*(?:\\d{1,3}\\.){3}\\d{1,3}(?![\\d.]*\\))')
const WANTED = before('^\\s*(?:[-*|\\\\]+\\s*)+[\\w-]{2,40}:? ', '\\b(?:requires?|required|needs?|depends on)\\s(?:mod\\s)?[\\w-]{2,40}(?: version)?\\s', '\\bbetween (?:\\d[\\w.]{2,20} and )?')
const WANTED_AFTER = after('\\s(?:or|and) (?:above|later|newer|higher|below|older|earlier)\\b')
const IN_CELL = before('\\|\\s*')
const END_OF_CELL = after('\\s*\\|')
const IN_VERSION_PLACE = before('\\|\\s*', `\\b(?:found|installed|currently|current|expected|wanted|loaded|upgrade to|this is|${LOADERS}|minecraft|mod|pack|schema|format|protocol|release|revision|api)${QUOTE_OR_SPACE}`, '\\bcurrently, [\\w-]{1,40} is ')
const IN_VERSION_PLACE_AFTER = after('\\s\\([a-z][\\w-]*\\)', ',\\s?\\d[\\w.]*\\)')
const GLOBAL_IPV6 = /^(?:[23][0-9a-f]{3}|f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]|64:ff9b|::ffff):/i
const MAIL = /(?<![\w.+-])([\w.+-]{1,64})@((?:[\w-]{1,63}\.){1,8}[a-z]{2,24})(?![\w-]|\.\w)/gi
const NO_MAIL_HOST = /^(?:mc|v)?\d+\.\d|^(?:com|net|org|io|dev|me)\.\w+\.(?!(?:com|net|org|io|de|eu|uk|fr)$)|\.\d+$|^[^.]+$/i
const FILE_ENDING = /\.(?:jar|zip|json|toml|class|java|kt|js|ts|png|jpe?g|gif|webp|svg|ogg|txt|log|cfg|ya?ml|snbt)$/i

export interface Known {
  people: Set<string>
  computers: Set<string>
  own: Set<string>
  players: Set<string>
  ids: Set<string>
}

export const nothingKnown = (): Known => ({ people: new Set(), computers: new Set(), own: new Set(), players: new Set(), ids: new Set() })

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
const anyOf = (names: string[]): string => names.sort((a, b) => b.length - a.length).map(escaped).join('|')
const isWord = (name: string): boolean => WORDS.has(name.toLowerCase())
const nameIn = (match: string): string => {
  const name = match.replace(/\.+$/, '')
  return NOBODY.has(name.toLowerCase()) ? '' : name
}

const stands = (place: RegExp, text: string, at: number): boolean => {
  place.lastIndex = at
  return place.test(text)
}

export function addTo(names: Set<string>, more: Iterable<string>) {
  for (const name of more) if (name && name.length <= LONGEST_NAME && !name.startsWith('{')) names.add(name)
  for (const oldest of names) {
    if (names.size <= MOST_NAMES) return
    names.delete(oldest)
  }
}

export function learn(text: string, known: Known = nothingKnown(), isForAi = false): Known {
  addTo(known.people, namesIn(text).flatMap((pattern) => [...text.matchAll(pattern)].map((match) => (isForAi && stands(IN_GAME, text, match.index) ? '' : nameIn(match[2] ?? '')))))
  addTo(known.computers, [...text.matchAll(COMPUTER)].map((match) => match[2] ?? ''))
  addTo(known.own, [...text.matchAll(OWN_PLAYER)].map((match) => match[1] ?? ''))
  if (ABOUT_PLAYERS.test(text)) addTo(known.players, PLAYER_PLACES.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[2] ?? '')))
  addTo(known.ids, [...text.matchAll(ACCOUNT)].map((match) => (match[1] ?? '').replaceAll('-', '')))
  return known
}

export function couldBeAddress(address: string): boolean {
  const parts = address.split('.')
  const first = Number(parts[0])
  return !parts.some((part) => Number(part) > 255 || /^0\d/.test(part)) && first > 0 && first < 224 && !OPEN_ADDRESS.test(address)
}

function isAddress(text: string, at: number, address: string, isForAi: boolean): boolean {
  if (!couldBeAddress(address)) return false
  const end = at + address.length
  const first = Number.parseInt(address, 10)
  const [last, next] = [text[at - 1] ?? '', text[end] ?? '']
  if ((next === ':' && stands(PORT, text, end)) || (last === '/' && stands(RESOLVED, text, at))) return true
  if (/[A-Za-z]/.test(last)) return false
  const isJoined = last === '-' || last === '_'
  if (isJoined && stands(NAMED_NET, text, at)) return true
  const isPrivate = PRIVATE_NET.test(address)
  if (!isPrivate && stands(DRIVER, text, at)) return false
  if (isForAi && !isPrivate && stands(IN_CELL, text, at) && stands(END_OF_CELL, text, end)) return false
  if (first >= HIGHEST_VERSION) return true
  if (stands(VERSION_BEFORE, text, at) || ('-+.,'.includes(next) && stands(VERSION_AFTER, text, end)) || (last === '@' && stands(MODULE, text, at) && stands(IN_MODULE, text, end))) return false
  if (isJoined) return !stands(JOINED_VERSION, text, at) && (first >= 32 || isPrivate)
  if (!isForAi || (next === ',' && stands(LISTED, text, end))) return true
  if (last === ' ' && (stands(WANTED, text, at) || stands(WANTED_AFTER, text, end))) return false
  return isPrivate || !(address.endsWith('.0') || stands(IN_VERSION_PLACE, text, at) || (' ,'.includes(next) && stands(IN_VERSION_PLACE_AFTER, text, end)))
}

function realIpv6(candidate: string, isForAi: boolean): boolean {
  const address = candidate.split('%')[0] ?? ''
  return (address.includes('::') || address.split(':').length === 8) && !/^[0:]*1?$/.test(address) && (!isForAi || GLOBAL_IPV6.test(address)) && URL.canParse(`http://[${address}]`)
}

function withoutPlayers(text: string, own: string[], players: string[], isForAi: boolean): string {
  const everywhere = isForAi ? own.filter((name) => !isWord(name)) : own
  const inPlaces = [...new Set([...own, ...players])]
  let out = everywhere.length ? text.replace(new RegExp(`(?<!\\w)(?:${anyOf(everywhere)})(?!\\w)`, 'gi'), PLAYER_NAME) : text
  if (own.length > everywhere.length) out = out.replace(OWN_PLAYER, (all: string, name: string) => all.slice(0, -name.length) + PLAYER_NAME)
  if (ABOUT_PLAYERS.test(text)) for (const place of PLAYER_PLACES) out = out.replace(place, `$1${PLAYER_NAME}`)
  return inPlaces.length ? out.replace(new RegExp(`(${OTHER_PLACES})(?:${anyOf(inPlaces)})(?!\\w)`, 'g'), `$1${PLAYER_NAME}`) : out
}

export function redact(text: string, whole: string | Known, isForAi = false): string {
  const { people, computers, own, players, ids } = typeof whole === 'string' ? learn(whole, nothingKnown(), isForAi) : whole
  let out = text
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)*/g, TOKEN)
    .replace(/\(Session ID is token:[^:\r\n]+:[^)\r\n]+\)/g, `(Session ID is token:${TOKEN}:${PLAYER_ID})`)
    .replace(/(--accessToken["']?[ ,=]+["']?)[^\s"',\]]+/g, `$1${TOKEN}`)
    .replace(/(--(?:xuid|clientId)["']?[ ,=]+["']?)[^\s"',\]]+/g, '$1{REDACTED}')
    .replace(/(--(?:quickPlayMultiplayer|server)["']?[ ,=]+["']?)[^\s"',\]]+/g, `$1${SERVER}`)
    .replace(/(accessToken["']?\s*[:=]\s*["']?)(?!\{)[^\s"',\]}]+/gi, `$1${TOKEN}`)
    .replace(/("authToken"\s*:\s*")[^"]+/g, '$1{AUTH_TOKEN}')
    .replace(/("refreshToken"\s*:\s*")[^"]+/g, '$1{REFRESH_TOKEN}')
    .replace(MAIL, (all: string, name: string, host: string) => {
      const ending = FILE_ENDING.exec(host)?.[0] ?? ''
      return name === 'git' || NO_MAIL_HOST.test(ending ? host.slice(0, -ending.length) : host) ? all : `{EMAIL_ADDRESS}${ending}`
    })
    .replace(COMPUTER, `$1${COMPUTER_ITSELF}`)
    .replace(IPV4, (address: string, at: number, all: string) => (isAddress(all, at, address, isForAi) ? '{IPV4_ADDRESS}' : address))
  if (out.includes('\\\\')) out = out.replace(SHARE, `$1${COMPUTER_ITSELF}`)
  if (/::|(?:[0-9a-f]{1,4}:){7}/i.test(out)) out = out.replace(IPV6, (address) => (realIpv6(address, isForAi) ? '{IPV6_ADDRESS}' : address))
  const names = [...people].filter((name) => !isForAi || !isWord(name))
  const machines = [...computers].filter((name) => /[-\d]/.test(name) && name.length > 4)
  if (names.length) out = out.replace(new RegExp(`(?<=[\\\\/]|%5C|%2F)(?:${anyOf(names)})(?=[\\\\/"'\\s;:,.)\\]%]|$)`, 'gim'), COMPUTER_NAME)
  if (machines.length) out = out.replace(new RegExp(`(?<![\\w.-])(?:${anyOf(machines)})(?![\\w-])`, 'gi'), COMPUTER_ITSELF)
  for (const pattern of namesIn(out)) {
    out = out.replace(pattern, (all: string, before: string, match: string, at: number, within: string) => {
      const name = nameIn(match)
      return name && !(isForAi && stands(IN_GAME, within, at)) ? before + COMPUTER_NAME + match.slice(name.length) : all
    })
  }
  out = withoutPlayers(out, [...own], [...players], isForAi)
  return ids.size ? out.replace(new RegExp([...ids].map((id) => id.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-?$2-?$3-?$4-?')).join('|'), 'gi'), PLAYER_ID) : out
}
