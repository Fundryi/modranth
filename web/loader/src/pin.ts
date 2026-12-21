import type { Step } from './api.ts'

const FLAG_DIRTY = 16
const FLAG_EVALUATED = 128

interface ComputedLike {
  fn: unknown
  flags: number
  dep: { trigger(): void }
}

const pinned = new WeakMap<object, () => unknown>()

export function pinComputed(target: unknown, value: unknown, record: (step: Step) => void, now: () => number): boolean {
  const missing: string[] = []
  if (!target || typeof target !== 'object') {
    missing.push('object')
  } else {
    const t = target as Partial<ComputedLike>
    if (typeof t.fn !== 'function') missing.push('fn')
    if (typeof t.flags !== 'number') missing.push('flags')
    if (!t.dep || typeof t.dep.trigger !== 'function') missing.push('dep.trigger')
  }
  if (missing.length) {
    record({ done: false, at: now(), reason: 'missing ' + missing.join(',') })
    return false
  }
  const computed = target as ComputedLike
  const existing = pinned.get(computed)
  if (existing && computed.fn === existing) return true
  const evaluated = (computed.flags & FLAG_EVALUATED) !== 0
  const fn = () => value
  pinned.set(computed, fn)
  computed.fn = fn
  if (evaluated) {
    computed.flags = (computed.flags | FLAG_DIRTY) & ~FLAG_EVALUATED
    computed.dep.trigger()
  }
  record({ done: true, at: now(), reason: evaluated ? 'pinned after first read, re-triggered' : 'pinned before first read' })
  return true
}
