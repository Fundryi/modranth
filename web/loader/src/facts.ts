import type { Facts, Preset } from './api.ts'

const PRESETS: readonly unknown[] = ['no-ads', 'keep-ads', 'nothing'] satisfies Preset[]

const APP_ORIGINS = ['http://tauri.localhost', 'tauri://localhost']

export function isAppDocument(win: Window): boolean {
  try {
    return win === win.top && APP_ORIGINS.includes(win.location.origin)
  } catch {
    return false
  }
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback
}

export function readFacts(raw: unknown, win: Window): Facts {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const os = input.os === 'windows' || input.os === 'macos' || input.os === 'linux'
    ? input.os
    : win.location.origin.startsWith('http:') ? 'windows' : 'linux'
  return {
    hookVersion: text(input.hookVersion, 'unknown'),
    appVersion: text(input.appVersion, 'unknown'),
    os,
    preset: PRESETS.includes(input.preset) ? (input.preset as Preset) : 'no-ads',
    badStarts: typeof input.badStarts === 'number' ? input.badStarts : 0,
  }
}

export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.split(/[.+-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : NaN))
  const pa = parts(a)
  const pb = parts(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (Number.isNaN(x) || Number.isNaN(y)) return 0
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}
