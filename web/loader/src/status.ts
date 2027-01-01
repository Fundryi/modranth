import type { Os } from './api.ts'
import { defineTexts } from './texts.ts'

const strings = defineTexts('status', {
  withoutModranth: 'The app runs without Modranth this time',
  withoutModranthMore: 'Your features come back with the next start.',
  didNotStart: 'All features are off, because the app did not finish starting twice in a row',
  didNotStartMore: 'If it happens again, turn off the feature you turned on last.',
  appUpdated: 'The Modrinth App was updated',
  appUpdatedMore: 'Your features stay off until you agree.',
  offAfterReload: 'Off after a reload',
  off: 'Off',
  startsAfterReload: 'Starts after a reload',
  starting: 'Starting',
  paused: 'On, but paused',
  unavailable: 'On, but cannot work right now',
  notNeeded: 'Not needed on this computer',
  onlyOn: 'Only for {system}',
  needsSignIn: 'On, needs you to sign in to Modrinth',
  notRunning: 'On, but not running',
  problem: 'On, with a problem',
  working: 'On and working',
  checking: 'Checking the app',
  someNotRunning: '{count, plural, one {# feature is} other {# features are}} not running.',
  someProblems: '{count, plural, one {# feature} other {# features}} reported a problem.',
  someNotRunningSomeProblems: '{notRunning, plural, one {# feature is} other {# features are}} not running, {problems, plural, one {# feature} other {# features}} reported a problem.',
  allOff: 'All features are turned off.',
  allWork: 'Everything works. {count, plural, one {# feature} other {# features}} running.',
  runningSomeSignIn: '{running, plural, one {# feature} other {# features}} running, {signIn, plural, one {# needs} other {# need}} you to sign in.',
  runningSomeUnavailable: '{running, plural, one {# feature} other {# features}} running, {unavailable} cannot work right now.',
  runningSomeSignInSomeUnavailable: '{running, plural, one {# feature} other {# features}} running, {signIn, plural, one {# needs} other {# need}} you to sign in, {unavailable} cannot work right now.',
})

const SYSTEMS: Record<Os, string> = { windows: 'Windows', linux: 'Linux', macos: 'macOS' }

export const systems = (only: Os[]) => only.map((os) => SYSTEMS[os]).join(', ')

export type OffReason = 'app changed' | 'requests' | 'error'

export type RunState =
  | { kind: 'active'; details: string[] }
  | { kind: 'skipped'; why: OffReason; details: string[] }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'needless'; reason: string | null; only: Os[] | null }
  | { kind: 'signedOut' }
  | { kind: 'off' }
  | { kind: 'checking' }
  | { kind: 'stopped'; reason: StopReason }

export type StopReason = 'run stock once' | 'crash-loop guard' | 'ask mode'

export interface StatusLine {
  text: string
  more?: string
  warn: boolean
}

interface StateLine {
  text: string
  tone: 'good' | 'quiet' | 'warn'
}

const stoppedLine: Record<StopReason, () => StatusLine> = {
  'run stock once': () => ({ text: strings.withoutModranth, more: strings.withoutModranthMore, warn: true }),
  'crash-loop guard': () => ({ text: strings.didNotStart, more: strings.didNotStartMore, warn: true }),
  'ask mode': () => ({ text: strings.appUpdated, more: strings.appUpdatedMore, warn: true }),
}

export const hasProblem = (run: RunState) => run.kind === 'active' && run.details.length > 0

export function stateLine(on: boolean, run: RunState): StateLine {
  if (run.kind === 'needless' && (on || run.only)) return { text: run.only ? strings.onlyOn({ system: systems(run.only) }) : strings.notNeeded, tone: 'quiet' }
  if (!on) return { text: run.kind === 'active' || run.kind === 'signedOut' || run.kind === 'needless' ? strings.offAfterReload : strings.off, tone: 'quiet' }
  if (run.kind === 'off') return { text: strings.startsAfterReload, tone: 'quiet' }
  if (run.kind === 'checking') return { text: strings.starting, tone: 'quiet' }
  if (run.kind === 'stopped') return { text: strings.paused, tone: 'quiet' }
  if (run.kind === 'unavailable') return { text: strings.unavailable, tone: 'quiet' }
  if (run.kind === 'signedOut') return { text: strings.needsSignIn, tone: 'quiet' }
  if (run.kind === 'skipped') return { text: strings.notRunning, tone: 'warn' }
  return hasProblem(run) ? { text: strings.problem, tone: 'warn' } : { text: strings.working, tone: 'good' }
}

export function statusLine(stopped: StopReason | null, runs: RunState[]): StatusLine {
  if (stopped) return stoppedLine[stopped]()
  if (runs.some((r) => r.kind === 'checking')) return { text: strings.checking, warn: false }
  const skipped = runs.filter((r) => r.kind === 'skipped').length
  const problems = runs.filter(hasProblem).length
  if (skipped > 0 && problems > 0) return { text: strings.someNotRunningSomeProblems({ notRunning: skipped, problems }), warn: true }
  if (skipped > 0) return { text: strings.someNotRunning({ count: skipped }), warn: true }
  if (problems > 0) return { text: strings.someProblems({ count: problems }), warn: true }
  const running = runs.filter((r) => r.kind === 'active').length
  const unavailable = runs.filter((r) => r.kind === 'unavailable').length
  const signIn = runs.filter((r) => r.kind === 'signedOut').length
  if (running + unavailable + signIn === 0) return { text: strings.allOff, warn: false }
  if (signIn > 0 && unavailable > 0) return { text: strings.runningSomeSignInSomeUnavailable({ running, signIn, unavailable }), warn: false }
  if (signIn > 0) return { text: strings.runningSomeSignIn({ running, signIn }), warn: false }
  if (unavailable > 0) return { text: strings.runningSomeUnavailable({ running, unavailable }), warn: false }
  return { text: strings.allWork({ count: running }), warn: false }
}
