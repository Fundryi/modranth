const GAP = '(?:[\\\\/]|%5[Cc]|%2[Ff]){1,16}'
const CHAR = `(?:[^\\s\\\\/"'<>|:*?,;=()[\\]{}%&]|'(?=\\p{L})|%(?!5[Cc]|2[Ff])[0-9A-Fa-f]{2})`
const SURNAME = '(?: \\p{Lu}\\p{Ll}+(?![\\p{L}\\d_=(:.\\\\/]))?'
const SPACED = `${CHAR}+(?: (?!-)${CHAR}+){1,3}`
const START = '(?<![\\w.~\\\\/])'
const PROFILES = '(?:[Uu][Ss][Ee][Rr][Ss]|[Dd]ocuments(?: |%20)and(?: |%20)[Ss]ettings)'
const WITH_SPACES = `(?:[A-Za-z](?::|%3[Aa]|\\$)${GAP}${PROFILES}|\\\\{2,16}[\\w.-]+\\\\{1,16}Users|${START}(?:${GAP}(?:System${GAP}Volumes${GAP}Data|Volumes${GAP}[^\\\\/\\r\\n]+|(?:mnt${GAP}|cygdrive${GAP})?[A-Za-z]))?${GAP}Users)${GAP}`
const WITHOUT_SPACES = `(?:(?:[A-Za-z]:|${START}(?:${GAP}(?:var|usr|export))?)${GAP}home|${START}(?:${GAP}run)?${GAP}media)${GAP}|hsperfdata_|[\\\\/]runtime-`
const SETTING = `(?<![\\w.])(?:-D)?user\\.name["']?(?: *[=:] *)["']?|(?<![A-Za-z0-9])(?:USERNAME|USER|LOGNAME)(?:["']?=["']?|["']: *["'])`
const NAMES = [
  new RegExp(`((?:user\\.home|HOMEPATH|HOME|USERPROFILE)["']?[=:] *["']?${WITH_SPACES})(${SPACED})(?= +-|["']?[ \\t]*$)`, 'gmu'),
  new RegExp(`(=[ \\t]*["']?${WITH_SPACES})(${CHAR}+ (?!-)${CHAR}+)(?=["']?[ \\t]*$)`, 'gmu'),
  new RegExp(`(${WITH_SPACES})(${SPACED}(?=[\\\\/"]|%5[Cc]|%2[Ff]|'(?!\\w))|${CHAR}+(?: ${CHAR}+){0,3} \\([^()\\\\/\\r\\n]{1,30}\\)(?=[\\\\/])|${CHAR}+${SURNAME})`, 'gu'),
  new RegExp(`(${WITHOUT_SPACES})(${CHAR}+)`, 'gu'),
  new RegExp(`(${SETTING})(${SPACED}(?=["'])|(?:\\{COMPUTER_USERNAME\\}${CHAR}*|${CHAR}+)${SURNAME})`, 'gu'),
]
const PATH_HINT = /users|settings|home|media|hsperfdata_|runtime-|user\.name|USER|LOGNAME/i
const IN_GAME = /(?:command|cmd|alias|icon|image|texture|sound|model|logo|endpoint|route|permission)\w*["']?\s*[:=]\s*\[?\s*["']?$/i
const COMPUTER = /((?<![A-Za-z0-9])(?:USERDOMAIN(?:_ROAMINGPROFILE)?|USERDNSDOMAIN|LOGONSERVER|COMPUTERNAME|HOSTNAME)["']?[=:] *["']?\\*|^Host: (?=[\w.-]+, )|^Host: "(?=[\w.-]+")|^uname: ?\w+ (?=[\w.-]+ \d))([\w-][\w.-]+)/gm
const SHARE = /((?<![\w:\\?])\\{4}|(?<=^|[\s=;,"'(])\\\\)([\w-][\w.-]+)(?=\\(?:\\?)[\w$])/gm
const NOBODY = new Set(['public', 'shared', 'default', 'all users', 'null'])
const WORDS = new Set('net com org dev java javax error warn warning info debug trace fatal main client server render thread sound mixin mixins minecraft mojang forge neoforge fabric quilt mod mods modid world level player entity block item user null none true false loading loaded loader failed crash game time system config data resource resources assets texture textures model shader opengl openal lwjgl root home admin local localhost host desktop launcher the and for not with from version class file path unknown default'.split(' '))
const PLAYER = /(?:Setting user: |--username["']?[ ,=]+["']?|Player\['|UUID of player (?=\w+ is )|\[CHAT\] <)((?!-)[^\s"',>\]{}/]{1,64})(?!\w)/g
const ID = '[0-9a-fA-F]{8}-?(?:[0-9a-fA-F]{4}-?){3}[0-9a-fA-F]{12}'
const ACCOUNT = new RegExp(`(?:--uuid["']?[ ,=]+["']?|UUID of player [^\\r\\n]{1,64} is )(${ID})`, 'g')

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
const PRIVATE_NET = /^(?:10|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./
const ABOUT_VERSION = 'versions?|ver|java|jdk|jre|jvm|vm|lwjgl|opengl|driver|build|loader|forge|neoforge|fabric|quilt|minecraft|mod|requires?|required|needs?|depends?|dependency|found|installed|currently|between|range|above|below|schema|expected|wanted|library|api|release|update|upgrade|downgrade'
const ABOUT_NET = 'hosts?|hostname|address|addr|ip|ips|servers?|connect|connecting|connection|connected|connects|join|joined|joining|ping|pinging|bind|bindaddress|remote|peer|socket|multiplayer|lan|dns|gateway|proxy|reach|lost|disconnected|refused|login'
const ABOUT = new RegExp(`\\b(?:(${ABOUT_VERSION})|(?:${ABOUT_NET}))\\b`, 'g')
const PORT = /^:\d{2,5}(?![\d.:])/
const RESOLVED = /(?:^|[\s(=,"'[:])(?:[\w-]+\.[\w.-]+)?\/$/
const AFTER_ADDRESS = /(?:(?:\d{1,3}\.){3}\d{1,3}|[\da-f]*:[\da-f]*:[\da-f:]*),\s*$/i
const BEFORE_ADDRESS = /^,\s*(?:\d{1,3}\.){3}\d{1,3}(?![\d.]*\))/
const LOG_PLACE = /^(?:\s*\[[^\]\r\n]*\])+:?/
const BEFORE_VERSION = /(?:[A-Za-z]|\d[-+]|[<>~^]=?\s*|==\s*|\|\s*)$|^\s*(?:[-|\\*]+\s*)+[\w' -]{1,60}:? ?$/
const AFTER_VERSION = /^(?:[\w.+-]*\.(?:jar|zip|disabled)\b|,\s*[)\]\d]|\s+(?:or|and) (?:above|later|newer|higher|below|older|earlier)\b)/
const REAL_IPV6 = /^(?:[23][0-9a-f]{3}|f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]|64:ff9b|::ffff):/i
const MAIL = /(?<![\w.+-])([\w.+-]{1,64})@((?:[\w-]{1,63}\.){1,8}(?:[a-z]{2,24}|[A-Z]{2,24}))(?![\w-]|\.\w)/g
const NO_MAIL_HOST = /^(?:\d|(?:com|net|org|io|dev|me)\.)|^[^.]+$/i
const FILE_ENDING = /\.(?:jar|zip|json|toml|class|java|kt|js|ts|png|jpe?g|gif|webp|svg|ogg|txt|log|cfg|ya?ml)$/i
const HIGHEST_VERSION = 64
const LONGEST_LEAD = 300
const LONGEST_HINT = 60

export interface Known {
  people: Set<string>
  computers: Set<string>
  players: Set<string>
  ids: Set<string>
}

export const nothingKnown = (): Known => ({ people: new Set(), computers: new Set(), players: new Set(), ids: new Set() })

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
const anyOf = (names: string[]): string => names.sort((a, b) => b.length - a.length).map(escaped).join('|')
const isWord = (name: string): boolean => name.length < 3 || WORDS.has(name.toLowerCase())
const nameIn = (match: string): string => {
  const name = match.replace(/\.+$/, '')
  return NOBODY.has(name.toLowerCase()) ? '' : name
}
const isInGame = (text: string, before: string, at: number): boolean => /home|media/.test(before) && IN_GAME.test(text.slice(Math.max(at - LONGEST_HINT, 0), at))

export function addTo(names: Set<string>, more: Iterable<string>) {
  for (const name of more) if (name && name.length <= LONGEST_NAME && !name.startsWith('{')) names.add(name)
  for (const oldest of names) {
    if (names.size <= MOST_NAMES) return
    names.delete(oldest)
  }
}

export function learn(text: string, known: Known = nothingKnown()): Known {
  if (PATH_HINT.test(text)) addTo(known.people, NAMES.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => (isInGame(text, match[1] ?? '', match.index) ? '' : nameIn(match[2] ?? '')))))
  addTo(known.computers, [COMPUTER, SHARE].flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[2] ?? '')))
  addTo(known.players, [...text.matchAll(PLAYER)].map((match) => match[1] ?? ''))
  addTo(known.ids, [...text.matchAll(ACCOUNT)].map((match) => (match[1] ?? '').replaceAll('-', '')))
  return known
}

export function isAddress(address: string, before: string, after: string): boolean {
  const parts = address.split('.')
  const first = Number(parts[0])
  if (parts.some((part) => Number(part) > 255 || /^0\d/.test(part)) || first === 0 || first >= 224 || OPEN_ADDRESS.test(address)) return false
  if (PORT.test(after) || RESOLVED.test(before) || AFTER_ADDRESS.test(before) || BEFORE_ADDRESS.test(after)) return true
  if (first < HIGHEST_VERSION && (BEFORE_VERSION.test(before) || AFTER_VERSION.test(after))) return false
  const words = before.replace(LOG_PLACE, '').slice(-LONGEST_HINT).replace(/([a-z\d])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase()
  const last = [...words.matchAll(ABOUT)].at(-1)
  return last ? !last[1] : first >= 32 || PRIVATE_NET.test(address)
}

function realIpv6(candidate: string): boolean {
  const address = candidate.split('%')[0] ?? ''
  return (address.includes('::') || address.split(':').length === 8) && REAL_IPV6.test(address) && URL.canParse(`http://[${address}]`)
}

function withoutPlayers(text: string, players: string[]): string {
  const [words, names] = [players.filter(isWord), players.filter((name) => !isWord(name))]
  let out = text
  if (names.length) out = out.replace(new RegExp(`(?<![\\w$]|\\w\\.)(?:${anyOf(names)})(?![\\w$]|\\.(?:[a-z_]\\w*[.$(]|[A-Z]))`, 'gi'), PLAYER_NAME)
  if (words.length) {
    const any = anyOf(words)
    out = out.replace(new RegExp(`(Setting user: |--username["']?[ ,=]+["']?|Player\\['|UUID of player |<)(?:${any})(?!\\w)|(?<=^|: |\\] )(?:${any})(?= (?:joined|left) the game| lost connection| logged in|\\[/|\\[local)`, 'gm'), (_, before: string = '') => before + PLAYER_NAME)
  }
  return out
}

export function redact(text: string, whole: string | Known): string {
  const { people, computers, players, ids } = typeof whole === 'string' ? learn(whole) : whole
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
    .replace(SHARE, `$1${COMPUTER_ITSELF}`)
    .replace(IPV4, (address: string, at: number, all: string) => {
      const end = at + address.length
      return isAddress(address, all.slice(Math.max(all.lastIndexOf('\n', at) + 1, at - LONGEST_LEAD), at), all.slice(end, end + LONGEST_HINT)) ? '{IPV4_ADDRESS}' : address
    })
    .replace(/(?<![A-Za-z0-9.:])[0-9A-Fa-f]{0,4}:[0-9A-Fa-f:.]*[0-9A-Fa-f:](?:%[\w-]+)?(?![A-Za-z0-9])/g, (address) => (realIpv6(address) ? '{IPV6_ADDRESS}' : address))
  const own = [...people].filter((name) => !isWord(name))
  const machines = [...computers].filter((name) => !isWord(name))
  if (own.length) out = out.replace(new RegExp(`(?<=[\\\\/]|%5C|%2F)(?:${anyOf(own)})(?=[\\\\/"'\\s;:,.)\\]%]|$)`, 'gim'), COMPUTER_NAME)
  if (machines.length) out = out.replace(new RegExp(`(?<![\\w.-])(?:${anyOf(machines)})(?![\\w-])`, 'gi'), COMPUTER_ITSELF)
  if (PATH_HINT.test(out)) {
    for (const pattern of NAMES) {
      out = out.replace(pattern, (all: string, before: string, match: string, at: number, within: string) => {
        const name = nameIn(match)
        return name && !isInGame(within, before, at) ? before + COMPUTER_NAME + match.slice(name.length) : all
      })
    }
  }
  if (players.size) out = withoutPlayers(out, [...players])
  if (ids.size) out = out.replace(new RegExp([...ids].map((id) => id.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-?$2-?$3-?$4-?')).join('|'), 'gi'), PLAYER_ID)
  return out
}
