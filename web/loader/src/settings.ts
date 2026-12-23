import type { ModuleManifest, ModuleOption, Preset } from './api.ts'

export const KEY = {
  mode: 'modranth:mode',
  approvedAppVersion: 'modranth:approvedAppVersion',
  pendingStarts: 'modranth:pendingStarts',
  safeMode: 'modranth:safeMode',
  runStockOnce: 'modranth:runStockOnce',
  anchors: 'modranth:anchors',
  noticeDismissed: 'modranth:noticeDismissed',
} as const

export const PRESET_MODULES: Record<Preset, Record<string, boolean>> = {
  'no-ads': { ads: true, 'plus-upsell': true, 'hosting-promo': true, nags: true },
  'keep-ads': { ads: false, 'plus-upsell': true, 'hosting-promo': true, nags: true },
  nothing: { ads: false, 'plus-upsell': false, 'hosting-promo': false, nags: false },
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
  reloaded: string[]
  text: Record<string, boolean>
  modules: Record<string, Record<string, StrategyResult>>
}

export interface Settings {
  mode: 'auto' | 'ask'
  approvedAppVersion: string | null
  pendingStarts: number
  safeMode: boolean
  runStockOnce: boolean
  anchors: AnchorCache | null
  noticeDismissed: string | null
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
      for (const key of Object.keys(storage).filter(own)) this.remove(key)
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

export function optionText(value: OptionValue): string {
  return typeof value === 'string' ? value : value ? 'on' : 'off'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function parseAnchorCache(raw: string | null): AnchorCache | null {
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
    const reloaded = Array.isArray(value.reloaded) ? value.reloaded.filter((id): id is string => typeof id === 'string') : []
    return { appVersion: value.appVersion, bundleVersion: value.bundleVersion, reloaded, text, modules }
  } catch {
    return null
  }
}

export function readSettings(store: Store, manifests: ModuleManifest[], preset: Preset): Settings {
  const mode = store.get(KEY.mode)
  const pending = store.get(KEY.pendingStarts)
  const pendingNumber = pending !== null && /^\d{1,6}$/.test(pending) ? Number(pending) : 0
  const approved = store.get(KEY.approvedAppVersion)
  const modules: Record<string, boolean> = {}
  const options: Record<string, OptionValue> = {}
  for (const manifest of manifests) {
    modules[manifest.id] = onOff(store.get(moduleKey(manifest.id)), PRESET_MODULES[preset][manifest.id] ?? manifest.default === 'on')
    for (const option of manifest.options ?? []) {
      options[`${manifest.id}:${option.id}`] = readOption(store, manifest.id, option)
    }
  }
  return {
    mode: mode === 'ask' ? 'ask' : 'auto',
    approvedAppVersion: approved && approved.length > 0 ? approved : null,
    pendingStarts: pendingNumber,
    safeMode: store.get(KEY.safeMode) === '1',
    runStockOnce: store.get(KEY.runStockOnce) === '1',
    anchors: parseAnchorCache(store.get(KEY.anchors)),
    noticeDismissed: store.get(KEY.noticeDismissed),
    modules,
    options,
  }
}
