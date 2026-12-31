export type Choice = 'none' | '0' | '1' | '2' | 'other'
export type Variables = Array<[name: string, value: string]>

export interface Cards {
  strong: string
  weak: string
  way: 'windows' | 'nvidia' | 'prime'
}

export interface Answer {
  choice: Choice
  cards: Cards | null
}

interface NativeWindow extends Window {
  chrome?: { webview?: { postMessage(message: unknown): void } }
}

const ANSWER = 'modranth:graphics'
const TO_HOOK = 'modranth:graphics:to-hook'
const ANSWER_LIMIT_MS = 3000
const VARIABLES: Record<Exclude<Cards['way'], 'windows'>, Variables> = {
  nvidia: [
    ['__NV_PRIME_RENDER_OFFLOAD', '1'],
    ['__GLX_VENDOR_LIBRARY_NAME', 'nvidia'],
    ['__VK_LAYER_NV_optimus', 'NVIDIA_only'],
  ],
  prime: [['DRI_PRIME', '1']],
}

const hex = (text: string) => Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('')
const plain = (name: string) => name.replace(/\((?:R|TM|C)\)/gi, ' ').replace(/ Laptop GPU$/, '').replace(/\s+/g, ' ').trim()

export function askHook(win: NativeWindow, program: string, choice?: Choice): Promise<Answer | null> {
  const asked = hex(program)
  return new Promise((resolve) => {
    const finish = (answer: Answer | null) => {
      win.clearTimeout(timer)
      win.removeEventListener(ANSWER, heard)
      resolve(answer)
    }
    const heard = (event: Event) => {
      const answer = (event as CustomEvent<Answer & { program: string }>).detail
      if (answer.program !== asked) return
      finish({ choice: answer.choice, cards: answer.cards && { ...answer.cards, strong: plain(answer.cards.strong), weak: plain(answer.cards.weak) } })
    }
    const timer = win.setTimeout(() => finish(null), ANSWER_LIMIT_MS)
    win.addEventListener(ANSWER, heard)
    const question = [ANSWER, choice ?? 'ask', asked]
    const webview = win.chrome?.webview
    if (webview) webview.postMessage(question)
    else win.dispatchEvent(new CustomEvent(TO_HOOK, { detail: JSON.stringify(question) }))
  })
}

export function inVariables(now: Variables, way: 'nvidia' | 'prime'): 'on' | 'off' | 'own' {
  const known = new Map(now)
  const wanted = VARIABLES[way]
  if (wanted.every(([name, value]) => known.get(name) === value)) return 'on'
  return wanted.some(([name, value]) => known.has(name) && known.get(name) !== value) ? 'own' : 'off'
}

export const missingVariables = (now: Variables, way: 'nvidia' | 'prime'): Variables => VARIABLES[way].filter(([name]) => !now.some(([known]) => known === name))

export const namesFor = (way: 'nvidia' | 'prime'): string[] => VARIABLES[way].map(([name]) => name)
