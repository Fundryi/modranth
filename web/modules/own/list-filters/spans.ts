export const SPANS = ['today', 'week', 'month', 'older'] as const

export type Span = (typeof SPANS)[number]

export interface Starts {
  today: number
  week: number
  month: number
}

export function startsOf(now: Date): Starts {
  const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime()
  return { today: daysAgo(0), week: daysAgo(6), month: daysAgo(29) }
}

export function spansOf(added: number, { today, week, month }: Starts): Span[] {
  if (Number.isNaN(added)) return []
  if (added < month) return ['older']
  return [...(added >= today ? (['today'] as const) : []), ...(added >= week ? (['week'] as const) : []), 'month']
}
