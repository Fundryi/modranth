import type { Item } from '../../shared/content.ts'
import { fileOf } from '../../shared/filters.ts'
import type { Needs } from '../../shared/needs.ts'

export interface Broken {
  item: Item
  needs: Item[]
}

export function brokenBy({ items, needs, has }: Needs, goingOff: Item[]): Broken[] {
  const chosen = new Set(goingOff.map(fileOf))
  const off = goingOff.filter((item) => item.project_type === 'mod')
  let on = items.filter((item) => item.enabled && item.project_type === 'mod' && !chosen.has(fileOf(item)))
  const broken: Broken[] = []
  for (;;) {
    const next = on.flatMap((item): Broken[] => {
      const missing = (needs.get(item.version?.id ?? '') ?? []).filter((need) => need.type === 'required' && !on.some((other) => has(other, need.project)))
      const needed = off.filter((other) => missing.some((need) => has(other, need.project)))
      return needed.length ? [{ item, needs: needed }] : []
    })
    if (!next.length) return broken
    broken.push(...next)
    const fallen = new Set(next.map(({ item }) => item))
    off.push(...fallen)
    on = on.filter((item) => !fallen.has(item))
  }
}
