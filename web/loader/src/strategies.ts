import type { Anchor, ModuleManifest, Os } from './api.ts'
import { describeAnchor, type AnchorOutcome } from './anchors.ts'
import type { OptionValue, StrategyResult } from './settings.ts'

export interface StrategyCheck {
  id: string
  pass: boolean
  failed?: string
  transient?: boolean
}

export interface Decision {
  active: string | null
  reload: boolean
}

export function withChosenStrategies(manifest: ModuleManifest, options: Record<string, OptionValue>): ModuleManifest {
  return { ...manifest, strategies: manifest.strategies.filter(({ when }) => !when || options[`${manifest.id}:${when.option}`] === when.is) }
}

export function registrationPlan(manifest: ModuleManifest, cached: Record<string, StrategyResult> | undefined): string[] {
  const ids = manifest.strategies.map((s) => s.id)
  if (!cached) return ids
  return ids.filter((id) => cached[id]?.pass !== false).slice(0, 1)
}

export function needsAppBeforeMount(manifest: ModuleManifest, plan: string[]): boolean {
  return manifest.strategies.some((s) => s.needsAppBeforeMount === true && plan.includes(s.id))
}

export function failureText(anchor: Anchor, reason: string): string {
  return reason === 'not found' ? `anchor ${describeAnchor(anchor)} not found` : `anchor ${describeAnchor(anchor)}: ${reason}`
}

export function evaluateStrategies(
  manifest: ModuleManifest,
  cached: Record<string, StrategyResult> | undefined,
  check: (anchor: Anchor) => AnchorOutcome,
  ipcHealthy: boolean,
  broken: Map<string, string>,
  os: Os,
): StrategyCheck[] {
  return manifest.strategies.map((strategy): StrategyCheck => {
    const known = cached?.[strategy.id]
    if (known && !known.pass) return { id: strategy.id, pass: false, failed: known.failed ?? 'failed on an earlier start' }
    const why = broken.get(strategy.id)
    if (why) return { id: strategy.id, pass: false, failed: why, transient: true }
    if (strategy.usesIpc && !ipcHealthy) return { id: strategy.id, pass: false, failed: 'IPC filter inactive', transient: true }
    for (const anchor of strategy.anchors) {
      if (anchor.os && anchor.os !== os) continue
      const outcome = check(anchor)
      if (!outcome.pass) {
        return { id: strategy.id, pass: false, failed: failureText(anchor, outcome.reason), transient: outcome.reason === 'bundle text not readable' }
      }
    }
    return { id: strategy.id, pass: true }
  })
}

export function decide(checks: StrategyCheck[], registered: ReadonlySet<string>): Decision {
  const winner = checks.find((c) => c.pass)
  const active = winner && registered.has(winner.id) ? winner.id : null
  const transient = checks.some((c) => !c.pass && c.transient)
  const reload = registered.size > 0 && active === null && !transient
  return { active, reload }
}

export function cacheResults(checks: StrategyCheck[]): Record<string, StrategyResult> {
  const out: Record<string, StrategyResult> = {}
  for (const c of checks) {
    if (c.transient) continue
    out[c.id] = c.pass ? { pass: true } : { pass: false, failed: c.failed ?? 'failed' }
  }
  return out
}

export function skipLine(moduleId: string, check: StrategyCheck): string {
  return `${moduleId}: strategy ${check.id} skipped, ${check.failed ?? 'failed'}`
}
