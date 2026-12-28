import { addTo, couldBeAddress } from '../modules/shared/redact.ts'
import type { App } from './app.ts'

export interface Servers {
  hosts: readonly string[]
  isComplete: boolean
}

export const NO_SERVERS: Servers = { hosts: [], isComplete: true }
const UNKNOWN: Servers = { hosts: [], isComplete: false }
const ADDRESS = '{SERVER_ADDRESS}'
const KNOWN_MS = 10 * 1000
const WAIT_MS = 5000

const TOP = 'com|net|org|io|gg|me|dev|app|xyz|info|biz|online|site|store|shop|club|fun|games?|play|pro|live|world|space|tech|host|cloud|network|zone|land|city|life|lol|wtf|one|top|vip|link|page|website|work|team|social|media|tv|cc|co|to|sh|so|gs|us|uk|ca|au|nz|ie|de|at|ch|fr|be|nl|lu|it|es|pt|pl|cz|sk|hu|ro|bg|gr|tr|ru|su|ua|by|kz|lt|lv|ee|fi|se|no|dk|is|eu|asia|br|ar|mx|cl|cn|jp|kr|tw|hk|sg|my|id|th|vn|ph|in|ir|il|za|example|test|invalid|local|lan|home|internal|localdomain'
const KNOWN_TOP = new RegExp(`\\.(?:${TOP})$`, 'i')
const DOMAIN = `(?:[\\w-]{1,63}\\.){1,8}(?:${TOP})`
const PUBLIC = /(?:^|\.)(?:modrinth\.com|mojang\.com|minecraft\.net|minecraftservices\.com|minecraft-services\.net|playfabapi\.com|minecraftforge\.net|neoforged\.net|fabricmc\.net|quiltmc\.org|spongepowered\.org|papermc\.io|curseforge\.com|forgecdn\.net|github\.com|githubusercontent\.com|github\.io|gitlab\.com|jitpack\.io|maven\.org|apache\.org|lwjgl\.org|oracle\.com|java\.net|openjdk\.org|adoptium\.net|azul\.com|microsoft\.com|live\.com|xboxlive\.com|google\.com|googleapis\.com|cloudflare\.com|discord\.(?:com|gg)|discordapp\.com|slack\.com|sentry\.io)$/i
const REVERSED = /^(?:com|net|org|io|dev|me|de|eu|gg|info|xyz|ru|uk|fr|it|nl|pl|cn|jp|br|ca|us|cc|co|app|games?)\./i
const OWN = /^(?:localhost|127\.[\d.]+|0\.0\.0\.0|\[?::1?\]?)$/i
const WEB_PORT = /^(?:80|443)$/

