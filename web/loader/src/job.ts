interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

export interface Job {
  do: string
  instance: string
  token: string
  [detail: string]: string
}

const JOB = 'modranth:job'
const TO_HOOK = 'modranth:ai:to-hook'

export function jobStarter(win: NativeWindow, facts: unknown): ((job: Job) => void) | null {
  if (typeof (facts as { program?: unknown } | null)?.program !== 'string') return null
  return (job) => {
    const hex = Array.from(new TextEncoder().encode(JSON.stringify(job)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const text = [JOB, hex]
    const webview = win.chrome?.webview
    if (webview) webview.postMessage(text)
    else win.dispatchEvent(new CustomEvent(TO_HOOK, { detail: JSON.stringify(text) }))
  }
}
