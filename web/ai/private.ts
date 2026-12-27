import { addTo, learn, nothingKnown, redact, type Known } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import type { App } from './app.ts'
import { refusalOf } from './commands.ts'
import { hideInLines, hideSecrets, REPLACED } from './secrets.ts'
import { joinedIn, learnJoined, NO_SERVERS, readServers, withJoined, withoutServers, type Servers } from './servers.ts'

interface Memory extends Known {
  joined: Set<string>
  shown: Map<string, Set<string>>
}

const READS_PRIVATE_PATHS = ['configs', 'config', 'configEdit']
const ONLY_FOR_OUR_PROGRAM: Record<string, string> = { evidence: 'folder' }
const LONGEST_NAME = 300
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
  learn(text, memory)
  learnJoined(text, memory.joined)
}

export function hideText(text: string, known: Known = learn(text), servers: Servers = NO_SERVERS): string {
  return withoutServers(redact(hideInLines(text), known), withJoined(servers, joinedIn(text)))
}

export function hideFile(file: string, text: string, whole: string, servers: Servers, app?: App): string {
  const own = learn(whole)
  const { players, ids } = app ? memoryOf(app) : own
  const known = { ...own, players: new Set([...own.players, ...players]), ids: new Set([...own.ids, ...ids]) }
  return withoutServers(redact(hideSecrets(text, file), known).replace(/^(\uFEFF?lastServer:)[^\r\n]+/gm, '$1{SERVER_ADDRESS}'), withJoined(servers, joinedIn(text)))
}

export async function hideLog(app: App, id: string, text: string): Promise<string> {
  const memory = memoryOf(app)
  const servers = withJoined(await readServers(app, id), memory.joined)
  return withoutServers(redact(hideInLines(text), memory), servers)
}

export function hiddenAlready<T extends object>(answer: T, ...keys: string[]): T {
  done.set(answer, keys)
  return answer
}

function realNames(app: App, id: string, asked: unknown): unknown {
  if (typeof asked === 'string' && REPLACED.test(asked)) {
    const real = [...(memoryOf(app).shown.get(`${id}\n${asked}`) ?? [])]
    if (real.length > 1) throw new Refusal('REFUSED', `More than one thing here is shown as "${asked}", because the private part of the name was replaced. Only the user can choose one.`)
    return real[0] ?? asked
  }
  if (Array.isArray(asked)) return asked.map((one) => realNames(app, id, one))
  if (asked && typeof asked === 'object' && !(asked instanceof AbortSignal)) return Object.fromEntries(Object.entries(asked).map(([key, value]) => [key, realNames(app, id, value)]))
  return asked
}

export function guarded(app: App, hands: Record<string, Hand>): Record<string, Hand> {
  const guard = (name: string, hand: Hand): Hand => async (args: Args) => {
    const id = typeof args.id === 'string' ? args.id : ''
    const reading = id ? readServers(app, id) : Promise.resolve(NO_SERVERS)
    const memory = memoryOf(app)
    const hideWith = (servers: Servers) => {
      addTo(memory.joined, servers.hosts)
      const all = withJoined(servers, memory.joined)
      const hide = (text: string): string => {
        const shown = hideText(text, memory, all)
        if (shown !== text && text.length <= LONGEST_NAME) {
          const key = `${id}\n${shown}`
          if (memory.shown.size > MOST_SHOWN) memory.shown.clear()
          memory.shown.set(key, (memory.shown.get(key) ?? new Set()).add(text))
        }
        return shown
      }
      const walk = (value: unknown, open: string[]): unknown => {
        if (typeof value === 'string') return hide(value)
        if (Array.isArray(value)) return value.map((one) => walk(one, []))
        if (!value || typeof value !== 'object') return value
        const kept = [...open, ...(done.get(value) ?? [])]
        return Object.fromEntries(Object.entries(value).map(([key, one]) => (kept.includes(key) ? [key, one] : [hide(key), walk(one, [])])))
      }
      return { hide, walk }
    }
    try {
      const answer = await hand(READS_PRIVATE_PATHS.includes(name) ? args : (realNames(app, id, args) as Args))
      return hideWith(await reading).walk(answer, ONLY_FOR_OUR_PROGRAM[name] ? [ONLY_FOR_OUR_PROGRAM[name]] : [])
    } catch (e) {
      const { code, message } = refusalOf(e)
      throw new Refusal(code, hideWith(await reading).hide(message))
    }
  }
  return Object.fromEntries(Object.entries(hands).map(([name, hand]) => [name, guard(name, hand)]))
}
