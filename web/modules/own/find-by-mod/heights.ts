import { isComputed, readers, renew, sources, type Computed } from '../../shared/computed.ts'

const LINE_REM = 1.25

const isNumber = (found: Computed): found is Computed<number> => typeof found.value === 'number'

export function cardHeights(dragged: unknown): Computed<number>[] {
  if (typeof (dragged as Partial<Computed> | undefined)?.dep !== 'object') return []
  return readers(dragged as Computed).flatMap((shown) => {
    const read = isComputed(shown) ? sources(shown) : []
    const heights = read.filter(isNumber).filter((found) => {
      const from = sources(found)
      return from.some(({ value }) => typeof value === 'boolean') && !from.some((source) => read.includes(source))
    })
    return heights.length === 1 ? heights : []
  })
}

export function tallerCards(dragged: () => unknown): { fit(on: boolean): boolean; undo(): void } {
  const changed = new Map<Computed<number>, () => void>()
  const undo = () => {
    for (const back of changed.values()) back()
    changed.clear()
  }
  return {
    fit(on) {
      if (!on) {
        undo()
        return true
      }
      const heights = cardHeights(dragged())
      for (const [height, back] of changed) {
        if (heights.includes(height)) continue
        back()
        changed.delete(height)
      }
      for (const height of heights) {
        if (changed.has(height)) continue
        const { fn } = height
        const taller = (old?: number) => fn(old) + LINE_REM * parseFloat(getComputedStyle(document.documentElement).fontSize)
        height.fn = taller
        changed.set(height, () => {
          if (height.fn === taller) height.fn = fn
          renew(height)
        })
        renew(height)
      }
      return heights.length > 0
    },
    undo,
  }
}
