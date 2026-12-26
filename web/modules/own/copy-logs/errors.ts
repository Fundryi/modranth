export interface Line {
  text: string
  level: string | null
}

export type Shown = (line: Line) => boolean

export interface Scan {
  upto: number
  row: number
  inside: boolean
  starts: Array<{ row: number; line: Line }>
}

const STAMP = /^\[\d{2}:\d{2}:\d{2}\]/
const STACK = /^(?:\[[^\]]*\][: ]*)*\s*(?:at [\w$./@<>-]+\(|\.{3} \d+ |Caused by: |Suppressed: )/
const THROWN = /^(?:[\w$]+\.)+[\w$]*Exception$/
const COLOURS = /\x1b\[[\d;?]*[A-Za-z]/g

export const plain = (text: string): string => text.replace(COLOURS, '')

export const newScan = (): Scan => ({ upto: 0, row: 0, inside: false, starts: [] })

export function shownBy(levels: ReadonlySet<string>, search: string): Shown | null {
  const query = search.trim().toLowerCase()
  const all = levels.has('all')
  if (all && !query) return null
  return ({ level, text }) => (all || levels.has(level ?? 'info')) && (!query || text.toLowerCase().includes(query))
}

export function scanOn(scan: Scan, lines: readonly Line[], shown: Shown | null): void {
  for (; scan.upto < lines.length; scan.upto++) {
    const line = lines[scan.upto]
    if (!line) continue
    const visible = !shown || shown(line)
    const failed = line.level === 'error' || THROWN.test(line.text)
    if (failed && visible && (STAMP.test(line.text) || !scan.inside) && !STACK.test(line.text)) scan.starts.push({ row: scan.row, line })
    scan.inside = failed
    if (visible) scan.row++
  }
}
