import { optionKey } from '../loader/src/settings.ts'
import { Refusal, type Change } from './api.ts'
import { keep, MODULE, readStored, type App } from './app.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'

export interface Mod {
  file: string
  name: string
  project: string | null
  version: string | null
  versionId: string | null
  enabled: boolean
}

export type Pair = [before: Mod | null, now: Mod | null]

interface Kept {
  name: string
  changed: Pair[]
  before?: Mod[]
}

const KEY = 'kept.ai.'

export const asMod = (item: Listed): Mod => ({ file: fileOf(item.file_path), name: nameOf(item), project: item.project?.id ?? null, version: versionOf(item), versionId: item.version?.id ?? null, enabled: item.enabled })

export const isSame = (a: Mod, b: Mod): boolean => a.file === b.file || (a.project !== null && a.project === b.project)

const differs = ([a, b]: Pair): boolean => (a && b ? a.enabled !== b.enabled || (a.versionId ?? a.file) !== (b.versionId ?? b.file) : a !== b)

export function compare(before: Mod[], now: Mod[]): Pair[] {
  const left = [...now]
  const take = (test: (mod: Mod) => boolean) => {
    const at = left.findIndex(test)
    return at < 0 ? null : (left.splice(at, 1)[0] ?? null)
  }
  const exact = before.map((mod) => take(({ file }) => file === mod.file))
  const pairs = before.map((mod, i): Pair => [mod, exact[i] ?? take(({ project }) => project !== null && project === mod.project)])
  return [...pairs, ...left.map((mod): Pair => [null, mod])].filter(differs)
}

const read = (app: Pick<App, 'store'>, id: string): Kept | null => {
  const kept = readStored<Kept>(app.store, MODULE, KEY + id)
  return Array.isArray(kept?.changed) ? kept : null
}

export function beforeChange(app: App, { id, name }: AppInstance, items: Listed[]): void {
  settle(app, { id, name }, items)
  if (!keep(app.store, MODULE, KEY + id, { name, changed: read(app, id)?.changed ?? [], before: items.map(asMod) })) {
    throw new Refusal('APP_ERROR', 'The list of the mods cannot be saved, so it could not be put back later. Nothing was changed.')
  }
}

export function settle(app: App, { id, name }: Pick<AppInstance, 'id' | 'name'>, items: Listed[]): Pair[] {
  const kept = read(app, id)
  if (!kept) return []
  const now = items.map(asMod)
  const changed = [...kept.changed]
  for (const [was, is] of kept.before ? compare(kept.before, now) : []) {
    const mod = was ?? is
    if (mod && !changed.some(([a, b]) => (a && isSame(a, mod)) || (b && isSame(b, mod)))) changed.push([was, is])
  }
  const left = changed.map(([was, is]): Pair => {
    const mod = is ?? was
    return [was, (mod && now.find((one) => isSame(one, mod))) ?? null]
  }).filter(differs)
  keep(app.store, MODULE, KEY + id, left.length ? { name, changed: left } : null)
  app.told()
  return left
}

export function forget(app: App, id: string): void {
  keep(app.store, MODULE, KEY + id, null)
  app.told()
}

export function listChanges(app: Pick<App, 'win' | 'store'>): Change[] {
  const start = optionKey(MODULE, KEY)
  try {
    return Object.keys(app.win.localStorage).filter((key) => key.startsWith(start)).flatMap((key) => {
      const instance = key.slice(start.length)
      const kept = read(app, instance)
      const count = kept?.changed.length || (kept?.before ? 1 : 0)
      return kept && count ? [{ instance, name: kept.name, count }] : []
    })
  } catch {
    return []
  }
}
