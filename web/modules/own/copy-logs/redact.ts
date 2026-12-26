const HOME = /(?:[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)|(?<!\w)\/(?:home|Users)\/)([^\\/\r\n]+)[\\/]/g
const PLAYER = /(?:Setting user: |--username )(\w+)/g
const ID = '[0-9a-fA-F]{8}-?(?:[0-9a-fA-F]{4}-?){3}[0-9a-fA-F]{12}'
const ACCOUNT = new RegExp(`--uuid (${ID})`, 'g')

const COMPUTER_NAME = '{COMPUTER_USERNAME}'
const PLAYER_NAME = '{MINECRAFT_USERNAME}'
const PLAYER_ID = '{MINECRAFT_UUID}'
const TOKEN = '{MINECRAFT_ACCESS_TOKEN}'
const OPEN_ADDRESS = /^(?:127\.|0\.0\.0\.0$|1\.[01]\.[01]\.1$|8\.8\.[84]\.[84]$)/

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
const found = (text: string, pattern: RegExp): string[] => [...new Set([...text.matchAll(pattern)].flatMap((match) => match[1] ?? []))].filter((name) => !name.startsWith('{'))
const anyOf = (names: string[]): string => names.map(escaped).join('|')

function realIpv6(candidate: string): boolean {
  const address = candidate.split('%')[0] ?? ''
  return (address.includes('::') || address.split(':').length === 8) && !/^[0:]*1?$/.test(address) && URL.canParse(`http://[${address}]`)
}

export function redact(text: string, whole: string): string {
  const people = found(whole, HOME)
  const players = found(whole, PLAYER)
  const ids = [...new Set([...found(whole, ACCOUNT), ...players.flatMap((name) => found(whole, new RegExp(`UUID of player ${escaped(name)} is (${ID})`, 'g')))].flatMap((id) => {
    const short = id.replaceAll('-', '')
    return [short, short.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')]
  }))]
  let out = text
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)*/g, TOKEN)
    .replace(/\(Session ID is token:[^:\r\n]+:[^)\r\n]+\)/g, `(Session ID is token:${TOKEN}:${PLAYER_ID})`)
    .replace(/--accessToken \S+/g, `--accessToken ${TOKEN}`)
    .replace(/"authToken":"[^"]+"/g, '"authToken":"{AUTH_TOKEN}"')
    .replace(/"refreshToken":"[^"]+"/g, '"refreshToken":"{REFRESH_TOKEN}"')
    .replace(/(?<![\w.-])(?<!version:? )\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g, (address) => (OPEN_ADDRESS.test(address) ? address : '{IPV4_ADDRESS}'))
    .replace(/(?<!\w)[0-9A-Fa-f.]*:[0-9A-Fa-f:.]*[0-9A-Fa-f:](?:%[\w-]+)?(?!\w)/g, (address) => (realIpv6(address) ? '{IPV6_ADDRESS}' : address))
    .replace(HOME, (path, name: string) => path.replace(name + path.slice(-1), COMPUTER_NAME + path.slice(-1)))
    .replace(/USERNAME=\w+/g, `USERNAME=${COMPUTER_NAME}`)
  if (people.length) out = out.replace(new RegExp(`(?<=[\\\\/])(?:${anyOf(people)})(?=[\\\\/"'\\s;:]|$)`, 'gm'), COMPUTER_NAME)
  if (players.length) out = out.replace(new RegExp(`(?<!\\w)(?:${anyOf(players)})(?!\\w)`, 'g'), PLAYER_NAME)
  if (ids.length) out = out.replace(new RegExp(anyOf(ids), 'gi'), PLAYER_ID)
  return out
}
