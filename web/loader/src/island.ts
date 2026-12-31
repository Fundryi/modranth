import type { Island, IslandPlace, IslandSpec, IslandsSpec, KeyedPlace, Marks } from './api.ts'
import { message } from './message.ts'
import type { DomWatch } from './observer.ts'
import type { PageLoad } from './page-load.ts'
import { language } from './texts.ts'

const MISSING_AFTER_MS = 10000
const SLEPT_MS = 2000

interface Slot<A extends unknown[]> {
  fill(place: IslandPlace, key: string, force: boolean, ...args: A): void
  empty(): void
  isEmpty(): boolean
}

const NONE: Marks = {}

function oncePerText(report: (message: string) => void): (text: string) => void {
  const reported = new Set<string>()
  return (text) => {
    if (reported.has(text)) return
    reported.add(text)
    report(text)
  }
}

const holders = new WeakMap<Element, Map<string, number>>()

function hold(element: Element | undefined, name: string, by: 1 | -1): void {
  if (!element) return
  const held = holders.get(element) ?? new Map<string, number>()
  const count = (held.get(name) ?? 0) + by
  holders.set(element, held.set(name, count))
  element.toggleAttribute(name, count > 0)
}

function createSlot<A extends unknown[]>(doc: Document, id: string, tag: string, render: (element: HTMLElement, onUnmount: (fn: () => void) => void, ...args: A) => void, reportOnce: (text: string) => void): Slot<A> {
  let element: HTMLElement | null = null
  let key = ''
  let drawnIn = ''
  let isFailed = false
  let cleanups: Array<() => void> = []
  let marks = NONE

  const unmount = () => {
    for (const fn of cleanups.splice(0).reverse()) {
      try {
        fn()
      } catch (e) {
        reportOnce(`island ${id} cleanup failed (${message(e)})`)
      }
    }
    element?.remove()
    element = null
  }
  const mark = (next: Marks) => {
    if (next === marks) return
    for (const name in marks) if (next[name] !== marks[name]) hold(marks[name], name, -1)
    for (const name in next) if (marks[name] !== next[name]) hold(next[name], name, 1)
    marks = next
  }
  const mount = (nextKey: string, args: A) => {
    unmount()
    key = nextKey
    drawnIn = language()
    const node = doc.createElement(tag)
    node.setAttribute('data-modranth-island', id)
    element = node
    cleanups = []
    isFailed = false
    try {
      render(node, (fn) => cleanups.push(fn), ...args)
    } catch (e) {
      isFailed = true
      unmount()
      reportOnce(`island ${id} not drawn (${message(e)})`)
    }
  }
  return {
    fill(place, nextKey, force, ...args) {
      const isNew = force || nextKey !== key || drawnIn !== language()
      if (isFailed && !isNew) return
      const before = element && place.before === element ? element.nextSibling : (place.before ?? null)
      if (!element || isNew) mount(nextKey, args)
      if (!element) return mark(NONE)
      const inPlace = element.parentNode === place.parent && (!before || element.nextSibling === before || (element.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
      if (!inPlace) place.parent.insertBefore(element, before)
      mark(place.marks ?? NONE)
    },
    empty() {
      if (element) unmount()
      mark(NONE)
      isFailed = false
    },
    isEmpty: () => !element && !isFailed,
  }
}

export function createIsland(win: Window, watch: DomWatch, pageLoad: PageLoad, path: () => string, report: (message: string) => void, spec: IslandSpec): Island {
  let removed = false
  let missing: { text: string; path: string; timer: number } | null = null
  const { pages } = spec
  const reportOnce = oncePerText(report)
  const slot = createSlot(win.document, spec.id, spec.tag ?? 'div', spec.render.bind(spec), reportOnce)

  const watchMissing = (text: string | null) => {
    if (text === null && !missing) return
    const at = path()
    if (missing && missing.text === text && missing.path === at) return
    if (missing) win.clearTimeout(missing.timer)
    missing = text === null ? null : { text, path: at, timer: 0 }
    startTimer()
  }
  const startTimer = () => {
    const entry = missing
    if (!entry) return
    win.clearTimeout(entry.timer)
    if (!pageLoad.settled()) return
    const startedAt = Date.now()
    entry.timer = win.setTimeout(() => {
      if (Date.now() - startedAt > MISSING_AFTER_MS + SLEPT_MS) return startTimer()
      update(false)
      if (missing === entry) reportOnce(entry.text)
    }, MISSING_AFTER_MS)
  }
  const update = (force: boolean) => {
    if (removed) return
    try {
      const found = spec.place()
      watchMissing(found && 'missing' in found && (!pages || pages.test(path())) ? found.missing : null)
      if (!found || 'missing' in found) slot.empty()
      else slot.fill(found, spec.key?.() ?? '', force)
    } catch (e) {
      slot.empty()
      reportOnce(`island ${spec.id} not placed (${message(e)})`)
    }
  }
  const stop = watch.onChange(() => update(false), pages && ((at) => !slot.isEmpty() || missing !== null || pages.test(at)))
  const stopPageLoad = pageLoad.onChange(startTimer)
  update(false)
  return {
    refresh: () => update(true),
    remove() {
      removed = true
      stop()
      stopPageLoad()
      watchMissing(null)
      slot.empty()
    },
  }
}

export function createIslands<P extends KeyedPlace>(win: Window, watch: DomWatch, report: (message: string) => void, spec: IslandsSpec<P>): Island {
  const slots = new Map<Element, Slot<[P]>>()
  let removed = false
  const reportOnce = oncePerText(report)

  const keepOnly = (parents?: ReadonlyMap<Element, P>) => {
    for (const [parent, slot] of slots) {
      if (parents?.has(parent)) continue
      slot.empty()
      slots.delete(parent)
    }
  }
  const update = (force: boolean) => {
    if (removed) return
    try {
      const all = spec.places()
      if (!all.length && !slots.size) return
      const places = new Map(all.map((place) => [place.parent, place]))
      keepOnly(places)
      for (const [parent, place] of places) {
        let slot = slots.get(parent)
        if (!slot) {
          slot = createSlot<[P]>(win.document, spec.id, 'div', (element, onUnmount, at) => spec.render(element, at, onUnmount), reportOnce)
          slots.set(parent, slot)
        }
        slot.fill(place, place.key, force, place)
      }
    } catch (e) {
      keepOnly()
      reportOnce(`islands ${spec.id} not placed (${message(e)})`)
    }
  }
  const refresh = () => update(false)
  const { pages } = spec
  const stop = watch.onChange(refresh, pages && ((at) => slots.size > 0 || pages.test(at)))
  refresh()
  return {
    refresh,
    remove() {
      removed = true
      stop()
      keepOnly()
    },
  }
}
