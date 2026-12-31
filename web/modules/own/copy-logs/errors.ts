import type { Line, Shown } from '../../shared/terminal.ts'

export interface Scan {
  upto: number
  row: number
  inside: boolean
  starts: Array<{ row: number; line: Line }>
}

const STAMP = /^\[\d{2}:\d{2}:\d{2}\]/
const STACK = /^(?:\[[^\]]*\][: ]*)*\s*(?:at [\w$./@<>-]+\(|\.{3} \d+ |Caused by: |Suppressed: )/
const THROWN = /^(?:[\w$]+\.)+[\w$]*Exception$/

export const newScan = (): Scan => ({ upto: 0, row: 0, inside: false, starts: [] })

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
