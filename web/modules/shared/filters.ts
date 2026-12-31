import type { ReadyApi } from '../../loader/src/api.ts'
import { defineTexts, language } from '../../loader/src/texts.ts'
import { isComputed, readers, renew, sources, withReaders, type Computed } from './computed.ts'
import { withoutDisabled, type ContentManager, type ContentPage, type Item } from './content.ts'

type Chosen = Record<string, string[]>

interface Option {
  value: string
  label: string
}

interface Category {
  key: string
  options: Option[]
}

interface ListFilter {
  key: 'author' | 'added' | 'tag' | 'frozen'
  label(): string
  of(item: Item): string[]
  name(value: string): string
  order?: string[]
  direct?: boolean
  searchable?: boolean
  quick?: boolean
}

interface OwnFilters {
  refresh(): void
  found(): boolean
}

interface Part {
  filter: ListFilter
  seen: WeakMap<Item, string>
}

interface Parts {
  shown: Computed<Item[]>
  categories: Computed<Category[]>
  definitions: Computed<unknown[]>
  quick: Computed<Option[]>
  chosen: Computed<Chosen> | undefined
}

interface List {
  add(parts: Part[]): void
  remove(parts: Part[], gone: boolean): void
  refresh(parts: Part[]): void
  update(): void
}

const ORDER: Array<ListFilter['key']> = ['author', 'added', 'tag', 'frozen']
const RESTORE_MS = 10000

const strings = defineTexts('filters', { tag: 'Tag' })

const lists = new WeakMap<ContentManager, List | null>()
const kept = new Map<string, { type: string | null; values: Chosen }>()

export const fileOf = (item: Item): string => withoutDisabled(item.id)

function holds({ value }: Computed, ...fields: string[]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((entry: unknown) => typeof entry === 'object' && entry !== null && fields.every((field) => field in entry))
}

const isChosen = ({ setter, value }: Computed) => !!setter && typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(Array.isArray)

function findParts(items: unknown): Parts | null {
  if (!isComputed(items)) return null
  for (const shown of readers(items).filter(isComputed)) {
    for (const categories of readers(shown).filter(isComputed)) {
      if (!holds(categories, 'key', 'label', 'options')) continue
      const definitions = sources(categories).find((found) => holds(found, 'key', 'label', 'values'))
      const quick = readers(categories).flatMap(sources).find((found) => holds(found, 'key', 'value', 'label', 'icon'))
      if (!definitions || !quick) continue
      const chosen = withReaders(shown).flatMap(sources).find(isChosen)
      return { shown, categories, definitions, quick, chosen } as Parts
    }
  }
  return null
}

function extend<T>(target: Computed<T[]>, more: () => unknown[]): () => void {
  const { fn } = target
  const extended = (old?: T[]) => [...fn(old), ...(more() as T[])]
  target.fn = extended
  return () => {
    if (target.fn === extended) target.fn = fn
  }
}

