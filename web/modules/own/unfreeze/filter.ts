import { isComputed, readers, renew, sources, withReaders, type Computed } from '../../shared/computed.ts'
import type { Item } from '../../shared/content.ts'
import { strings } from './strings.ts'

type Chosen = Record<string, string[]>

export interface FrozenFilter {
  chosenFor(): string | null
  choose(type: string): void
  relabel(): void
  stop(): void
}

const KEY = 'frozen'

function lists({ value }: Computed, ...fields: string[]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((entry: unknown) => typeof entry === 'object' && entry !== null && fields.every((field) => field in entry))
}

const isChosen = ({ setter, value }: Computed) => !!setter && typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(Array.isArray)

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

export function addFrozenFilter(items: unknown): FrozenFilter | null {
  if (!isComputed(items)) return null
  for (const shown of readers(items).filter(isComputed)) {
    for (const categories of readers(shown).filter(isComputed)) {
      if (!lists(categories, 'key', 'label', 'options')) continue
      const definitions = sources(categories).find((found) => lists(found, 'key', 'label', 'values'))
      const quick = readers(categories).flatMap(sources).find((found) => lists(found, 'key', 'value', 'label', 'icon'))
      if (!definitions || !quick) continue
      const chosen = withReaders(shown).flatMap(sources).find(isChosen) as Computed<Chosen> | undefined
      const typeOf = () => (shown.value as Item[])[0]?.project_type ?? null
      const undo = [
        extend(definitions, () => [{ key: KEY, label: strings.frozen, direct: true, values: (item: Item) => (item.locked ? [{ value: KEY, label: strings.frozen }] : []) }]),
        extend(quick, () => ((shown.value as Item[]).some((item) => item.locked) ? [{ key: KEY, value: KEY, label: strings.frozen, icon: 'svg' }] : [])),
      ]
      return {
        chosenFor: () => (chosen?.value[KEY]?.length ? typeOf() : null),
        choose(type) {
          if (chosen && type === typeOf()) chosen.value = { ...chosen.value, [KEY]: [KEY] }
        },
        relabel: () => renew(definitions, quick),
        stop() {
          for (const fn of undo) fn()
        },
      }
    }
  }
  return null
}
