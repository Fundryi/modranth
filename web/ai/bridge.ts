import { message } from '../loader/src/message.ts'
import { isRecord } from '../loader/src/settings.ts'
import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

export interface Bridge {
  readonly on: boolean
  readonly problem: string
  readonly program: string
  isWorking(): boolean
  open(): void
  turn(on: boolean): Promise<boolean>
}

const FROM_HOOK = 'modranth:ai'
const TO_HOOK = 'modranth:ai:to-hook'
const TURN_LIMIT_MS = 3000

function changedSinceStart(win: Window): string | null {
  try {
    return win.sessionStorage.getItem(FROM_HOOK)
  } catch {
    return null
  }
}

const factsOf = (facts: unknown) => (facts && typeof facts === 'object' ? facts : {}) as Record<string, unknown>

export const isSwitchedOn = (win: Window, facts: unknown): boolean => (changedSinceStart(win) ?? factsOf(facts).ai) === 'on'

const switchedOff = () => new Refusal('SWITCHED_OFF', 'The MCP server is switched off.')

interface Question {
  do?: unknown
  with?: Args
  modranth?: unknown
  who?: unknown
}

function readQuestion(text: string): Question {
  try {
    const question: unknown = JSON.parse(text)
    if (isRecord(question) && (question.with === undefined || question.with === null || isRecord(question.with))) return question as Question
  } catch {}
  throw new Refusal('BAD_REQUEST', 'A question is a JSON object like {"do":"hello","with":{}}.')
}

function tell(win: NativeWindow, ...parts: unknown[]) {
  const text = [FROM_HOOK, ...parts]
  const webview = win.chrome?.webview
  if (webview) webview.postMessage(text)
  else win.dispatchEvent(new CustomEvent(TO_HOOK, { detail: JSON.stringify(text) }))
}

export function openBridge(win: Window, facts: unknown, version: string, hands: Record<string, Hand>, hear: (who: unknown, isLeaving: boolean) => void, changed = () => {}): Bridge | null {
  const { ai, program } = factsOf(facts)
  if ((ai !== 'on' && ai !== 'off') || typeof program !== 'string') return null
  let on = isSwitchedOn(win, facts)
  let problem = ''
  let turned = () => {}
  const open = new Map<number, AbortController>()
  let lastTurn: Promise<unknown> = Promise.resolve()

  const answer = async (question: string, signal: AbortSignal): Promise<unknown> => {
    try {
      if (!on) throw switchedOff()
      const { do: name, with: args, modranth, who } = readQuestion(question)
      if (modranth !== version) throw new Refusal('OTHER_VERSION', `Modranth ${version} runs in the Modrinth App, but this MCP server is still another version, so nothing was done. Ask the user to close the AI program completely and start it again.`)
      hear(who, name === 'left')
      const hand = typeof name === 'string' && Object.hasOwn(hands, name) ? hands[name] : undefined
      if (!hand) throw new Refusal('BAD_REQUEST', `Unknown request ${String(name)}.`)
      return { ok: (await hand({ ...args, signal })) ?? null }
    } catch (e) {
      const text = message(e)
      return { error: { code: e instanceof Refusal ? e.code : 'APP_ERROR', message: e instanceof Refusal ? text : redact(text, text) } }
    }
  }

  win.addEventListener(FROM_HOOK, (event) => {
    const detail = (event as CustomEvent<{ on?: boolean; why?: string; holds?: boolean; gone?: number; ticket?: number; question?: string }>).detail
    if (typeof detail?.on === 'boolean') {
      on = detail.on
      problem = detail.why ?? ''
      try {
        if (!problem) win.sessionStorage.setItem(FROM_HOOK, on ? 'on' : 'off')
      } catch {}
      if (!on) for (const request of open.values()) request.abort(switchedOff())
      turned()
      changed()
    } else if (detail?.holds) {
      tell(win, 'holds', [...open.keys()])
    } else if (typeof detail?.gone === 'number') {
      open.get(detail.gone)?.abort(new Refusal('LOST', 'Nobody waits for this any more, so it was not done.'))
    } else if (typeof detail?.ticket === 'number' && typeof detail.question === 'string') {
      const { ticket, question } = detail
      const request = new AbortController()
      open.set(ticket, request)
      void answer(question, request.signal).then((result) => {
        open.delete(ticket)
        tell(win, ticket, result)
      })
    }
  })

  return {
    get on() {
      return on
    },
    get problem() {
      return problem
    },
    program,
    isWorking: () => open.size > 0,
    open() {
      if (on) tell(win, 'open')
    },
    turn(wanted) {
      const turn = lastTurn.then(() => new Promise<boolean>((resolve) => {
        const timer = win.setTimeout(() => turned(), TURN_LIMIT_MS)
        turned = () => {
          win.clearTimeout(timer)
          turned = () => {}
          resolve(on)
        }
        tell(win, wanted ? 'on' : 'off')
      }))
      lastTurn = turn
      return turn
    },
  }
}
