import { addTo, learn, nothingKnown, redact, type Known } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import type { App } from './app.ts'
import { refusalOf } from './commands.ts'
import { hideInLines, hideSecrets, hideShapes, REPLACED } from './secrets.ts'
import { joinedIn, learnJoined, NO_SERVERS, readServers, withJoined, withoutSaved, withoutServers, type Servers } from './servers.ts'

interface Memory extends Known {
  joined: Set<string>
  shown: Map<string, Set<string>>
}

const ONLY_FOR_OUR_PROGRAM: Record<string, string> = { evidence: 'folder', closeGame: 'folder', kept: 'copies', fullPath: 'path', unzip: 'toPlace' }
const CHOICES: Record<string, Record<string, string>> = {
  start: { world: 'worlds.folder', server: 'servers.name' },
  backupWorld: { world: 'worlds.folder' },
  log: { name: 'files.name' },
  change: { file: 'file', world: 'worlds.folder' },
  restoreWorld: { backup: 'file' },
  renameWorld: { world: 'worlds.folder' },
  deleteWorld: { world: 'worlds.folder' },
  exportPack: { files: 'file' },
  importInstance: { instance: 'launchers.instances' },
  serverStatus: { server: 'servers.name' },
  server: { server: 'servers.name' },
  shortcut: { world: 'worlds.folder', server: 'servers.name' },
}
const SAME_PLACE: Record<string, string> = { file: 'file', backup: 'file', world: 'worlds.folder', id: 'id', running: 'id' }
const PLACES = Object.fromEntries(Object.values(CHOICES).flatMap((fields) => Object.values(fields).map((place) => [place, true])))
const OF_ACCOUNTS = ['switchAccount', 'signOut', 'collection', 'changeCollection', 'skin']
const GOES_OUT = ['query', 'project', 'version', 'pack', 'minecraft', 'loader', 'loaderVersion']
const OWN_WORDS = ['file', 'name', 'world', 'server', 'kind', 'id', 'project', 'version']
const SAYS_WHAT_WAS_ASKED = ['NOT_FOUND', 'BAD_REQUEST', 'EXISTS']
const VERSION_FIELD = /^(?:version|loaderVersion|java|number|from|to|update)$/
const VERSION = /^v?\d[\w.+-]*$/
const LONGEST_NAME = 300
const HIDDEN_SECRETS = /\{(?:REDACTED|DISCORD_WEBHOOK|[A-Z_]+_TOKEN)\}/g
const ARGS = 'arguments.properties'
const MOST_SHOWN = 5000

const memories = new WeakMap<App, Memory>()
const done = new WeakMap<object, string[]>()

export function memoryOf(app: App): Memory {
  const memory = memories.get(app) ?? { ...nothingKnown(), joined: new Set(), shown: new Map() }
  memories.set(app, memory)
  return memory
}

export function learnLog(app: App, text: string) {
  const memory = memoryOf(app)
  learn(text, memory, true)
  learnJoined(text, memory.joined)
}

export function hideText(text: string, known: Known = learn(text, undefined, true), servers: Servers = NO_SERVERS): string {
  return withoutServers(redact(hideInLines(text), known, true), withJoined(servers, joinedIn(text)))
}

export function hideFile(file: string, text: string, whole: string, servers: Servers, app?: App): string {
  const known = learn(whole, undefined, true)
  const memory = app && memoryOf(app)
  if (memory) for (const key of ['people', 'computers', 'own', 'players', 'ids'] as const) addTo(known[key], memory[key])
  const hidden = redact(hideSecrets(text, file), known, true).replace(/^(\uFEFF?lastServer:)[^\r\n]+/gm, '$1{SERVER_ADDRESS}')
  return withoutServers(hidden, withJoined(servers, [...joinedIn(text), ...(memory?.joined ?? [])]))
}

export function holdsSecret(file: string, bytes: Uint8Array): boolean {
  const readAs = (encoding: string) => new TextDecoder(encoding).decode(bytes)
  const isWide = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)
  const text = isWide ? readAs(bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : bytes.includes(0) ? readAs('latin1') : readAs('utf-8')
  const count = (shown: string) => shown.match(HIDDEN_SECRETS)?.length ?? 0
  const shown = bytes.includes(0) && !isWide ? hideShapes(text) : hideFile(file, text, text, NO_SERVERS)
  return count(shown) > count(text)
}

export function hideName(app: App, name: string, servers: Servers): string {
  const memory = memoryOf(app)
  const all = withJoined(servers, memory.joined)
  return hideText(withoutSaved(name, all), memory, all)
}

export async function showArgs(app: App, id: string, args: string[]): Promise<string[]> {
  const servers = await readServers(app, id)
  return args.map((arg) => hideFile(ARGS, arg, args.join('\n'), servers, app))
}

export async function hideLog(app: App, id: string, text: string): Promise<string> {
  const memory = memoryOf(app)
  const servers = withJoined(await readServers(app, id), memory.joined)
  return withoutServers(redact(hideInLines(text), memory, true), servers)
}

export function hiddenAlready<T extends object>(answer: T, ...keys: string[]): T {
  done.set(answer, keys)
  return answer
}

