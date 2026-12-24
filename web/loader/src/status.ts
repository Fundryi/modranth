export const SKIPPED_TEXT = 'This version of the Modrinth App changed something this feature needs, so it stays off. The app looks as Modrinth ships it here.'

export type RunState =
  | { kind: 'active'; details: string[] }
  | { kind: 'skipped'; text: string; details: string[] }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'signedOut' }
  | { kind: 'off' }
  | { kind: 'checking' }
  | { kind: 'stopped'; reason: StopReason }

export type StopReason = 'run stock once' | 'crash-loop guard' | 'ask mode'

export interface StatusLine {
  text: string
  warn: boolean
}

interface StateLine {
  text: string
  tone: 'good' | 'quiet' | 'warn'
}

const STOPPED_TEXT: Record<StopReason, string> = {
  'run stock once': 'The app runs without Modranth this time. Your features come back with the next start.',
  'crash-loop guard': 'All features are off, because the app did not finish starting twice in a row. If it happens again, turn off the feature you turned on last.',
  'ask mode': 'The Modrinth App was updated. Your features stay off until you agree.',
}

export const hasProblem = (run: RunState) => run.kind === 'active' && run.details.length > 0

const featureCount = (count: number) => (count === 1 ? '1 feature' : `${count} features`)

export function stateLine(on: boolean, run: RunState): StateLine {
  if (!on) return { text: run.kind === 'active' || run.kind === 'signedOut' ? 'Off after a reload' : 'Off', tone: 'quiet' }
  if (run.kind === 'off') return { text: 'Starts after a reload', tone: 'quiet' }
  if (run.kind === 'checking') return { text: 'Starting', tone: 'quiet' }
  if (run.kind === 'stopped') return { text: 'On, but paused', tone: 'quiet' }
  if (run.kind === 'unavailable') return { text: 'On, but not available here', tone: 'quiet' }
  if (run.kind === 'signedOut') return { text: 'On, needs you to sign in to Modrinth', tone: 'quiet' }
  if (run.kind === 'skipped') return { text: 'On, but not running', tone: 'warn' }
  return hasProblem(run) ? { text: 'On, with a problem', tone: 'warn' } : { text: 'On and working', tone: 'good' }
}

export function statusLine(stopped: StopReason | null, runs: RunState[]): StatusLine {
  if (stopped) return { text: STOPPED_TEXT[stopped], warn: true }
  if (runs.some((r) => r.kind === 'checking')) return { text: 'Checking the app', warn: false }
  const skipped = runs.filter((r) => r.kind === 'skipped').length
  const problems = runs.filter(hasProblem).length
  const parts = [
    ...(skipped > 0 ? [`${featureCount(skipped)} ${skipped === 1 ? 'is' : 'are'} not running`] : []),
    ...(problems > 0 ? [`${featureCount(problems)} reported a problem`] : []),
  ]
  if (parts.length > 0) return { text: `${parts.join(', ')}.`, warn: true }
  const active = runs.filter((r) => r.kind === 'active').length
  const unavailable = runs.filter((r) => r.kind === 'unavailable').length
  const signedOut = runs.filter((r) => r.kind === 'signedOut').length
  if (active + unavailable + signedOut === 0) return { text: 'All features are turned off.', warn: false }
  const waiting = [
    ...(signedOut > 0 ? [`${signedOut} ${signedOut === 1 ? 'needs' : 'need'} you to sign in`] : []),
    ...(unavailable > 0 ? [`${unavailable} not available on this computer`] : []),
  ]
  if (waiting.length > 0) return { text: `${featureCount(active)} running, ${waiting.join(', ')}.`, warn: false }
  return { text: `Everything works. ${featureCount(active)} running.`, warn: false }
}
