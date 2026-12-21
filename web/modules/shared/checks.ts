export interface Check {
  actual: unknown
  expected: unknown
  ok: boolean | null
}

export interface Checks {
  add(name: string, actual: unknown, expected: unknown, ok: boolean | null): void
  result(): { checks: Record<string, Check>; clean: boolean }
}

export function createChecks(): Checks {
  const checks: Record<string, Check> = {}
  return {
    add(name, actual, expected, ok) {
      checks[name] = { actual, expected, ok }
    },
    result: () => ({ checks, clean: Object.values(checks).every((c) => c.ok !== false) }),
  }
}

export function visibility(element: Element | null): 'absent' | 'hidden' | 'visible' {
  if (!element) return 'absent'
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden' ? 'visible' : 'hidden'
}

export function visibleCount(css: string): number {
  return Array.from(document.querySelectorAll(css)).filter((e) => visibility(e) === 'visible').length
}
