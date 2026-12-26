import { isComputed, readers, renew, sources, withReaders, type Computed } from '../../shared/computed.ts'
import type { Item } from '../../shared/content.ts'

export interface SizedItem extends Item {
  size?: number
}

interface Mode {
  field: string
  direction: 'asc' | 'desc'
  bySize?: boolean
}

export interface SizeSort {
  shown(): SizedItem[] | null
  relabel(): void
  stop(): void
}

const FIELDS = ['name', 'author', 'updated', 'added']

const nameOf = (item: Item) => (item.project?.title ?? item.file_name).toLowerCase()

export function bySize(items: SizedItem[], direction: Mode['direction']): SizedItem[] {
  const sign = direction === 'asc' ? 1 : -1
  return [...items].sort((a, b) => (a.size && b.size ? sign * (a.size - b.size) : Number(!a.size) - Number(!b.size)) || nameOf(a).localeCompare(nameOf(b)))
}

const isMode = (value: unknown): value is Mode => typeof (value as Mode | null)?.field === 'string' && typeof (value as Mode).direction === 'string'
const isFields = (value: unknown) => Array.isArray(value) && value[0] === 'name' && value.every((field) => FIELDS.includes(field))

export function addSizeSort(items: unknown, label: () => string): SizeSort | null {
  if (!isComputed(items)) return null
  const all = withReaders(items)
  const sorted = all.find((entry) => sources(entry).some((source) => isMode(source._value))) as Computed<SizedItem[]> | undefined
  const mode = sorted && (sources(sorted).find((source) => isMode(source._value)) as Computed<Mode> | undefined)
  const unsorted = sorted && (sources(sorted).find((source) => Array.isArray(source._value)) as Computed<SizedItem[]> | undefined)
  const fields = all.find((entry) => isFields(entry._value)) as Computed<string[]> | undefined
  if (!sorted || !mode?.setter || !unsorted || !fields) return null

  const app = { mode: mode.fn, choose: mode.setter, sorted: sorted.fn, fields: fields.fn }
  const again = () => renew(mode, sorted, fields)
  mode.fn = () => {
    const chosen = app.mode()
    return chosen.bySize ? { field: 'size', direction: chosen.direction } : chosen
  }
  mode.setter = (chosen) => app.choose(chosen.field === 'size' ? { field: 'name', direction: chosen.direction, bySize: true } : chosen)
  sorted.fn = () => {
    const { field, direction } = mode.value
    return field === 'size' ? bySize(unsorted.value, direction) : app.sorted()
  }
  fields.fn = () => {
    const known = [...app.fields()]
    if (!unsorted.value.some((item) => item.size)) return known
    const map = (each: (field: string, index: number, all: string[]) => unknown) => [...Array.prototype.map.call(known, each as never), { value: 'size', label: label(), kind: 'numeric' }]
    return Object.assign(known, { map })
  }
  again()

  let visible: Computed | undefined
  return {
    shown() {
      visible ??= readers(sorted as Computed).filter(isComputed).find((entry) => Array.isArray(entry._value))
      return visible ? (visible.value as SizedItem[]) : null
    },
    relabel: () => renew(fields),
    stop() {
      mode.fn = app.mode
      mode.setter = app.choose
      sorted.fn = app.sorted
      fields.fn = app.fields
      again()
    },
  }
}
