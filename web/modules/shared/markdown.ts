import type { ReadyApi } from '../../loader/src/api.ts'
import { el } from '../../loader/src/ui/dom.ts'

export type Piece = string | Part

export interface Part {
  tag: 'h5' | 'p' | 'ul' | 'ol' | 'li' | 'blockquote' | 'pre' | 'code' | 'strong' | 'em' | 'del' | 'a' | 'br' | 'hr'
  inside: Piece[]
  href?: string
}

const MOST_TEXT = 20000
const MOST_IN_ONE_PIECE = 5000
const DEEPEST = 5

const INLINE = new RegExp(
  [
    /(`{1,3})([^`]+)\1/,
    /!\[[^\]]*\]\([^)]*\)/,
    /\[([^\][]*)\]\(\s*<?([^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*)>?(?:\s+["'(][^)]*)?\)/,
    /<?(https:\/\/[^\s<>]+)>?/,
    /\*\*(?=\S)([^*]+(?:\*(?!\*)[^*]+)*)\*\*/,
    /\b__(?=\S)([^_]+)__\b/,
    /\*(?=[^\s*])([^*]+)\*/,
    /\b_(?=\S)([^_]+)_\b/,
    /~~([^~]+)~~/,
    /( {2,}\n|\\\n|<br\s*\/?>)/,
    /<\/?[a-z][^<>]*>/,
    /\\([!-/:-@[-`{-~])/,
  ]
    .map((part) => part.source)
    .join('|'),
  'gi',
)

function safeLink(address: string): string | null {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function inline(text: string, depth = 0): Piece[] {
  if (depth > DEEPEST || text.length > MOST_IN_ONE_PIECE) return [text]
  const pieces: Piece[] = []
  const add = (piece: Piece) => {
    const last = pieces.at(-1)
    if (typeof piece === 'string' && typeof last === 'string') pieces[pieces.length - 1] = last + piece
    else if (piece !== '') pieces.push(piece)
  }
  const plain = (from: number, to?: number) => add(text.slice(from, to).replace(/ *\n */g, ' '))
  const part = (tag: Part['tag'], inner: string, href?: string): Part => ({ tag, inside: inline(inner, depth + 1), ...(href && { href }) })
  let at = 0
  for (const match of text.matchAll(INLINE)) {
    const [whole, , code, label, address, bare, bold, boldToo, slanted, slantedToo, struck, newLine, escaped] = match
    const strong = bold ?? boldToo
    const em = slanted ?? slantedToo
    plain(at, match.index)
    at = match.index + whole.length
    if (code !== undefined) add({ tag: 'code', inside: [code.replace(/\n/g, ' ')] })
    else if (label !== undefined) {
      const href = safeLink(address ?? '')
      if (href && label.trim()) add(part('a', label, href))
      else for (const piece of inline(label, depth + 1)) add(piece)
    } else if (bare !== undefined) {
      const shown = /[.,;:!?'"*_)\]]/.test(bare.slice(-1)) ? bare.slice(0, -1) : bare
      const href = safeLink(shown)
      add(href ? { tag: 'a', inside: [shown], href } : shown)
      add(bare.slice(shown.length))
    } else if (strong !== undefined) add(part('strong', strong))
    else if (em !== undefined) add(part('em', em))
    else if (struck !== undefined) add(part('del', struck))
    else if (newLine !== undefined) add({ tag: 'br', inside: [] })
    else if (escaped !== undefined) add(escaped)
  }
  plain(at)
  return pieces
}

const empty = (pieces: Piece[]): boolean => pieces.every((piece) => (typeof piece === 'string' ? !piece.trim() : piece.tag === 'br' || empty(piece.inside)))

export function drawMarkdown(api: ReadyApi, source: string): Array<Node | string> {
  const draw = (piece: Piece): Node | string => {
    if (typeof piece === 'string') return piece
    const { tag, href, inside } = piece
    const node = el(document, tag, {}, inside.map(draw))
    if (href) {
      for (const [attribute, value] of Object.entries({ href, title: href, rel: 'noopener nofollow ugc' })) node.setAttribute(attribute, value)
      node.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        api.openExternal(href)
      })
    }
    return node
  }
  return markdown(source).map(draw)
}

export function markdown(source: string, depth = 0): Part[] {
  const text = source.length > MOST_TEXT ? `${source.slice(0, MOST_TEXT)}…` : source
  const lines = text.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').replace(/\t/g, '    ').split('\n')
  const root: Piece[] = []
  let lists: Array<{ indent: number; list: Part }> = []
  let open: { into: Piece[]; paragraph: boolean; lines: string[] } | null = null

  const close = () => {
    if (!open) return
    const inside = inline(open.lines.join('\n').trim())
    if (!empty(inside)) open.into.push(...(open.paragraph ? [{ tag: 'p' as const, inside }] : inside))
    open = null
  }
  const lastItem = (): Piece[] => {
    const item = lists.at(-1)?.list.inside.at(-1)
    return typeof item === 'object' ? item.inside : root
  }
  const place = (indent: number): Piece[] => {
    close()
    if (!indent) lists = []
    return lastItem()
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const content = line.trimStart()
    const indent = line.length - content.length
    const fence = /^(?:```|~~~)/.exec(content)?.[0]
    const heading = /^#{1,6} +(?=\S)/.exec(content)?.[0]
    const bullet = /^(?:[-*+]|\d{1,9}[.)]) +(?=\S)/.exec(content)?.[0]
    if (!content) close()
    else if (fence) {
      const into = place(indent)
      const code: string[] = []
      for (i++; i < lines.length && !lines[i]?.trimStart().startsWith(fence); i++) code.push(lines[i] ?? '')
      into.push({ tag: 'pre', inside: [{ tag: 'code', inside: [code.join('\n')] }] })
    } else if (heading) {
      const into = place(indent)
      const inside = inline(content.slice(heading.length).replace(/ #+ *$/, '').trim())
      if (!empty(inside)) into.push({ tag: 'h5', inside })
    } else if (/^(?:(?:- *){3,}|(?:\* *){3,}|(?:_ *){3,}|={3,} *)$/.test(content)) place(0).push({ tag: 'hr', inside: [] })
    else if (content.startsWith('>') && depth < DEEPEST) {
      const into = place(indent)
      const quoted = [content]
      while (lines[i + 1]?.trimStart().startsWith('>')) quoted.push(lines[++i]?.trimStart() ?? '')
      into.push({ tag: 'blockquote', inside: markdown(quoted.map((quote) => quote.replace(/^> ?/, '')).join('\n'), depth + 1) })
    } else if (bullet) {
      close()
      const tag = /^\d/.test(bullet) ? 'ol' : 'ul'
      while ((lists.at(-1)?.indent ?? 0) > indent) lists.pop()
      let last = lists.at(-1)
      const deeper = !!last && indent > last.indent + 1 && lists.length < DEEPEST
      if (!last || deeper || last.list.tag !== tag) {
        if (!deeper) lists.pop()
        const list: Part = { tag, inside: [] }
        lastItem().push(list)
        last = { indent, list }
        lists.push(last)
      }
      const item: Part = { tag: 'li', inside: [] }
      last.list.inside.push(item)
      open = { into: item.inside, paragraph: false, lines: [content.slice(bullet.length)] }
    } else if (open) open.lines.push(content)
    else open = { into: place(indent), paragraph: true, lines: [content] }
  }
  close()
  return root as Part[]
}
