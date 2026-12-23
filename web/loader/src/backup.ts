import { savedLayout } from '../../modules/sidebar-layout/layout.ts'
import type { ModuleOption, SavedSetting } from './api.ts'
import { openStore, optionKey, type OptionValue, type Store } from './settings.ts'
import type { Mode, PanelActions, PanelModel } from './ui/panel.ts'

const FORMAT = 1
const MAX_LENGTH = 64 * 1024
const SAVED: SavedSetting[] = [savedLayout]

export type BackupSource = Pick<PanelModel, 'mode' | 'readable'> & {
  modules: Pick<PanelModel['modules'][number], 'id' | 'on' | 'options'>[]
}

export type BackupTarget = Pick<PanelActions, 'setModule' | 'setOption' | 'setMode'>

export type Change =
  | { kind: 'mode'; mode: Mode }
  | { kind: 'module'; module: string; on: boolean }
  | { kind: 'option'; module: string; option: string; value: OptionValue }

export type ImportError = 'empty' | 'too long' | 'invalid' | 'newer' | 'storage'

export type ImportResult = { changes: Change[]; ignored: number } | { error: ImportError }

const ERROR_TEXT: Record<ImportError, string> = {
  empty: 'Paste your exported settings into the field first.',
  'too long': 'This text is too long to be modranth settings. Nothing was changed.',
  invalid: 'This is not a complete modranth settings text. Nothing was changed.',
  newer: 'These settings come from a newer version of modranth. Update modranth first. Nothing was changed.',
  storage: 'The app does not let modranth save settings right now. Nothing was changed.',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function fits(spec: ModuleOption, value: unknown): value is OptionValue {
  if (spec.kind === 'choice') return spec.choices.some((c) => c.value === value)
  if (spec.kind === 'colour') return typeof value === 'string' && /^(#[0-9a-f]{6})?$/i.test(value)
  return typeof value === 'boolean'
}

function savedValue(setting: SavedSetting, store: Pick<Store, 'get'>): unknown {
  try {
    return setting.read(JSON.parse(store.get(optionKey(setting.module, setting.key)) ?? 'null'))?.value ?? setting.default
  } catch {
    return setting.default
  }
}

export function exportSettings(source: BackupSource, store: Pick<Store, 'get'> = openStore(window)): string {
  const modules = Object.fromEntries(source.modules.map((m) => {
    const saved = SAVED.filter((s) => s.module === m.id)
    return [m.id, {
      on: m.on,
      options: Object.fromEntries(m.options.map((o) => [o.spec.id, o.value])),
      ...(saved.length ? { saved: Object.fromEntries(saved.map((s) => [s.key, savedValue(s, store)])) } : {}),
    }]
  }))
  return JSON.stringify({ modranth: FORMAT, mode: source.mode, modules }, null, 2)
}

export function readImport(text: string, source: BackupSource, store: Pick<Store, 'get'> = openStore(window)): ImportResult {
  if (!source.readable) return { error: 'storage' }
  if (text.length > MAX_LENGTH) return { error: 'too long' }
  const trimmed = text.trim()
  if (trimmed === '') return { error: 'empty' }
  let file: unknown
  try {
    file = JSON.parse(trimmed)
  } catch {
    return { error: 'invalid' }
  }
  if (!isRecord(file) || typeof file.modranth !== 'number' || !Number.isInteger(file.modranth) || file.modranth < 1) return { error: 'invalid' }
  if (file.modranth > FORMAT) return { error: 'newer' }
  if (!isRecord(file.modules)) return { error: 'invalid' }

  const changes: Change[] = []
  let ignored = 0
  for (const [key, value] of Object.entries(file)) {
    if (key === 'modranth' || key === 'modules') continue
    if (key !== 'mode' || (value !== 'auto' && value !== 'ask')) ignored++
    else if (value !== source.mode) changes.push({ kind: 'mode', mode: value })
  }
  for (const [id, entry] of Object.entries(file.modules)) {
    const module = source.modules.find((m) => m.id === id)
    if (!module || !isRecord(entry)) {
      ignored++
      continue
    }
    for (const [key, value] of Object.entries(entry)) {
      if (key === 'on' && typeof value === 'boolean') {
        if (value !== module.on) changes.push({ kind: 'module', module: module.id, on: value })
      } else if (key === 'options' && isRecord(value)) {
        for (const [optionId, optionValue] of Object.entries(value)) {
          const option = module.options.find((o) => o.spec.id === optionId)
          if (!option || !fits(option.spec, optionValue)) ignored++
          else if (optionValue !== option.value) changes.push({ kind: 'option', module: module.id, option: option.spec.id, value: optionValue })
        }
      } else if (key === 'saved' && isRecord(value)) {
        for (const [savedKey, savedEntry] of Object.entries(value)) {
          const setting = SAVED.find((s) => s.module === module.id && s.key === savedKey)
          const read = setting?.read(savedEntry)
          ignored += read ? read.ignored : 1
          if (!setting || !read) continue
          const next = JSON.stringify(read.value)
          if (next !== JSON.stringify(savedValue(setting, store))) changes.push({ kind: 'option', module: module.id, option: setting.key, value: next })
        }
      } else ignored++
    }
  }
  return { changes, ignored }
}

export function applyImport(changes: Change[], target: BackupTarget): void {
  for (const change of changes) {
    if (change.kind === 'mode') target.setMode(change.mode)
    else if (change.kind === 'module') target.setModule(change.module, change.on)
    else target.setOption(change.module, change.option, change.value)
  }
}

export async function copyText(win: Window, text: string): Promise<boolean> {
  try {
    await win.navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function exportMessage(copied: boolean): string {
  return copied
    ? 'Settings copied. Paste them into a text file to keep them.'
    : 'The clipboard is not available. Select the text below and copy it yourself.'
}

export function importMessage(result: ImportResult): string {
  if ('error' in result) return ERROR_TEXT[result.error]
  const { length } = result.changes
  const changed = length === 0 ? 'Nothing to change.' : `${length} ${length === 1 ? 'setting' : 'settings'} changed.`
  if (result.ignored === 0) return changed
  return `${changed} ${result.ignored} ${result.ignored === 1 ? 'entry was' : 'entries were'} skipped because this version does not know ${result.ignored === 1 ? 'it' : 'them'} or the value is not valid.`
}
