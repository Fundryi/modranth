export interface Name {
  lines: string[]
  width: number
  height: number
  size: number
  cut: boolean
}

export const LINE_HEIGHT = 1.2
const MAX_LINES = 2

export type Measure = (text: string, size: number, weight: number) => number

export function createMeasure(family: string): Measure {
  const context = document.createElement('canvas').getContext('2d')
  return (text, size, weight) => {
    if (!context) return text.length * size * 0.6
    context.font = `${weight} ${size}px ${family}`
    return context.measureText(text).width
  }
}

function breakBefore(text: string[], count: number): number {
  const last = (ends: (i: number) => boolean) => {
    for (let i = count; i > 0; i--) if (ends(i)) return i
    return 0
  }
  return last((i) => text[i] === ' ' || text[i - 1] === '-') || last((i) => /\p{Lu}/u.test(text[i]!) && /\p{Ll}/u.test(text[i - 1]!)) || count
}

function longestStart(text: string[], fits: (count: number) => boolean): number {
  if (fits(text.length)) return text.length
  let low = 1
  let high = text.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(middle)) low = middle
    else high = middle - 1
  }
  return low
}

export function wrapName(text: string, size: number, weight: number, room: number, measure: Measure): Name {
  const start = (count: number) => rest.slice(0, count).join('').trimEnd()
  const fits = (part: string) => measure(part, size, weight) <= room
  const lines: string[] = []
  let rest = Array.from(text.trim())
  while (rest.length > 0 && lines.length < MAX_LINES) {
    let count = longestStart(rest, (n) => fits(start(n)))
    if (count < rest.length) {
      if (lines.length === MAX_LINES - 1) {
        while (count > 1 && !fits(`${start(count)}…`)) count--
        lines.push(`${start(count)}…`)
        return finish(true)
      }
      count = breakBefore(rest, count)
    }
    lines.push(rest.slice(0, count).join('').trim())
    rest = Array.from(rest.slice(count).join('').trimStart())
  }
  return finish(false)

  function finish(cut: boolean): Name {
    return { lines, cut, size, width: Math.max(0, ...lines.map((line) => measure(line, size, weight))), height: lines.length * size * LINE_HEIGHT }
  }
}
