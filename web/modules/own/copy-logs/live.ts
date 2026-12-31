import type { Line, Shown } from '../../shared/terminal.ts'

const ENTRY = /^(\[[^\]]*\]) \[(.*?)\] \[(?:[^\]]*\/)?([A-Z]*)\]: /
const NAMED = /[/[](FATAL|ERROR|WARN|INFO|DEBUG|TRACE)\]/
const FAILED = ['Exception:', ':?]', 'Error', '[thread', '\tat']

function levelOf(text: string): string | null {
  const named = NAMED.exec(text)?.[1]?.toLowerCase()
  if (named) return named === 'fatal' ? 'error' : named
  return FAILED.some((sign) => text.includes(sign)) ? 'error' : null
}

export function shownOfBuffer(buffer: string, page: readonly Line[], shown: Shown | null): string {
  const levels = new Map(page.map(({ text, level }) => [text, level]))
  let entry: string | null = null
  const lines = buffer.split(/[\r\n]+/).flatMap((long): Line[] => {
    if (!long) return []
    const text = levels.has(long) ? long : long.replace(ENTRY, '$1 [$2/$3]: ')
    const level = levels.get(text) ?? levelOf(text) ?? entry
    if (/^\[[\d?]{2}:/.test(text)) entry = level
    return [{ text, level }]
  })
  return (shown ? lines.filter(shown) : lines).map((line) => line.text).join('\n')
}
