import type { ModuleManifest, ModuleOption, Preset } from './api.ts'

export const KEY = {
  mode: 'modranth:mode',
  approvedAppVersion: 'modranth:approvedAppVersion',
  safeMode: 'modranth:safeMode',
  turnedOff: 'modranth:turnedOff',
  runStockOnce: 'modranth:runStockOnce',
  anchors: 'modranth:anchors',
  noticeDismissed: 'modranth:noticeDismissed',
  language: 'modranth:language',
} as const

export function startsOn(preset: Preset, manifest: ModuleManifest): boolean {
  if (preset === 'nothing' || (preset === 'keep-ads' && manifest.id === 'ads')) return false
  return manifest.default === 'on'
}

export const moduleKey = (module: string) => `modranth:module:${module}`
export const optionKey = (module: string, option: string) => `modranth:module:${module}:${option}`

export type OptionValue = boolean | string

export interface StrategyResult {
  pass: boolean
  failed?: string
}

export interface AnchorCache {
  appVersion: string
  bundleVersion: string
  text: Record<string, boolean>
  modules: Record<string, Record<string, StrategyResult>>
}

export interface Settings {
  mode: 'auto' | 'ask'
  approvedAppVersion: string | null
  safeMode: boolean
  turnedOff: string[]
  runStockOnce: boolean
  anchors: AnchorCache | null
  modules: Record<string, boolean>
  options: Record<string, OptionValue>
}

export interface Store {
  readable: boolean
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
  clearForReload(): void
}

export function openStore(win: Window): Store {
  let storage: Storage | null = null
  try {
    storage = win.localStorage
  } catch {
    storage = null
  }
  let closed = false
  const own = (key: string) => key.startsWith('modranth:')
  const written = (key: string) => /^modranth:module:[\w-]+:kept\./.test(key)
  return {
    readable: storage !== null,
    get(key) {
      if (!storage || !own(key)) return null
      try {
        return storage.getItem(key)
      } catch {
        return null
      }
    },
    set(key, value) {
      if (closed || !storage || !own(key)) return
      try {
        storage.setItem(key, value)
      } catch {
        return
      }
    },
    remove(key) {
      if (!storage || !own(key)) return
      try {
        storage.removeItem(key)
      } catch {
        return
      }
    },
    clearForReload() {
      closed = true
      if (!storage) return
      for (const key of Object.keys(storage).filter((key) => own(key) && !written(key))) this.remove(key)
    },
  }
}

function onOff(value: string | null, fallback: boolean): boolean {
  if (value === 'on') return true
  if (value === 'off') return false
  return fallback
}

export function readOption(store: Store, module: string, option: ModuleOption): OptionValue {
  const raw = store.get(optionKey(module, option.id))
  if (option.kind === 'choice') return raw !== null && option.choices.some((c) => c.value === raw) ? raw : option.default
  if (option.kind === 'colour') return raw !== null && /^(#[0-9a-f]{6})?$/i.test(raw) ? raw : option.default
  return onOff(raw, option.default)
}

export function readStored<T>(store: Store, module: string, key: string): T | null {
  try {
    return JSON.parse(store.get(optionKey(module, key)) ?? 'null') as T | null
  } catch {
    return null
  }
}

export function optionText(value: OptionValue): string {
  return typeof value === 'string' ? value : value ? 'on' : 'off'
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function parseAnchorCache(raw: string | null): AnchorCache | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value)) return null
    if (typeof value.appVersion !== 'string' || typeof value.bundleVersion !== 'string') return null
    if (!isRecord(value.text) || !isRecord(value.modules)) return null
    const text: Record<string, boolean> = {}
    for (const [k, v] of Object.entries(value.text)) if (typeof v === 'boolean') text[k] = v
    const modules: Record<string, Record<string, StrategyResult>> = {}
    for (const [id, strategies] of Object.entries(value.modules)) {
      if (!isRecord(strategies)) continue
      const out: Record<string, StrategyResult> = {}
      for (const [sid, result] of Object.entries(strategies)) {
        if (!isRecord(result) || typeof result.pass !== 'boolean') continue
        out[sid] = typeof result.failed === 'string' ? { pass: result.pass, failed: result.failed } : { pass: result.pass }
      }
      modules[id] = out
    }
    return { appVersion: value.appVersion, bundleVersion: value.bundleVersion, text, modules }
  } catch {
    return null
  }
}

export function turnOffExperimental(store: Store, settings: Settings, manifests: ModuleManifest[]): void {
  const ids = manifests.filter((m) => m.experimental && settings.modules[m.id]).map((m) => m.id)
  if (ids.length === 0) return
  for (const id of ids) {
    settings.modules[id] = false
    store.set(moduleKey(id), 'off')
  }
  settings.turnedOff.push(...ids)
  store.set(KEY.turnedOff, settings.turnedOff.join(' '))
}

export function readSettings(store: Store, manifests: ModuleManifest[], preset: Preset): Settings {
  const mode = store.get(KEY.mode)
  const approved = store.get(KEY.approvedAppVersion)
  const modules: Record<string, boolean> = {}
  const options: Record<string, OptionValue> = {}
  for (const manifest of manifests) {
    modules[manifest.id] = onOff(store.get(moduleKey(manifest.id)), startsOn(preset, manifest))
    for (const option of manifest.options ?? []) {
      options[`${manifest.id}:${option.id}`] = readOption(store, manifest.id, option)
    }
  }
  return {
    mode: mode === 'ask' ? 'ask' : 'auto',
    approvedAppVersion: approved && approved.length > 0 ? approved : null,
    safeMode: store.get(KEY.safeMode) === '1',
    turnedOff: (store.get(KEY.turnedOff) ?? '').split(' ').filter((id) => modules[id] === false),
    runStockOnce: store.get(KEY.runStockOnce) === '1',
    anchors: parseAnchorCache(store.get(KEY.anchors)),
    modules,
    options,
  }
}
