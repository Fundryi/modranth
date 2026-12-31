import type { IpcAnswer, IpcCall, LaterAnswer, LoaderStats } from './api.ts'
import { message } from './message.ts'

type IpcHandler = { answer: (call: IpcCall) => IpcAnswer; owner: string }
type LaterHandler = { answer: (call: IpcCall) => Promise<LaterAnswer> | undefined; owner: string }
type HttpHandler = { body: string }
type Wait = (args: unknown) => Promise<unknown> | null

type Sent = (args: unknown) => ((answer: unknown) => void) | void

export interface FetchFilter {
  realFetch: typeof fetch
  answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer, owner: string): () => void
  answerLater(command: string, answer: (call: IpcCall) => Promise<LaterAnswer> | undefined, owner: string): () => void
  answerHttp(url: string, body: unknown): () => void
  onIpc(fn: (command: string, response: Promise<Response>) => void): void
  holdIpc(command: string, wait: Wait): () => void
  followIpc(command: string, sent: Sent): () => void
  askEarly<T>(command: string, args: Record<string, unknown>, isRead: boolean, invoke: (command: string, args: unknown) => Promise<T>): Promise<T> | null
}

interface Early {
  isRead: boolean
  forApp: Promise<Response> | null
}

const SHARED = 'plugin:cache|get_'
const MOST_HELD_MS = 1500
const OWN_REQUEST_MS = 400
const IPC_URL = /^(?:https?:\/\/ipc\.localhost|ipc:\/\/localhost)\/([^?#]*)/

function requestUrl(input: unknown): string {
  if (typeof input === 'string') return input
  if (typeof URL !== 'undefined' && input instanceof URL) return input.href
  if (input && typeof (input as { url?: unknown }).url === 'string') return (input as { url: string }).url
  return String(input)
}

function ipcCommand(url: string): string | null {
  const match = IPC_URL.exec(url)
  if (!match) return null
  try {
    return decodeURIComponent(match[1] ?? '')
  } catch {
    return match[1] ?? ''
  }
}

function callArgs(init: unknown): unknown {
  const body = init && typeof init === 'object' ? (init as { body?: unknown }).body : undefined
  if (typeof body !== 'string') return undefined
  try {
    return JSON.parse(body)
  } catch {
    return body
  }
}

function syntheticResponse(json: string, tauri: boolean): Response {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (tauri) headers['Tauri-Response'] = 'ok'
  return new Response(json, { status: 200, headers })
}

function sharedResponse(take: () => unknown, ask: () => Promise<Response>): Response {
  const response = new Response(null, { headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' } })
  const json = async () => {
    try {
      return take()
    } catch {
      return (await ask()).json()
    }
  }
  return Object.defineProperties(response, {
    json: { value: json },
    text: { value: async () => (await ask()).text() },
    arrayBuffer: { value: async () => (await ask()).arrayBuffer() },
    blob: { value: async () => (await ask()).blob() },
    bytes: { value: async () => (await ask()).bytes() },
    clone: { value: () => sharedResponse(take, ask) },
  })
}

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1
}

export function installFetchFilter(win: Window, stats: LoaderStats, report: (line: string) => void): FetchFilter | null {
  const realFetch = win.fetch
  if (typeof realFetch !== 'function') return null
  const ipc = new Map<string, IpcHandler[]>()
  const later = new Map<string, LaterHandler[]>()
  const http = new Map<string, HttpHandler[]>()
  const followers = new Map<string, Sent[]>()
  const callListeners: Array<(command: string, response: Promise<Response>) => void> = []
  const holds = new Map<string, Wait[]>()

  const heldFor = (command: string, init: unknown): Promise<unknown> | null => {
    const waits = [...(holds.get(command) ?? [])].flatMap((wait) => {
      try {
        return wait(callArgs(init)) ?? []
      } catch (e) {
        stats.errors.push(`hold ${command}: ${message(e)}`)
        return []
      }
    })
    return waits.length ? Promise.race([Promise.allSettled(waits), new Promise((resolve) => win.setTimeout(resolve, MOST_HELD_MS))]) : null
  }

  const early = new Map<string, Early>()
  const running = new Set<string>()
  let isSharing = false

  const startEarly = (key: string, entry: Early, ask: () => Promise<Response>): Promise<Response> => {
    const response = ask()
    const both = entry.isRead ? response.then((r) => [r, r.clone()] as const) : null
    const own = both ? both.then(([first]) => first) : Promise.resolve(syntheticResponse('null', true))
    entry.forApp = both ? both.then(([, copy]) => copy) : response
    entry.forApp.catch(() => {})
    const forget = () => {
      if (early.get(key) === entry) early.delete(key)
    }
    response.then(forget, forget)
    return own
  }
  const askForApp = (key: string, ask: () => Promise<Response>): Promise<Response> => {
    const shared = early.get(key)?.forApp
    if (shared) early.delete(key)
    const response = shared ?? ask()
    running.add(key)
    const done = () => running.delete(key)
    response.then(done, done)
    return response
  }

  const answerFor = (url: string, command: string | null, init: unknown): Response | null => {
    if (command !== null) {
      stats.ipcSeen++
      const handlers = ipc.get(command)
      if (handlers) {
        for (const handler of [...handlers]) {
          let json: string | undefined
          try {
            const result = handler.answer({ command, args: callArgs(init) })
            if (result === undefined) continue
            json = result.value === undefined ? 'null' : JSON.stringify(result.value)
            if (json === undefined) json = 'null'
          } catch (e) {
            remove(ipc, command, handler)()
            report(`${handler.owner}: IPC answer for ${command} threw (${message(e)}), removed`)
            continue
          }
          bump(stats.ipcAnswered, command)
          return syntheticResponse(json, true)
        }
      }
      bump(stats.ipcPassedThrough, command)
      return null
    }
    const handlers = http.get(url)
    const handler = handlers && handlers[0]
    if (handler) {
      bump(stats.httpAnswered, url)
      return syntheticResponse(handler.body, false)
    }
    return null
  }

  const whicheverIsFirst = (answer: Promise<LaterAnswer>, ask: () => Promise<Response>): Promise<Response> => {
    let own: Promise<Response> | null = null
    const askOnce = () => (own ??= ask())
    let timer = 0
    const late = new Promise<Response>((resolve) => {
      timer = win.setTimeout(() => resolve(askOnce()), OWN_REQUEST_MS)
    })
    const ours = answer.catch(() => null).then((take) => {
      win.clearTimeout(timer)
      return take ? sharedResponse(take, askOnce) : askOnce()
    })
    return Promise.race([ours, late])
  }
  const answerLater = (command: string | null, init: unknown, ask: () => Promise<Response>): Promise<Response> => {
    for (const { answer, owner } of later.get(command ?? '') ?? []) {
      try {
        const found = answer({ command: command ?? '', args: callArgs(init) })
        if (found) return whicheverIsFirst(found, ask)
      } catch (e) {
        report(`${owner}: later answer for ${command} threw (${message(e)})`)
      }
    }
    return ask()
  }

  const follow = (command: string, init: unknown, response: Promise<Response>) => {
    for (const sent of followers.get(command) ?? []) {
      const done = sent(callArgs(init))
      if (!done) continue
      response
        .then(
          async (r) => {
            if (r.headers.get('Tauri-Response') === 'ok') done(await r.clone().json())
          },
          () => {},
        )
        .catch((e: unknown) => report(`answer of ${command} not read (${message(e)})`))
    }
  }

  const wrapped = function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    let command: string | null = null
    let synthetic: Response | null = null
    let key: string | null = null
    let held: Promise<unknown> | null = null
    const ask = () => realFetch.apply(win, arguments as unknown as [RequestInfo | URL, RequestInit?])
    try {
      const url = requestUrl(input)
      command = ipcCommand(url)
      if (isSharing && command?.startsWith(SHARED)) {
        key = command + String(init?.body)
        const entry = early.get(key)
        if (entry && !entry.forApp) return startEarly(key, entry, ask)
      }
      synthetic = answerFor(url, command, init)
      if (command !== null && !synthetic && holds.has(command)) held = heldFor(command, init)
    } catch (e) {
      synthetic = null
      stats.errors.push('fetch: ' + message(e))
    }
    if (synthetic) return Promise.resolve(synthetic)
    const next = () => answerLater(command, init, () => (key === null ? ask() : askForApp(key, ask)))
    const response = held ? held.then(next) : next()
    try {
      if (command !== null) for (const fn of callListeners) fn(command, response)
      if (command !== null && followers.has(command)) follow(command, init, response)
    } catch (e) {
      stats.errors.push('fetch: ' + message(e))
    }
    return response
  }
  win.fetch = wrapped as typeof fetch

  const remove = <T>(map: Map<string, T[]>, key: string, item: T) => () => {
    const list = map.get(key)
    if (!list) return
    const index = list.indexOf(item)
    if (index >= 0) list.splice(index, 1)
  }

  return {
    realFetch,
    answerIpc(command, answer, owner) {
      const handler = { answer, owner }
      const list = ipc.get(command) ?? []
      list.push(handler)
      ipc.set(command, list)
      return remove(ipc, command, handler)
    },
    answerLater(command, answer, owner) {
      const handler = { answer, owner }
      later.set(command, [...(later.get(command) ?? []), handler])
      return remove(later, command, handler)
    },
    answerHttp(url, body) {
      const json = JSON.stringify(body === undefined ? null : body) ?? 'null'
      const handler = { body: json }
      const list = http.get(url) ?? []
      list.push(handler)
      http.set(url, list)
      return remove(http, url, handler)
    },
    onIpc(fn) {
      callListeners.push(fn)
    },
    holdIpc(command, wait) {
      holds.set(command, [...(holds.get(command) ?? []), wait])
      return () => {
        const left = (holds.get(command) ?? []).filter((other) => other !== wait)
        if (left.length) holds.set(command, left)
        else holds.delete(command)
      }
    },
    followIpc(command, sent) {
      followers.set(command, [...(followers.get(command) ?? []), sent])
      return remove(followers, command, sent)
    },
    askEarly(command, args, isRead, invoke) {
      const key = command + JSON.stringify(args)
      isSharing = true
      if (stats.fallbackWarningSeen || early.has(key) || running.has(key)) return null
      const entry: Early = { isRead, forApp: null }
      early.set(key, entry)
      try {
        return invoke(command, args)
      } finally {
        if (!entry.forApp) early.delete(key)
      }
    },
  }
}
