import { message } from '../loader/src/message.ts'
import { Refusal, type Args, type Hand } from './api.ts'

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

export interface Bridge {
  readonly on: boolean
  readonly program: string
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

function tell(win: NativeWindow, ...parts: unknown[]) {
  const text = [FROM_HOOK, ...parts]
  const webview = win.chrome?.webview
  if (webview) webview.postMessage(text)
  else win.dispatchEvent(new CustomEvent(TO_HOOK, { detail: JSON.stringify(text) }))
}

export function openBridge(win: Window, facts: unknown, hands: Record<string, Hand>): Bridge | null {
  const { ai, program } = (facts && typeof facts === 'object' ? facts : {}) as Record<string, unknown>
  if ((ai !== 'on' && ai !== 'off') || typeof program !== 'string') return null
  let on = (changedSinceStart(win) ?? ai) === 'on'
  let turned = () => {}

  const answer = async (question: string): Promise<unknown> => {
    try {
      if (!on) throw new Refusal('SWITCHED_OFF', 'The AI helper is switched off.')
      const { do: name, with: args } = JSON.parse(question) as { do?: unknown; with?: Args }
      const hand = typeof name === 'string' && Object.hasOwn(hands, name) ? hands[name] : undefined
      if (!hand) throw new Refusal('BAD_REQUEST', `Unknown request ${String(name)}.`)
      return { ok: (await hand(args ?? {})) ?? null }
    } catch (e) {
      return { error: { code: e instanceof Refusal ? e.code : 'APP_ERROR', message: message(e) } }
    }
  }

  win.addEventListener(FROM_HOOK, (event) => {
    const detail = (event as CustomEvent<{ on?: boolean; ticket?: number; question?: string }>).detail
    if (typeof detail?.on === 'boolean') {
      on = detail.on
      try {
        win.sessionStorage.setItem(FROM_HOOK, on ? 'on' : 'off')
      } catch {}
      turned()
    } else if (typeof detail?.ticket === 'number' && typeof detail.question === 'string') {
      const { ticket, question } = detail
      void answer(question).then((result) => tell(win, ticket, result))
    }
  })

  return {
    get on() {
      return on
    },
    program,
    open() {
      if (on) tell(win, 'open')
    },
    turn: (wanted) => new Promise((resolve) => {
      const timer = win.setTimeout(() => turned(), TURN_LIMIT_MS)
      turned = () => {
        win.clearTimeout(timer)
        turned = () => {}
        resolve(on)
      }
      tell(win, wanted ? 'on' : 'off')
    }),
  }
}
