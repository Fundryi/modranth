import { withoutDisabled, type Item } from '../../shared/content.ts'

export type ListedItem = Item & { embedded_metadata?: { name?: string | null } | null }

export interface Entry {
  key: string
  name: string
  type: string
  icon: string | null
  project: string | null
  version: string
  file: string
  enabled: boolean
}

export interface Pair {
  here: Entry
  there: Entry
}

export interface Comparison {
  same: number
  missing: Entry[]
  versions: Pair[]
  states: Pair[]
  only: Entry[]
}

const TYPES = ['mod', 'resourcepack', 'datapack', 'shader']
const VERSION_NUMBER = /\d\.\d/

export function toEntries(items: ListedItem[]): Map<string, Entry> {
  const entries = new Map<string, Entry>()
  for (const item of items) {
    const file = withoutDisabled(item.file_name)
    const type = item.project_type === 'shaderpack' ? 'shader' : item.project_type
    const key = item.project ? `project ${item.project.id}` : `file ${type} ${file}`
    if (entries.get(key)?.enabled) continue
    entries.set(key, {
      key,
      name: item.project?.title ?? (item.embedded_metadata?.name || file),
      type,
      icon: item.project?.icon_url ?? null,
      project: item.project?.id ?? null,
      version: item.version?.version_number ?? file,
      file,
      enabled: item.enabled,
    })
  }
  return entries
}

export function compare(here: Map<string, Entry>, there: Map<string, Entry>, language: string): Comparison {
  const names = new Intl.Collator(language, { sensitivity: 'base', numeric: true })
  const order = (a: Entry, b: Entry) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || names.compare(a.name, b.name)
  const pairs = [...here.values()]
    .flatMap((entry): Pair[] => {
      const other = there.get(entry.key)
      return other ? [{ here: entry, there: other }] : []
    })
    .sort((a, b) => order(a.here, b.here))
  const sameVersion = ({ here: a, there: b }: Pair) => a.version === b.version || a.file === b.file
  const versions = pairs.filter((pair) => !sameVersion(pair))
  const states = pairs.filter((pair) => sameVersion(pair) && pair.here.enabled !== pair.there.enabled)
  return {
    same: pairs.length - versions.length - states.length,
    missing: [...there.values()].filter(({ key }) => !here.has(key)).sort(order),
    versions,
    states,
    only: [...here.values()].filter(({ key }) => !there.has(key)).sort(order),
  }
}

export function shortVersions(here: string, there: string): [string, string] {
  const a = here.split(/(?=[-+_ ])/)
  const b = there.split(/(?=[-+_ ])/)
  const text = (parts: string[]) => parts.join('').replace(/^[-+_ ]/, '')
  const clear = (from: number, to: number) => [a, b].every((parts) => VERSION_NUMBER.test(text(parts.slice(from, to))))
  while (a.at(-1) === b.at(-1) && clear(0, -1)) {
    a.pop()
    b.pop()
  }
  while (a[0] === b[0] && clear(1, Infinity)) {
    a.shift()
    b.shift()
  }
  return [text(a), text(b)]
}
