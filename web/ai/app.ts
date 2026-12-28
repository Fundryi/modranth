import type { ReadyApi } from '../loader/src/api.ts'
import { optionKey, type Store } from '../loader/src/settings.ts'
import { accountsIn } from './accounts.ts'
import { Refusal, type Args } from './api.ts'
import { accountRefusalOf, COMMANDS, isAboutAccounts, isAboutSkins, refusalOf, skinRefusalOf, type ChangingCommand, type Command, type ReadingCommand } from './commands.ts'
import type { Consent } from './consent.ts'
import { passGate } from './gate.ts'
import { noteFor } from './kept.ts'

export { readStored } from '../loader/src/settings.ts'

export const MODULE = 'ai'

export interface App {
  win: Window
  store: Store
  consent: Consent
  starting: Set<string>
  step?: number
  api(): ReadyApi
  call<T>(command: ReadingCommand, args?: Record<string, unknown>): Promise<T>
  change<T>(command: ChangingCommand, args: Record<string, unknown>, request: Args, note?: () => void): Promise<T>
  alone<T>(what: string | symbol, work: () => Promise<T>): Promise<T>
  told(): void
}

export function connectApp(win: Window, store: Store, consent: Consent, find: () => ReadyApi | null, told: () => void, isOn = () => true): App {
  const queues = new Map<string | symbol, Promise<unknown>>()
  const api = () => {
    const found = find()
    if (!found) throw new Refusal('NOT_READY', 'Modranth is not running in this start of the app. The user can turn it on again on the page of Modranth.')
    return found
  }
  const send = async <T>(command: Command, args: Record<string, unknown>): Promise<T> => {
    const ready = api()
    try {
      const answer = await ready.appCommand<T>(COMMANDS[command], args)
      return isAboutAccounts(command) ? (accountsIn(answer) as T) : answer
    } catch (e) {
      throw isAboutAccounts(command) ? accountRefusalOf(e) : isAboutSkins(command) ? skinRefusalOf(e) : refusalOf(e)
    }
  }
  const app: App = {
    win,
    store,
    consent,
    starting: new Set(),
    api,
    told,
    call: (command, args = {}) => send(command, args),
    async change<T>(command: ChangingCommand, args: Record<string, unknown>, request: Args, note = () => {}): Promise<T> {
      await passGate(app, command, args, request, isOn)
      noteFor(request, note)
      return send<T>(command, args)
    },
    alone<T>(what: string | symbol, work: () => Promise<T>): Promise<T> {
      const before = queues.get(what) ?? Promise.resolve()
      const mine = before.then(work)
      const done = mine.catch(() => {}).then(() => {
        if (queues.get(what) === done) queues.delete(what)
      })
      queues.set(what, done)
      return mine
    },
  }
  return app
}

export function looking(app: App): App {
  const seen = new Map<string, string | null>()
  const get = (key: string) => (seen.has(key) ? (seen.get(key) ?? null) : app.store.get(key))
  return { ...app, told() {}, store: { ...app.store, get, set: (key, value) => void seen.set(key, value), remove: (key) => void seen.set(key, null) } }
}

export const sleep = (win: Window, ms: number): Promise<void> => new Promise((resolve) => win.setTimeout(resolve, ms))

export function textOf(args: Args, name: string): string {
  const value = args[name]
  if (typeof value !== 'string' || !value) throw new Refusal('BAD_REQUEST', `"${name}" is missing.`)
  return value
}

export function keep(store: Store, module: string, key: string, value: unknown): boolean {
  const name = optionKey(module, key)
  if (value === null) store.remove(name)
  else store.set(name, JSON.stringify(value))
  return store.get(name) === (value === null ? null : JSON.stringify(value))
}

export const isoOf = (seconds: number): string | null => (seconds > 0 ? new Date(seconds * 1000).toISOString() : null)
