interface Link {
  dep: { computed?: unknown }
  sub: unknown
  prevSub?: Link
  nextDep?: Link
}

export interface Computed<T = unknown> {
  fn(old?: T): T
  setter?(value: T): void
  flags: number
  dep: { subs?: Link; trigger(): void }
  deps?: Link
  value: T
  _value: unknown
}

const DIRTY = 16
const EVALUATED = 128

export function isComputed(found: unknown): found is Computed {
  const { fn, flags, dep } = (found ?? {}) as Partial<Computed>
  return typeof fn === 'function' && typeof flags === 'number' && typeof dep?.trigger === 'function'
}

export function readers(source: Computed): unknown[] {
  const found: unknown[] = []
  for (let link = source.dep.subs; link; link = link.prevSub) found.push(link.sub)
  return found
}

export function sources(reader: unknown): Computed[] {
  const found: Computed[] = []
  for (let link = (reader as { deps?: Link }).deps; link; link = link.nextDep) if (isComputed(link.dep.computed)) found.push(link.dep.computed)
  return found
}

export function withReaders(source: Computed): Computed[] {
  const all = new Set([source])
  for (const entry of all) for (const reader of readers(entry)) if (isComputed(reader)) all.add(reader)
  return [...all]
}

export function renew(...targets: Array<Pick<Computed, 'flags' | 'dep'>>): void {
  for (const target of targets) target.flags = (target.flags | DIRTY) & ~EVALUATED
  for (const target of targets) target.dep.trigger()
}
