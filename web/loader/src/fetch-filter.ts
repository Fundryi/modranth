import type { IpcAnswer, IpcCall, LaterAnswer, LoaderStats } from './api.ts'
import { message } from './message.ts'

type Hold = (args: unknown) => Promise<unknown> | null
export type Gate = (args: unknown) => Promise<((isDone: boolean) => void) | void> | null
type Answer = (call: IpcCall) => IpcAnswer
type Later = (call: IpcCall) => Promise<LaterAnswer> | undefined
type Follow = (args: unknown) => ((answer: unknown) => void) | void
type Ask = () => Promise<Response>

export class Refused extends Error {
  isQuiet: boolean
  constructor(text: string, isQuiet = false) {
    super(text)
    this.isQuiet = isQuiet
  }
}

export interface FetchFilter {
  realFetch: typeof fetch
  holdIpc(command: string, wait: Hold, owner: string): () => void
  gateIpc(command: string, gate: Gate, owner: string): () => void
  answerIpc(command: string, answer: Answer, owner: string): () => void
  answerLater(command: string, answer: Later, owner: string): () => void
  followIpc(command: string, sent: Follow, owner: string): () => void
  answerHttp(url: string, body: unknown): () => void
  onIpc(fn: (command: string, response: Promise<Response>) => void): void
  askEarly<T>(command: string, args: Record<string, unknown>, isRead: boolean, invoke: (command: string, args: unknown) => Promise<T>): Promise<T> | null
  uninstall(): void
}