const JOINED = /\bConnecting to ([^\s,{]{1,255})(?:, |:)\d+/g
const HOST = '(?:[\\w-]{1,63}\\.){1,8}[a-z][a-z-]{1,23}'
const FILE = /\.(?:java|kts?|scala|groovy|clj|[cm]?[jt]s|zs|py|rs|c|cc|cpp|h|hpp|m|mm|so|dll|dylib|exe|jar|zip|class|json5?|toml|ya?ml|cfg|conf|properties|txt|log|xml|png|ogg|vsh|fsh|glsl)$/i
const WITH_PORT = new RegExp(`(?<![\\w.-])(${HOST}):(\\d{2,5})(?![\\w.])`, 'gi')
const IN_FIELD = new RegExp(`((?:host(?:name)?|addr(?:ess)?|server(?:[_ -]?(?:ip|name))?|(?:\\b|_)ip|domain)["']?\\s*[:=]\\s*["']?)(${HOST})(?=["'\\s,;:/}\\]]|$)`, 'gi')
const IN_LINK = new RegExp(`(\\{REDACTED\\}@|(?<![\\w:])(?:jdbc:)?(?!(?:https?|file|jar|union|modjar|jrt|resource):)[a-z][a-z\\d+]{1,15}://)([\\w-]+(?:\\.[\\w-]+)*)`, 'gi')
const NOT_A_FILE = '(?<!\\.(?:so|sh|cc|id|in|is|no|my))'
const ANY_DOMAIN = new RegExp(`(?<![\\w.@$-])(${DOMAIN})${NOT_A_FILE}(?![\\w$-]|\\.\\w)`, 'gi')
const IN_MOD_FILE = new RegExp(`(?<![\\w.@$-])((?:[a-z][\\w-]{0,62}\\.){2,8}(?:${TOP}))(?=\\.(?:jar|zip)\\b)`, 'gi')
const NAMED_AFTER = new RegExp(`(?<=multiplayer_|servers/|/mp/)(${HOST})(?=\\.\\w+(?!\\w|\\.\\w)|/)`, 'gi')
const IN_NAME = /(?<!\d|\d\.)\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g

const isOwn = (host: string) => OWN.test(host)
const isOpen = (host: string) => isOwn(host) || PUBLIC.test(host)
const isHost = (host: string) => !isOpen(host) && !FILE.test(host) && (KNOWN_TOP.test(host) || (host === host.toLowerCase() && !REVERSED.test(host) && !/^javax?\./.test(host)))
const hideUnknown = (host: string) => (isOpen(host) || REVERSED.test(host) ? host : ADDRESS)
function hostOf(address: string): string {
  const host = address.trim().replace(/^(\[.*\]|[^:]+):\d+$/, '$1').replace(/\.$/, '')
  return isOwn(host) ? '' : host
}
const escaped = (host: string) => host.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

const patterns = new Map<string, RegExp>()
function patternOf(host: string): RegExp {
  const known = patterns.get(host)
  if (known) return known
  const literal = escaped(host)
  const pattern = /[.:]/.test(host)
    ? new RegExp(`(?<![A-Za-z\\d-])${literal}(?::\\d+)?(?![A-Za-z\\d-])`, 'gi')
    : new RegExp(`(?<![\\w.{/-])${literal}(?=:\\d{2,5}(?![\\w.]))|(?<=(?:\\b(?:connecting to|unknownhostexception:) |(?:host(?:name)?|addr(?:ess)?|server|ip)["']?\\s*[:=]\\s*["']?|://))${literal}(?=["'\\s,;:/]|$)`, 'gi')
  if (patterns.size > 1000) patterns.clear()
  patterns.set(host, pattern)
  return pattern
}

export function withoutServer(text: string, address: string): string {
  const host = hostOf(address)
  return host ? text.replace(patternOf(host), ADDRESS) : text
}

export function joinedIn(text: string): string[] {
  const named = [...text.matchAll(WITH_PORT)].flatMap(([, host = '', port = '']) => (isHost(host) && (KNOWN_TOP.test(host) ? !WEB_PORT.test(port) : port.length > 3) ? [host] : []))
  return [...new Set([...[...text.matchAll(JOINED)].map(([, host = '']) => host), ...named])]
}

export const withoutJoined = (text: string, whole: string): string => joinedIn(whole).reduce(withoutServer, text)

export function withoutServers(text: string, { hosts, isComplete }: Servers): string {
  const hide = (all: string, before: string, host: string) => (isHost(host) && (before.endsWith('@') || host.includes('.')) ? before + ADDRESS : all)
  const out = [...new Set(hosts)].sort((a, b) => b.length - a.length).reduce(withoutServer, text).replace(IN_FIELD, hide)
  const all = /:\/\/|\{REDACTED\}@/.test(out) ? out.replace(IN_LINK, hide) : out
  return isComplete ? all : all.replace(ANY_DOMAIN, hideUnknown).replace(IN_MOD_FILE, hideUnknown)
}

let written: { of: string; pattern: RegExp | null } = { of: '', pattern: null }
function writtenAs(hosts: readonly string[]): RegExp | null {
  const of = hosts.join('\n')
  if (written.of !== of) {
    const all = [...new Set(hosts.map(hostOf))].filter(Boolean).sort((a, b) => b.length - a.length).map((host) => {
      const literal = escaped(host.replace(/^\[|\]$/g, ''))
      return /[.:]/.test(host) ? `\\[?(?<![A-Za-z\\d])${literal.replace(/\\\.|:/g, (sign) => (sign === ':' ? '[:._-]' : '[._-]'))}(?![A-Za-z\\d])\\]?` : `(?<=servers?/|multiplayer_)${literal}(?=\\.\\w+$|/|$)`
    })
    written = { of, pattern: all.length ? new RegExp(all.join('|'), 'gi') : null }
  }
  return written.pattern
}

export function withoutSaved(name: string, { hosts }: Servers): string {
  const pattern = writtenAs(hosts)
  return (pattern ? name.replace(pattern, ADDRESS) : name).replace(NAMED_AFTER, (host) => (isOpen(host) ? host : ADDRESS))
}

export const nameWithoutServers = (name: string, servers: Servers): string =>
  withoutSaved(name, servers).replace(IN_NAME, (address) => (couldBeAddress(address) ? ADDRESS : address))

const known = new WeakMap<App, Map<string, { until: number; servers: Promise<Servers> }>>()

async function askServers(app: App, id: string): Promise<Servers> {
  const [worlds, options] = await Promise.all([
    app.call<Array<{ type: string; address?: string }>>('worlds', { instanceId: id }),
    app.call<number[]>('file', { instanceId: id, path: 'options.txt' }).then((bytes) => new TextDecoder().decode(new Uint8Array(bytes)), () => ''),
  ])
  const last = /^\uFEFF?lastServer:([^\r\n]+)/m.exec(options)?.[1]?.replaceAll('\\', '')
  return { hosts: [...worlds.flatMap(({ type, address }) => (type === 'server' && address ? [address] : [])), ...(last ? [last] : [])], isComplete: true }
}

export async function readServers(app: App, id: string): Promise<Servers> {
  const all = known.get(app) ?? new Map<string, { until: number; servers: Promise<Servers> }>()
  known.set(app, all)
  const before = all.get(id)
  if (before && Date.now() < before.until) return before.servers
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<Servers>((resolve) => {
    timer = setTimeout(() => resolve(UNKNOWN), WAIT_MS)
  })
  const asked = { until: Infinity, servers: Promise.race([askServers(app, id).catch(() => UNKNOWN), late]).finally(() => clearTimeout(timer)) }
  all.set(id, asked)
  const servers = await asked.servers
  if (servers.isComplete) asked.until = Date.now() + KNOWN_MS
  else all.delete(id)
  return servers
}

export const forgetServers = (app: App) => known.delete(app)

export const withJoined = (servers: Servers, joined: Iterable<string>): Servers => ({ ...servers, hosts: [...servers.hosts, ...joined] })
export const learnJoined = (text: string, joined: Set<string>) => addTo(joined, joinedIn(text))
