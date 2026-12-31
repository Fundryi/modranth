import { message } from './message.ts'

export type Concerns = (path: string) => boolean

export interface DomWatch {
  onChange(fn: () => void, concerns?: Concerns): () => void
  onAppChange(fn: () => void): () => void
  onFrame(fn: () => void): () => void
  changed(): void
}

interface Listener {
  fn: () => void
  isForApp: boolean
  concerns?: Concerns | undefined
}

const OURS = '[data-modranth-island],[data-modranth-nav],[data-modranth-layer],[data-modranth],.modranth-window-root'

const isOurs = (node: Node) => 'matches' in node && (node as Element).matches(OURS)
const isInsideOurs = ({ target }: MutationRecord) => !!('closest' in target ? (target as Element) : target.parentElement)?.closest(OURS)
const placesOurs = ({ addedNodes, removedNodes }: MutationRecord) => addedNodes.length + removedNodes.length > 0 && [...addedNodes, ...removedNodes].every(isOurs)

export function installObserver(win: Window, errors: string[], path: () => string): DomWatch {
  const listeners: Listener[] = []
  const framed: Array<() => void> = []
  let frame = 0
  let isWatching = false

  const run = (fns: Array<() => void>, where: string) => {
    for (const fn of fns) {
      try {
        fn()
      } catch (e) {
        errors.push(where + ': ' + message(e))
      }
    }
  }
  const schedule = () => {
    if (frame || framed.length === 0) return
    frame = win.requestAnimationFrame(() => {
      frame = 0
      run([...framed], 'frame')
    })
  }
  const tell = (isFromApp: boolean) => {
    let at: string | undefined
    const told = listeners.filter(({ isForApp }) => isFromApp || !isForApp)
    run(told.map(({ fn, concerns }) => () => {
      if (!concerns || concerns(at ??= path())) fn()
    }), 'observer')
    schedule()
  }
  const heard = (records: MutationRecord[]) => {
    const seen = records.filter((record) => !isInsideOurs(record))
    if (seen.length) tell(!seen.every(placesOurs))
  }

  const observer = typeof MutationObserver === 'function' ? new MutationObserver(heard) : null
  if (!observer) errors.push('observer: MutationObserver missing')
  const watchWhileHeard = () => {
    const isHeard = listeners.length + framed.length > 0
    if (isHeard === isWatching) return
    isWatching = isHeard
    if (isHeard) {
      observer?.observe(win.document, { childList: true, subtree: true, characterData: true })
      win.addEventListener('resize', schedule, { passive: true })
    } else {
      observer?.disconnect()
      win.removeEventListener('resize', schedule)
    }
  }
  const add = <T>(list: T[], item: T) => {
    list.push(item)
    watchWhileHeard()
    return () => {
      const index = list.indexOf(item)
      if (index < 0) return
      list.splice(index, 1)
      watchWhileHeard()
    }
  }

  return {
    onChange: (fn, concerns) => add(listeners, { fn, isForApp: false, concerns }),
    onAppChange: (fn) => add(listeners, { fn, isForApp: true }),
    onFrame(fn) {
      const stop = add(framed, fn)
      schedule()
      return stop
    },
    changed: () => tell(true),
  }
}