function realName(app: App, scope: string, asked: string): string {
  const real = [...(memoryOf(app).shown.get(`${scope}\n${asked}`) ?? [])]
  if (real.length > 1) throw new Refusal('REFUSED', `More than one thing here is shown as "${asked}", because the private part of the name was replaced. Only the user can choose one.`)
  return real[0] ?? asked
}

export function noteFile(app: App, id: string, real: string, shown: string): void {
  if (real === shown) return
  const { shown: all } = memoryOf(app)
  const scope = `${id}file\n${shown}`
  all.set(scope, (all.get(scope) ?? new Set()).add(real))
}

export const realFile = (app: App, id: string, shown: string): string => realName(app, `${id}file`, shown)

function mapFields(asked: unknown, change: (key: string, text: string) => string, key = ''): unknown {
  if (typeof asked === 'string') return change(key, asked)
  if (Array.isArray(asked)) return asked.map((one) => mapFields(one, change, key))
  if (asked && typeof asked === 'object' && !(asked instanceof AbortSignal)) return Object.fromEntries(Object.entries(asked).map(([name, value]) => [name, mapFields(value, change, name)]))
  return asked
}

async function serversInNames(app: App, answer: unknown): Promise<Servers> {
  const { instances = [] } = (answer ?? {}) as { instances?: Array<{ id: string; name?: string; modpack?: string | null }> }
  const all = await Promise.all(instances.filter(({ name, modpack }) => /\w[._-]\w/.test(`${name} ${modpack}`)).map(({ id }) => readServers(app, id)))
  return { hosts: all.flatMap(({ hosts }) => hosts), isComplete: all.every(({ isComplete }) => isComplete) }
}

export function guarded(app: App, hands: Record<string, Hand>): Record<string, Hand> {
  const guard = (name: string, hand: Hand): Hand => async (given: Args) => {
    const memory = memoryOf(app)
    const id = typeof given.id === 'string' ? realName(app, 'id', given.id) : ''
    const reading = id && !OF_ACCOUNTS.includes(name) ? readServers(app, id) : Promise.resolve(NO_SERVERS)
    const asked = new Set<string>()
    const words = new Set<string>()
    mapFields(given, (key, text) => {
      if (OWN_WORDS.includes(key)) words.add(text).add(text.replaceAll('\\', '/'))
      if (name === 'change' || key === 'name') asked.add(text)
      return text
    })
    const hideWith = (servers: Servers) => {
      addTo(memory.joined, servers.hosts)
      const all = withJoined(servers, memory.joined)
      const hide = (text: string): string => hideText(withoutSaved(text, all), memory, all)
      const show = (text: string, key: string, parent: string): string => {
        if (asked.has(text) && name !== 'instances') return text
        if (VERSION_FIELD.test(key) && VERSION.test(text)) return text
        const shown = hide(text)
        const place = SAME_PLACE[key] ?? `${parent}.${key}`
        if (shown !== text && (['id', 'file'].includes(place) || place in PLACES)) {
          const scope = `${place === 'id' ? '' : id}${place}\n${shown}`
          if (memory.shown.size > MOST_SHOWN) memory.shown.clear()
          memory.shown.set(scope, (memory.shown.get(scope) ?? new Set()).add(text))
        }
        return shown
      }
      const walk = (value: unknown, open: string[], key = '', parent = ''): unknown => {
        if (typeof value === 'string') return show(value, key, parent)
        if (Array.isArray(value)) return value.map((one) => walk(one, [], key, parent))
        if (!value || typeof value !== 'object') return value
        const kept = [...open, ...(done.get(value) ?? [])]
        return Object.fromEntries(Object.entries(value).map(([field, one]) => (kept.includes(field) ? [field, one] : [hide(field), walk(one, [], field, key)])))
      }
      return { hide, walk }
    }
    try {
      const choices = CHOICES[name] ?? {}
      const args = mapFields(given, (key, text) => {
        if (!REPLACED.test(text)) return text
        if (GOES_OUT.includes(key)) throw new Refusal('REFUSED', `"${text}" stands for something private that was replaced before you saw it. It is not sent to Modrinth.`)
        return choices[key] ? realName(app, `${id}${choices[key]}`, text) : text
      }) as Args
      const answer = await hand(id ? { ...args, id } : args)
      return hideWith(name === 'instances' ? await serversInNames(app, answer) : await reading).walk(answer, ONLY_FOR_OUR_PROGRAM[name] ? [ONLY_FOR_OUR_PROGRAM[name]] : [])
    } catch (e) {
      const { code, message } = refusalOf(e)
      const own = [...words].filter((word) => word && message.includes(`"${word}"`) && (SAYS_WHAT_WAS_ASKED.includes(code) || word.includes('/')))
      const marked = own.reduce((text, word, i) => text.replaceAll(`"${word}"`, `"\uE000${i}\uE000"`), message)
      throw new Refusal(code, hideWith(await reading).hide(marked).replace(/\uE000(\d+)\uE000/g, (_, i) => own[Number(i)] ?? ''))
    }
  }
  return Object.fromEntries(Object.entries(hands).map(([name, hand]) => [name, guard(name, hand)]))
}
