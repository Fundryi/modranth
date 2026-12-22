import type { Island, IslandSpec } from './api.ts'
import type { DomWatch } from './observer.ts'

export const MISSING_AFTER_MS = 10000

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function createIsland(win: Window, watch: DomWatch, path: () => string, report: (message: string) => void, spec: IslandSpec): Island {
  let element: HTMLElement | null = null
  let key = ''
  let failedKey: string | null = null
  let removed = false
  let cleanups: Array<() => void> = []
  let missing: { text: string; path: string; timer: number } | null = null
  const reported = new Set<string>()

  const reportOnce = (text: string) => {
    if (reported.has(text)) return
    reported.add(text)
    report(text)
  }
  const watchMissing = (text: string | null) => {
    const at = path()
    if (missing && missing.text === text && missing.path === at) return
    if (missing) win.clearTimeout(missing.timer)
    if (text === null) {
      missing = null
      return
    }
    const entry = { text, path: at, timer: win.setTimeout(() => {
      update(false)
      if (missing === entry) reportOnce(text)
    }, MISSING_AFTER_MS) }
    missing = entry
  }
  const unmount = () => {
    for (const fn of cleanups.splice(0).reverse()) {
      try {
        fn()
      } catch (e) {
        reportOnce(`island ${spec.id} cleanup failed (${message(e)})`)
      }
    }
    element?.remove()
    element = null
  }
  const mount = (nextKey: string) => {
    unmount()
    key = nextKey
    const node = win.document.createElement(spec.tag ?? 'div')
    node.setAttribute('data-modranth-island', spec.id)
    element = node
    cleanups = []
    try {
      spec.render(node, (fn) => cleanups.push(fn))
      failedKey = null
    } catch (e) {
      failedKey = nextKey
      unmount()
      reportOnce(`island ${spec.id} not drawn (${message(e)})`)
    }
  }
  const place = (force: boolean) => {
    const found = spec.place()
    watchMissing(found && 'missing' in found ? found.missing : null)
    if (!found || 'missing' in found) {
      if (element) unmount()
      failedKey = null
      return
    }
    const nextKey = spec.key?.() ?? ''
    if (failedKey === nextKey && !force) return
    if (!element || force || nextKey !== key) mount(nextKey)
    if (!element) return
    const before = found.before ?? null
    const inPlace = element.parentNode === found.parent && (!before || before === element || (element.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
    if (!inPlace) found.parent.insertBefore(element, before)
  }
  const update = (force: boolean) => {
    if (removed) return
    try {
      place(force)
    } catch (e) {
      unmount()
      reportOnce(`island ${spec.id} not placed (${message(e)})`)
    }
  }
  const stop = watch.onChange(() => update(false))
  update(false)
  return {
    refresh: () => update(true),
    remove() {
      removed = true
      stop()
      watchMissing(null)
      unmount()
    },
  }
}