interface Handler<F> {
  run: F
  owner: string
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

const isOk = (response: Response) => response.headers.get('Tauri-Response') === 'ok'

function jsonResponse(value: unknown, headers: Record<string, string> = { 'Tauri-Response': 'ok' }): Response {
  return new Response(JSON.stringify(value) ?? 'null', { status: 200, headers: { 'Content-Type': 'application/json', ...headers } })
}

function valueResponse(value: unknown): Response {
  const whole = () => jsonResponse(value)
  return Object.defineProperties(new Response(null, { headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' } }), {
    json: { value: async () => value },
    text: { value: () => whole().text() },
    arrayBuffer: { value: () => whole().arrayBuffer() },
    blob: { value: () => whole().blob() },
    bytes: { value: () => whole().bytes() },
    clone: { value: () => valueResponse(structuredClone(value)) },
  })
}

function handlers<F>() {
  const all = new Map<string, ReadonlyArray<Handler<F>>>()
  return {
    of: (key: string) => all.get(key) ?? [],
    add(key: string, run: F, owner: string): () => void {
      const handler = { run, owner }
      all.set(key, [...(all.get(key) ?? []), handler])
      return () => {
        const left = (all.get(key) ?? []).filter((other) => other !== handler)
        if (left.length) all.set(key, left)
        else all.delete(key)
      }
    },
  }
}

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1
}

export function installFetchFilter(win: Window, stats: LoaderStats, report: (line: string) => void): FetchFilter | null {
  const realFetch = win.fetch
  if (typeof realFetch !== 'function') return null
  const holds = handlers<Hold>()
  const gates = handlers<Gate>()
  const answers = handlers<Answer>()
  const laters = handlers<Later>()
  const follows = handlers<Follow>()
  const pages = handlers<() => Response>()
  const callListeners: Array<(command: string, response: Promise<Response>) => void> = []

  const failed = (owner: string, step: string, command: string, e: unknown) => report(`${owner}: ${step} ${command} threw (${message(e)})`)
  const each = <F, R>(step: string, command: string, all: ReadonlyArray<Handler<F>>, call: (run: F) => R | null | undefined | void): Array<Handler<R>> =>
    all.flatMap(({ run, owner }) => {
      try {
        const given = call(run)
        return given ? [{ run: given, owner }] : []
      } catch (e) {
        failed(owner, step, command, e)
        return []
      }
    })

  const held = (command: string, init: unknown): Promise<unknown> | null => {
    const waits = each('hold of', command, holds.of(command), (wait) => wait(callArgs(init)))
    return waits.length ? Promise.race([Promise.allSettled(waits.map(({ run }) => run)), new Promise((resolve) => win.setTimeout(resolve, MOST_HELD_MS))]) : null
  }

  const passGates = async (command: string, init: unknown, go: () => Promise<Response>): Promise<Response> => {
    const ends: Array<Handler<(isDone: boolean) => void>> = []
    const end = (isDone: boolean) => {
      for (const { run, owner } of ends) {
        try {
          run(isDone)
        } catch (e) {
          failed(owner, 'end of the gate of', command, e)
        }
      }
    }
    const passed = new Set<Handler<Gate>>()
    for (let gate: Handler<Gate> | undefined; (gate = gates.of(command).find((one) => !passed.has(one))); ) {
      const { run, owner } = gate
      passed.add(gate)
      try {
        const last = await run(callArgs(init))
        if (last) ends.push({ run: last, owner })
      } catch (e) {
        if (e instanceof Refused) {
          end(false)
          if (e.isQuiet) return jsonResponse(null)
          return jsonResponse({ message: e.message, code: 'modranth_refused' }, { 'Tauri-Response': 'error' })
        }
        failed(owner, 'gate of', command, e)
      }
    }
    try {
      const response = await go()
      end(isOk(response))
      return response
    } catch (e) {
      end(false)
      throw e
    }
  }

  const answered = (command: string, init: unknown): Promise<Response> | null => {
    const [first] = each('answer to', command, answers.of(command), (answer) => {
      const given = answer({ command, args: callArgs(init) })
      return given && jsonResponse(given.value)
    })
    bump(first ? stats.ipcAnswered : stats.ipcPassedThrough, command)
    return first ? Promise.resolve(first.run) : null
  }

  const answeredLater = (command: string, init: unknown, ask: Ask): Promise<Response> | null => {
    const coming = each('later answer to', command, laters.of(command), (answer) => answer({ command, args: callArgs(init) }))
    if (!coming.length) return null
    return new Promise((resolve, reject) => {
      let isAsked = false
      const askApp = () => {
        if (isAsked) return
        isAsked = true
        win.clearTimeout(timer)
        ask().then(resolve, reject)
      }
      const timer = win.setTimeout(askApp, OWN_REQUEST_MS)
      const takeFirst = async () => {
        for (const { run, owner } of coming) {
          const take = await run.catch(() => null)
          if (isAsked) return
          try {
            if (!take) continue
            resolve(valueResponse(take()))
            return win.clearTimeout(timer)
          } catch (e) {
            failed(owner, 'later answer to', command, e)
          }
        }
        askApp()
      }
      void takeFirst()
    })
  }

  const follow = (command: string, init: unknown, response: Promise<Response>): void => {
    for (const { run: done, owner } of each('follower of', command, follows.of(command), (sent) => sent(callArgs(init)))) {
      const read = async (r: Response) => {
        if (isOk(r)) done(await r.clone().json())
      }
      response.then((r) => read(r).catch((e: unknown) => failed(owner, 'follower of', command, e)), () => {})
    }
  }

  const early = new Map<string, Early>()
  const running = new Set<string>()
  let isSharing = false
  let isOff = false

  const startEarly = (key: string, entry: Early, ask: Ask): Promise<Response> => {
    const response = ask()
    const both = entry.isRead ? response.then((r) => [r, r.clone()] as const) : null
    entry.forApp = both ? both.then(([, copy]) => copy) : response
    entry.forApp.catch(() => {})
    const forget = () => {
      if (early.get(key) === entry) early.delete(key)
    }
    response.then(forget, forget)
    return both ? both.then(([own]) => own) : Promise.resolve(jsonResponse(null))
  }

  const handle = (command: string, init: unknown, ask: Ask): Promise<Response> => {
    stats.ipcSeen++
    const key = isSharing && command.startsWith(SHARED) ? command + String((init as RequestInit | undefined)?.body) : null
    const entry = key === null ? undefined : early.get(key)
    if (key !== null && entry && !entry.forApp) return startEarly(key, entry, ask)
    const shared = entry?.forApp
    if (key !== null) early.delete(key)
    const send = () => shared ?? ask()

    const go = () => {
      const response = answered(command, init) ?? answeredLater(command, init, send) ?? send()
      follow(command, init, response)
      return response
    }
    const pass = () => (gates.of(command).length ? passGates(command, init, go) : go())
    const hold = held(command, init)
    const response = hold ? hold.then(pass) : pass()

    if (key !== null) {
      const done = () => running.delete(key)
      running.add(key)
      response.then(done, done)
    }
    for (const fn of callListeners) {
      try {
        fn(command, response)
      } catch (e) {
        stats.errors.push('fetch: ' + message(e))
      }
    }
    return response
  }

  const wrapped = function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    let sent: Promise<Response> | null = null
    const ask = () => (sent ??= realFetch.apply(win, arguments as unknown as [RequestInfo | URL, RequestInit?]))
    if (isOff) return ask()
    try {
      const url = requestUrl(input)
      const command = ipcCommand(url)
      if (command !== null) return handle(command, init, ask)
      const [page] = pages.of(url)
      if (!page) return ask()
      bump(stats.httpAnswered, url)
      return Promise.resolve(page.run())
    } catch (e) {
      stats.errors.push('fetch: ' + message(e))
      return ask()
    }
  }
  win.fetch = wrapped as typeof fetch

  return {
    realFetch,
    holdIpc: holds.add,
    gateIpc: gates.add,
    answerIpc: answers.add,
    answerLater: laters.add,
    followIpc: follows.add,
    answerHttp: (url, body) => pages.add(url, () => jsonResponse(body, {}), 'page'),
    onIpc(fn) {
      callListeners.push(fn)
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
    uninstall() {
      isOff = true
      if (win.fetch === wrapped) win.fetch = realFetch
    },
  }
}