function openList(manager: ContentManager): List | null {
  const found = findParts(manager.items)
  if (!found) return null
  const { shown, categories, definitions, quick, chosen } = found
  const name = manager.persistKey ?? ''
  const all = new Set<Part>()
  const until = Date.now() + RESTORE_MS
  let wanted = kept.get(name)
  let saved = false
  let isDue = false
  let spoken = language()

  const typeOf = () => shown.value[0]?.project_type ?? null
  const groups = () => ORDER.map((key) => [...all].filter(({ filter }) => filter.key === key)).filter((parts) => parts.length)

  const define = (parts: Part[]) => {
    const options = new Map<string, Option>()
    const values = (item: Item): Option[] =>
      parts.flatMap(({ filter, seen }) => {
        const own = filter.of(item)
        seen.set(item, own.join('\n'))
        return own.map((value) => {
          const option = options.get(value) ?? { value, label: filter.name(value) }
          options.set(value, option)
          return option
        })
      })
    const [{ filter }] = parts as [Part]
    const { key, order, direct, searchable } = filter
    const ordered = (wantedOrder: string[]) => {
      const counts = new Map<string, number>()
      for (const { value } of shown.value.flatMap(values)) counts.set(value, (counts.get(value) ?? 0) + 1)
      return wantedOrder.flatMap((value) => (counts.get(value) !== shown.value.length ? (options.get(value) ?? []) : []))
    }
    return {
      key,
      label: filter.label(),
      direct,
      searchable,
      values,
      get options() {
        return order && ordered(order)
      },
    }
  }
  const quickOnes = () =>
    groups()
      .flat()
      .filter(({ filter }) => filter.quick)
      .flatMap(({ filter }) => [...new Set(shown.value.flatMap(filter.of))].map((value) => ({ key: filter.key, value, label: filter.name(value), icon: 'svg' })))

  const undo = [extend(definitions, () => groups().map(define)), extend(quick as Computed<unknown[]>, quickOnes)]

  const isOffered = (key: string, value: string) => categories.value.some((category) => category.key === key && category.options.some((option) => option.value === value)) || quick.value.some((option) => (option as Option & { key: string }).key === key && option.value === value)
  const restore = () => {
    if (!wanted) return
    if (!chosen || Date.now() > until) {
      wanted = undefined
      return
    }
    if (wanted.type !== typeOf()) return
    const next = { ...chosen.value }
    const later: Chosen = {}
    let changed = false
    for (const [key, values] of Object.entries(wanted.values)) {
      const offered = values.filter((value) => isOffered(key, value))
      const missing = values.filter((value) => !offered.includes(value))
      if (missing.length) later[key] = missing
      if (!offered.length) continue
      next[key] = [...new Set([...(next[key] ?? []), ...offered])]
      changed = true
    }
    wanted = Object.keys(later).length ? { ...wanted, values: later } : undefined
    if (changed) chosen.value = next
  }
  const save = () => {
    const own = new Set<string>([...all].map(({ filter }) => filter.key))
    const values = Object.fromEntries(Object.entries(chosen?.value ?? {}).filter(([key, list]) => own.has(key) && list.length))
    if (Object.keys(values).length) kept.set(name, { type: typeOf(), values })
    else if (!wanted) kept.delete(name)
  }

  const renewSoon = () => {
    if (isDue) return
    isDue = true
    queueMicrotask(() => {
      isDue = false
      renew(definitions, quick)
      restore()
    })
  }

  return {
    add(parts) {
      for (const part of parts) all.add(part)
      renewSoon()
    },
    remove(parts, gone) {
      if (gone && !saved) {
        saved = true
        save()
      }
      for (const part of parts) all.delete(part)
      if (!all.size) {
        for (const fn of undo) fn()
        lists.delete(manager)
      }
      renewSoon()
    },
    refresh(parts) {
      if (!shown.value.some((item) => parts.some(({ filter, seen }) => seen.get(item) !== filter.of(item).join('\n')))) return
      renewSoon()
    },
    update() {
      if (spoken !== language()) {
        spoken = language()
        renewSoon()
      }
      restore()
    },
  }
}

export function listFilters(api: ReadyApi, page: ContentPage, ...filters: ListFilter[]): OwnFilters {
  const parts = filters.map((filter): Part => ({ filter, seen: new WeakMap() }))
  let manager: ContentManager | null = null
  let list: List | null = null

  const leave = (gone: boolean) => {
    list?.remove(parts, gone)
    list = manager = null
  }
  const check = () => {
    const now = page.manager()
    if (manager && manager !== now) leave(true)
    if (manager) return list?.update()
    if (!now || !page.items().length) return
    manager = now
    const known = lists.get(now)
    list = known === undefined ? openList(now) : known
    lists.set(now, list)
    if (list) list.add(parts)
    else if (known === undefined) api.report('own filters not added (the filters of the list were not found)')
  }
  check()
  api.onDomChange(check)
  api.onDispose(() => leave(false))
  return { refresh: () => list?.refresh(parts), found: () => !!list }
}

export const tagFilter = (names: Record<string, () => string>, of: (item: Item) => string[]): ListFilter => ({ key: 'tag', label: () => strings.tag, of, name: (value) => names[value]?.() ?? value })
