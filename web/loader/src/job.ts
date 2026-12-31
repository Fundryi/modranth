import { isRecord } from './settings.ts'

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

export interface Job {
  do: string
  instance: string
  [detail: string]: unknown
}

export interface Jobs {
  start(token: string, job: Job): void
  look(token: string): Promise<Record<string, unknown> | null>
  end(token: string): void
}

const JOB = 'modranth:job'
const TO_HOOK = 'modranth:ai:to-hook'
const LOOK_LIMIT_MS = 500

function read(told: unknown): Record<string, unknown> | null {
  try {
    const answer: unknown = typeof told === 'string' ? JSON.parse(told) : null
    return isRecord(answer) ? answer : null
  } catch {
    return null
  }
}

export function tellHook(win: NativeWindow, text: unknown[]): void {
  const webview = win.chrome?.webview
  if (webview) webview.postMessage(text)
  else win.dispatchEvent(new CustomEvent(TO_HOOK, { detail: JSON.stringify(text) }))
}

export function openJobs(win: NativeWindow, facts: unknown): Jobs | null {
  if (typeof (facts as { program?: unknown } | null)?.program !== 'string') return null
  const tell = (token: string, step: unknown) => tellHook(win, [JOB, token, step])
  return {
    start: tell,
    look: (token) =>
      new Promise((resolve) => {
        const finish = (told: unknown) => {
          win.clearTimeout(timer)
          win.removeEventListener(JOB, heard)
          resolve(read(told))
        }
        const heard = (event: Event) => {
          const { detail } = event as CustomEvent<{ token?: unknown; told?: unknown } | null>
          if (detail?.token === token) finish(detail.told)
        }
        const timer = win.setTimeout(() => finish(null), LOOK_LIMIT_MS)
        win.addEventListener(JOB, heard)
        tell(token, 'look')
      }),
    end: (token) => tell(token, 'end'),
  }
}
