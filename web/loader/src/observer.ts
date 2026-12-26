import { message } from './message.ts'

export interface DomWatch {
  onChange(fn: () => void): () => void
  onFrame(fn: () => void): () => void
  schedule(): void
  changed(): void
}

export function installObserver(win: Window, errors: string[]): DomWatch {
  const sync: Array<() => void> = []
  const framed: Array<() => void> = []
  let frame = 0
  let listening = false

  const run = (list: Array<() => void>, where: string) => {
    for (const fn of [...list]) {
      try {
        fn()
      } catch (e) {
        errors.push(where + ': ' + message(e))
      }
    }
  }
  const flush = () => {
    frame = 0
    run(framed, 'frame')
  }
  const schedule = () => {
    if (frame || framed.length === 0) return
    frame = win.requestAnimationFrame(flush)
  }
  const onMutations = () => {
    run(sync, 'observer')
    schedule()
  }

  if (typeof MutationObserver === 'function') {
    new MutationObserver(onMutations).observe(win.document, { childList: true, subtree: true, characterData: true })
  } else {
    errors.push('observer: MutationObserver missing')
  }

  const remove = (list: Array<() => void>, fn: () => void) => () => {
    const index = list.indexOf(fn)
    if (index >= 0) list.splice(index, 1)
  }

  return {
    onChange(fn) {
      sync.push(fn)
      return remove(sync, fn)
    },
    onFrame(fn) {
      framed.push(fn)
      if (!listening) {
        listening = true
        win.document.addEventListener('scroll', schedule, { capture: true, passive: true })
        win.addEventListener('resize', schedule, { passive: true })
      }
      schedule()
      return remove(framed, fn)
    },
    schedule,
    changed: onMutations,
  }
}
