import type { IpcAnswer, IpcCall, LoaderStats } from './api.ts'
import { message } from './message.ts'

type IpcHandler = { answer: (call: IpcCall) => IpcAnswer; owner: string }
type HttpHandler = { body: string }

export interface FetchFilter {
  realFetch: typeof fetch
  answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer, owner: string): () => void
  answerHttp(url: string, body: unknown): () => void
  onIpc(fn: (command: string, response: Promise<Response>) => void): void
}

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

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1
}

export function installFetchFilter(win: Window, stats: LoaderStats, report: (line: string) => void): FetchFilter | null {
  const realFetch = win.fetch
  if (typeof realFetch !== 'function') return null
  const ipc = new Map<string, IpcHandler[]>()
  const http = new Map<string, HttpHandler[]>()
  const callListeners: Array<(command: string, response: Promise<Response>) => void> = []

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
            const list = ipc.get(command)
            if (list) list.splice(list.indexOf(handler), 1)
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

  const wrapped = function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    let command: string | null = null
    let synthetic: Response | null = null
    try {
      const url = requestUrl(input)
      command = ipcCommand(url)
      synthetic = answerFor(url, command, init)
    } catch (e) {
      synthetic = null
      stats.errors.push('fetch: ' + message(e))
    }
    if (synthetic) return Promise.resolve(synthetic)
    const response = realFetch.apply(win, arguments as unknown as [RequestInfo | URL, RequestInit?])
    try {
      if (command !== null) for (const fn of callListeners) fn(command, response)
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
  }
}
