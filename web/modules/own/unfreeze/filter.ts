import type { Item } from '../../shared/content.ts'
import { strings } from './strings.ts'

interface Link {
  dep: Dep
  sub: unknown
  nextDep?: Link
  prevSub?: Link
}

interface Dep {
  computed?: unknown
  subs?: Link
  trigger(): void
}

interface Computed {
  fn: (old?: unknown) => unknown
  flags: number
  dep: Dep
  value: unknown
}

const KEY = 'frozen'
const FLAG_DIRTY = 16
const FLAG_EVALUATED = 128

const isComputed = (found: unknown): found is Computed => {
  const { fn, flags, dep } = (found ?? {}) as Partial<Computed>
  return typeof fn === 'function' && typeof flags === 'number' && typeof dep?.trigger === 'function'
}

function readers(of: Computed): unknown[] {
  const found: unknown[] = []
  for (let link = of.dep.subs; link; link = link.prevSub) found.push(link.sub)
  return found
}

function sources(of: unknown): Computed[] {
  const found: Computed[] = []
  for (let link = (of as { deps?: Link }).deps; link; link = link.nextDep) if (isComputed(link.dep.computed)) found.push(link.dep.computed)
  return found
}

function lists({ value }: Computed, ...fields: string[]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((entry: unknown) => typeof entry === 'object' && entry !== null && fields.every((field) => field in entry))
}

function renew(target: Computed): void {
  target.flags = (target.flags | FLAG_DIRTY) & ~FLAG_EVALUATED
  target.dep.trigger()
}

function extend(target: Computed, more: () => unknown[]): () => void {
  const { fn } = target
  const extended = (old?: unknown) => [...(fn(old) as unknown[]), ...more()]
  target.fn = extended
  renew(target)
  return () => {
    if (target.fn !== extended) return
    target.fn = fn
    renew(target)
  }
}

export function addFrozenFilter(items: unknown, icon: unknown): (() => void) | null {
  if (!isComputed(items)) return null
  for (const shown of readers(items).filter(isComputed)) {
    for (const categories of readers(shown).filter(isComputed)) {
      if (!lists(categories, 'key', 'label', 'options')) continue
      const definitions = sources(categories).find((found) => lists(found, 'key', 'label', 'values'))
      const quick = readers(categories).flatMap(sources).find((found) => lists(found, 'key', 'value', 'label', 'icon'))
      if (!definitions || !quick) continue
      const undo = [
        extend(definitions, () => [{ key: KEY, label: strings.frozen, direct: true, values: (item: Item) => (item.locked ? [{ value: KEY, label: strings.frozen }] : []) }]),
        extend(quick, () => ((shown.value as Item[]).some((item) => item.locked) ? [{ key: KEY, value: KEY, label: strings.frozen, icon }] : [])),
      ]
      return () => {
        for (const fn of undo) fn()
      }
    }
  }
  return null
}
