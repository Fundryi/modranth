import { addTo, isAddress } from '../modules/shared/redact.ts'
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
const DOMAIN = `(?:[\\w-]{1,63}\\.){1,8}(?:${TOP})`
const PUBLIC = /(?:^|\.)(?:modrinth\.com|mojang\.com|minecraft\.net|minecraftservices\.com|minecraft-services\.net|playfabapi\.com|minecraftforge\.net|neoforged\.net|fabricmc\.net|quiltmc\.org|spongepowered\.org|papermc\.io|curseforge\.com|forgecdn\.net|github\.com|githubusercontent\.com|github\.io|gitlab\.com|jitpack\.io|maven\.org|apache\.org|lwjgl\.org|oracle\.com|java\.net|openjdk\.org|adoptium\.net|azul\.com|microsoft\.com|live\.com|xboxlive\.com|google\.com|googleapis\.com|cloudflare\.com|amazonaws\.com|discord\.(?:com|gg)|discordapp\.com|slack\.com|sentry\.io)$/i
const REVERSED = /^(?:com|net|org|io|dev|me|de|eu|gg|info|xyz|ru|uk|fr|it|nl|pl|cn|jp|br|ca|us|cc|co|app|games?)\./i
const OWN = /^(?:localhost|127\.[\d.]+|0\.0\.0\.0|\[?::1?\]?)$/i
const WEB_PORT = /^(?:80|443)$/

const JOINED = /\bConnecting to ([^\s,{]{1,255})(?:, |:)\d+/g
const WITH_PORT = new RegExp(`(?<![\\w.-])(${DOMAIN}):(\\d{2,5})(?![\\w.])`, 'gi')
const IN_FIELD = new RegExp(`((?:host(?:name)?|addr(?:ess)?|server(?:[_ -]?(?:ip|name))?|(?:\\b|_)ip|domain)["']?\\s*[:=]\\s*["']?)(${DOMAIN})(?=["'\\s,;:/}\\]]|$)`, 'gi')
const IN_LINK = new RegExp(`((?:\\{REDACTED\\}@|\\b(?:mysql|mariadb|postgres(?:ql)?|mongodb(?:\\+srv)?|rediss?|amqps?|mqtts?|sqlserver|s?ftp|ssh|smtps?|minecraft)://))([\\w-]+(?:\\.[\\w-]+)*)`, 'gi')
const NOT_A_FILE = '(?<!\\.(?:so|sh|cc|id|in|is|no|my))'
const ANY_DOMAIN = new RegExp(`(?<![\\w.@$-])(${DOMAIN})${NOT_A_FILE}(?![\\w$-]|\\.(?!(?:jar|zip)\\b)\\w)`, 'gi')
const ANY_IN_NAME = new RegExp(`(?<![A-Za-z\\d.-])(${DOMAIN})${NOT_A_FILE}(?![\\w-])`, 'gi')
const NAMED_AFTER = new RegExp(`(?<=multiplayer_|servers/)(${DOMAIN})(?![\\w-])`, 'gi')
const IN_NAME = /(?<!\d|\d\.)\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g

const isOwn = (host: string) => OWN.test(host)
const isOpen = (host: string) => isOwn(host) || PUBLIC.test(host)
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
  const named = [...text.matchAll(WITH_PORT)].flatMap(([, host = '', port = '']) => (isOpen(host) || REVERSED.test(host) || WEB_PORT.test(port) ? [] : [host]))
  return [...new Set([...[...text.matchAll(JOINED)].map(([, host = '']) => host), ...named])]
}

export const withoutJoined = (text: string, whole: string): string => joinedIn(whole).reduce(withoutServer, text)

export function withoutServers(text: string, { hosts, isComplete }: Servers): string {
  const hide = (all: string, before: string, host: string) => (isOpen(host) || REVERSED.test(host) ? all : before + ADDRESS)
  const out = [...new Set(hosts)].sort((a, b) => b.length - a.length).reduce(withoutServer, text).replace(IN_LINK, hide).replace(IN_FIELD, hide)
  return isComplete ? out : out.replace(ANY_DOMAIN, hideUnknown)
}

export function nameWithoutServers(name: string, { hosts, isComplete }: Servers): string {
  const saved = hosts.map(hostOf).filter((host) => /[.:]/.test(host)).reduce((now, host) => {
    const written = escaped(host.replace(/^\[|\]$/g, '')).replace(/\\\.|:/g, (sign) => (sign === ':' ? '[:._-]' : '[._-]'))
    return now.replace(new RegExp(`\\[?(?<![A-Za-z\\d])${written}(?![A-Za-z\\d])\\]?`, 'gi'), ADDRESS)
  }, name)
  const single = hosts.map(hostOf).filter((host) => host && !/[.:]/.test(host)).reduce((now, host) => now.replace(new RegExp(`(?<=servers?/|multiplayer_)${escaped(host)}(?=\\.\\w+$|$)`, 'gi'), ADDRESS), saved)
  const out = single
    .replace(NAMED_AFTER, (host) => (isOpen(host) ? host : ADDRESS))
    .replace(IN_NAME, (address) => (isAddress(address, 'ip ', '') ? ADDRESS : address))
  return isComplete ? out : out.replace(ANY_IN_NAME, hideUnknown)
}

const known = new WeakMap<App, Map<string, { until: number; servers: Servers }>>()

async function askServers(app: App, id: string): Promise<Servers> {
  const [worlds, options] = await Promise.all([
    app.call<Array<{ type: string; address?: string }>>('worlds', { instanceId: id }),
    app.call<number[]>('file', { instanceId: id, path: 'options.txt' }).then((bytes) => new TextDecoder().decode(new Uint8Array(bytes)), () => ''),
  ])
  const last = /^\uFEFF?lastServer:([^\r\n]+)/m.exec(options)?.[1]?.replaceAll('\\', '')
  return { hosts: [...worlds.flatMap(({ type, address }) => (type === 'server' && address ? [address] : [])), ...(last ? [last] : [])], isComplete: true }
}

export async function readServers(app: App, id: string): Promise<Servers> {
  const all = known.get(app) ?? new Map<string, { until: number; servers: Servers }>()
  known.set(app, all)
  const before = all.get(id)
  if (before && Date.now() < before.until) return before.servers
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<Servers>((resolve) => {
    timer = setTimeout(() => resolve(UNKNOWN), WAIT_MS)
  })
  const servers = await Promise.race([askServers(app, id).catch(() => UNKNOWN), late]).finally(() => clearTimeout(timer))
  if (servers.isComplete) all.set(id, { until: Date.now() + KNOWN_MS, servers })
  return servers
}

export const withJoined = (servers: Servers, joined: Iterable<string>): Servers => ({ ...servers, hosts: [...servers.hosts, ...joined] })
export const learnJoined = (text: string, joined: Set<string>) => addTo(joined, joinedIn(text))
