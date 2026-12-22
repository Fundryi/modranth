import { moduleCount } from './update.ts'

export const SKIPPED_TEXT = 'Skipped: this app version changed something this module needs.'

export type RunState =
  | { kind: 'active'; fallback: boolean; details: string[] }
  | { kind: 'skipped'; text: string; details: string[] }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'off' }
  | { kind: 'checking' }
  | { kind: 'stopped'; reason: StopReason }

export type StopReason = 'run stock once' | 'crash-loop guard' | 'ask mode' | 'loader error'

export interface StatusLine {
  text: string
  warn: boolean
}

const STOPPED_TEXT: Record<StopReason, string> = {
  'run stock once': 'running without modranth for this start',
  'crash-loop guard': 'modules are off after two starts that did not finish',
  'ask mode': 'modules are off until you re-apply them',
  'loader error': 'modules are off after an error',
}

const IDLE_TEXT: Record<StopReason, string> = {
  'run stock once': 'on, paused until the next start',
  'crash-loop guard': 'on, paused: modules are turned off',
  'ask mode': 'on, waiting for your answer',
  'loader error': 'on, not running',
}

export const hasProblem = (run: RunState) => run.kind === 'active' && run.details.length > 0

export function idleText(run: RunState): string | null {
  if (run.kind === 'stopped') return IDLE_TEXT[run.reason]
  if (run.kind !== 'skipped') return null
  return run.text === SKIPPED_TEXT ? 'on, not running on this app version' : 'on, not running'
}

export function statusLine(appVersion: string, stopped: StopReason | null, runs: RunState[]): StatusLine {
  const app = `Modrinth App ${appVersion}`
  if (stopped) return { text: `${app} · ${STOPPED_TEXT[stopped]}`, warn: true }
  if (runs.some((r) => r.kind === 'checking')) return { text: `${app} · checking modules`, warn: false }
  const skipped = runs.filter((r) => r.kind === 'skipped').length
  const problems = runs.filter(hasProblem).length
  const problemText = problems > 0 ? `, ${problems} reported a problem` : ''
  if (skipped > 0) return { text: `${app} · ${moduleCount(skipped)} skipped${problemText}`, warn: true }
  const active = runs.filter((r) => r.kind === 'active').length
  const unavailable = runs.filter((r) => r.kind === 'unavailable').length
  const unavailableText = unavailable > 0 ? `, ${unavailable} not available` : ''
  if (problems > 0 || unavailable > 0) return { text: `${app} · ${active === 0 ? 'no module' : moduleCount(active)} running${problemText}${unavailableText}`, warn: problems > 0 }
  if (active === 0) return { text: `${app} · all modules are turned off`, warn: false }
  return { text: `${app} · ${active === runs.length ? 'all modules' : moduleCount(active)} running`, warn: false }
}
