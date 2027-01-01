import { isRecord, type Store } from '../loader/src/settings.ts'
import { inOneLine } from './api.ts'
import { keep, MODULE, readStored } from './storage.ts'

export interface SeenProgram {
  name: string | null
  isConnected: boolean
  at: number
}

export interface Seen {
  list(): SeenProgram[]
  changesIn(): number | null
  hear(who: unknown, isLeaving: boolean): void
  onChange(fn: () => void): () => void
}

interface Visit {
  id: string
  name: string | null
  since: number
  at: number
  left?: boolean
}

const KEY = 'seen'
const TERMINAL = 'terminal'
const SILENT_AFTER_MS = 55_000
const MOST_KEPT = 20
const MOST_SHOWN = 3
const LONGEST_NAME = 40

const PROGRAMS: Array<[sent: string, name: string]> = [
  ['claudecode', 'Claude Code'],
  ['claudeai', 'Claude Desktop'],
  ['codex', 'Codex'],
  ['cursor', 'Cursor'],
  ['visualstudiocode', 'VS Code'],
  ['opencode', 'OpenCode'],
  ['lmstudio', 'LM Studio'],
  ['geminicli', 'Gemini CLI'],
  ['antigravity', 'Antigravity'],
  ['windsurf', 'Windsurf'],
  ['githubcopilot', 'GitHub Copilot'],
]

const isVisit = (one: unknown): one is Visit => isRecord(one) && typeof one.id === 'string' && (one.name === null || typeof one.name === 'string') && typeof one.since === 'number' && typeof one.at === 'number'

function programOf(who: unknown): Pick<Visit, 'id' | 'name'> | null {
  if (who === TERMINAL) return { id: TERMINAL, name: null }
  if (!isRecord(who) || typeof who.id !== 'string' || !who.id) return null
  const name = typeof who.name === 'string' ? who.name : ''
  const letters = name.toLowerCase().replace(/[^a-z]/g, '')
  const known = PROGRAMS.find(([sent]) => letters.startsWith(sent))
  return { id: who.id, name: known ? known[1] : inOneLine(typeof who.title === 'string' && who.title ? who.title : name, LONGEST_NAME) }
}

export function openSeen(store: Store): Seen {
  const listeners = new Set<() => void>()
  const read = (): Visit[] => {
    const all = readStored<unknown>(store, MODULE, KEY)
    return Array.isArray(all) ? all.filter(isVisit) : []
  }
  const isConnected = (visit: Visit) => !visit.left && Math.abs(Date.now() - visit.at) < SILENT_AFTER_MS
  return {
    list() {
      const all = read().map((visit) => ({ ...visit, isConnected: isConnected(visit) }))
      all.sort((a, b) => Number(b.isConnected) - Number(a.isConnected) || (b.isConnected ? b.since - a.since : b.at - a.at))
      return all.filter(({ name }, i) => all.findIndex((other) => other.name === name) === i).slice(0, MOST_SHOWN)
    },
    changesIn() {
      const ends = read().filter(isConnected).map(({ at }) => at + SILENT_AFTER_MS - Date.now())
      return ends.length ? Math.max(Math.min(...ends), 0) : null
    },
    hear(who, isLeaving) {
      const program = programOf(who)
      if (!program) return
      const all = read()
      const before = all.find(({ id }) => id === program.id)
      if (before?.left) return
      const now = Date.now()
      const others = all.filter((visit) => visit !== before && (visit.name !== program.name || isConnected(visit)))
      const visit: Visit = { ...program, since: before && isConnected(before) ? before.since : now, at: now, ...(isLeaving && { left: true }) }
      keep(store, MODULE, KEY, [visit, ...others].slice(0, MOST_KEPT))
      for (const fn of listeners) fn()
    },
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
