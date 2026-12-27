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
  new RegExp(`(${WITH_SPACES})(${SPACED}(?=[\\\\/"]|%5[Cc]|%2[Ff]|'(?!\\w))|${CHAR}+${SURNAME})`, 'gu'),
  new RegExp(`(${WITHOUT_SPACES})(${CHAR}+)`, 'gu'),
  new RegExp(`(${SETTING})(${SPACED}(?=["'])|(?:\\{COMPUTER_USERNAME\\}${CHAR}*|${CHAR}+)${SURNAME})`, 'gu'),
]
const COMPUTER = /((?<![A-Za-z0-9])(?:USERDOMAIN(?:_ROAMINGPROFILE)?|COMPUTERNAME|HOSTNAME)["']?[=:] *["']?|^Host: (?=[\w.-]+, ))[\w-][\w.-]+/gm
const NOBODY = new Set(['public', 'shared', 'default', 'all users', 'null'])
const PLAYER = /(?:Setting user: |--username["']?[ ,=]+["']?)(\w{1,64})(?!\w)/g
const ID = '[0-9a-fA-F]{8}-?(?:[0-9a-fA-F]{4}-?){3}[0-9a-fA-F]{12}'
const ACCOUNT = new RegExp(`--uuid["']?[ ,=]+["']?(${ID})`, 'g')

const COMPUTER_NAME = '{COMPUTER_USERNAME}'
const COMPUTER_ITSELF = '{COMPUTER_NAME}'
const PLAYER_NAME = '{MINECRAFT_USERNAME}'
const PLAYER_ID = '{MINECRAFT_UUID}'
const TOKEN = '{MINECRAFT_ACCESS_TOKEN}'
const SERVER = '{SERVER_ADDRESS}'
const LONGEST_NAME = 256
const OPEN_ADDRESS = /^(?:127\.|0\.0\.0\.0$|1\.[01]\.[01]\.1$|8\.8\.[84]\.[84]$)/

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
const found = (text: string, pattern: RegExp): string[] => [...new Set([...text.matchAll(pattern)].flatMap((match) => match[1] ?? []))].filter((name) => !name.startsWith('{'))
const anyOf = (names: string[]): string => names.map(escaped).join('|')
const nameIn = (match: string): string => {
  const name = match.replace(/\.+$/, '')
  return NOBODY.has(name.toLowerCase()) ? '' : name
}
const peopleIn = (text: string): string[] =>
  [...new Set(NAMES.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => nameIn(match[2] ?? ''))))].filter((name) => name && name.length <= LONGEST_NAME && !name.startsWith('{')).sort((a, b) => b.length - a.length)

function realIpv6(candidate: string): boolean {
  const address = candidate.split('%')[0] ?? ''
  return (address.includes('::') || address.split(':').length === 8) && !/^[0:]*1?$/.test(address) && URL.canParse(`http://[${address}]`)
}

export function redact(text: string, whole: string): string {
  const people = peopleIn(whole)
  const players = found(whole, PLAYER)
  const ids = [...new Set([...found(whole, ACCOUNT), ...players.flatMap((name) => found(whole, new RegExp(`UUID of player ${escaped(name)} is (${ID})`, 'g')))].flatMap((id) => {
    const short = id.replaceAll('-', '')
    return [short, short.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')]
  }))]
  let out = text
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)*/g, TOKEN)
    .replace(/\(Session ID is token:[^:\r\n]+:[^)\r\n]+\)/g, `(Session ID is token:${TOKEN}:${PLAYER_ID})`)
    .replace(/(--accessToken["']?[ ,=]+["']?)[^\s"',\]]+/g, `$1${TOKEN}`)
    .replace(/(--(?:quickPlayMultiplayer|server)["']?[ ,=]+["']?)[^\s"',\]]+/g, `$1${SERVER}`)
    .replace(/(accessToken["']?\s*[:=]\s*["']?)(?!\{)[^\s"',\]}]+/gi, `$1${TOKEN}`)
    .replace(/("authToken"\s*:\s*")[^"]+/g, '$1{AUTH_TOKEN}')
    .replace(/("refreshToken"\s*:\s*")[^"]+/g, '$1{REFRESH_TOKEN}')
    .replace(COMPUTER, `$1${COMPUTER_ITSELF}`)
    .replace(/(?<![\w.-])(?<!version:? )\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g, (address) => (OPEN_ADDRESS.test(address) ? address : '{IPV4_ADDRESS}'))
    .replace(/(?<![\w.])[0-9A-Fa-f.]*:[0-9A-Fa-f:.]*[0-9A-Fa-f:](?:%[\w-]+)?(?!\w)/g, (address) => (realIpv6(address) ? '{IPV6_ADDRESS}' : address))
  if (people.length) out = out.replace(new RegExp(`(?<=[\\\\/]|%5C|%2F)(?:${anyOf(people)})(?=[\\\\/"'\\s;:,.)\\]%]|$)`, 'gim'), COMPUTER_NAME)
  for (const pattern of NAMES) {
    out = out.replace(pattern, (all: string, before: string, match: string) => {
      const name = nameIn(match)
      return name ? before + COMPUTER_NAME + match.slice(name.length) : all
    })
  }
  if (players.length) out = out.replace(new RegExp(`(?<!\\w)(?:${anyOf(players)})(?!\\w)`, 'gi'), PLAYER_NAME)
  if (ids.length) out = out.replace(new RegExp(anyOf(ids), 'gi'), PLAYER_ID)
  return out
}
