import { el } from '../../loader/src/ui/dom.ts'
import { strings } from './strings.ts'

interface Piece {
  node: Text | null
  text: string
  fixed: boolean
}

export type Unit = Piece[]

const INLINE = new Set('A ABBR B BDI BDO BIG CITE DEL DFN EM FONT I IMG INPUT INS LABEL MAP MARK PICTURE Q S SMALL SPAN STRIKE STRONG SUB SUP TIME TT U'.split(' '))
const FIXED = new Set('CODE KBD SAMP INLINE-COPY-CODE'.split(' '))
const SKIPPED = new Set('PRE IFRAME VIDEO AUDIO SVG SCRIPT STYLE'.split(' '))
const EMBED = 'data-modranth-translation-embed'
const URLS = /(https?:\/\/[^\s<>()]+)/
const LETTER = /\p{L}/u
const MARK = /<\s*(\d+)\s*\/?\s*>/
const UNSPACED = new Set(['zh-Hans', 'zh-Hant', 'ja', 'th', 'lo', 'km', 'my'])
const MAX_LOST_MARKS = 3

const hasLetters = (piece: Piece) => !piece.fixed && LETTER.test(piece.text)

export function collectUnits(root: Element): Unit[] {
  const units: Unit[] = []
  let unit: Unit = []
  const flush = () => {
    if (unit.some(hasLetters)) units.push(unit)
    unit = []
  }
  const walk = (parent: Element) => {
    for (const child of parent.childNodes) {
      if (child instanceof Text) {
        child.data.split(URLS).forEach((text, i) => {
          if (text) unit.push({ node: child, text, fixed: i % 2 === 1 })
        })
      } else if (child instanceof Element) {
        const tag = child.tagName.toUpperCase()
        if (FIXED.has(tag)) unit.push({ node: null, text: '', fixed: true })
        else if (INLINE.has(tag)) walk(child)
        else {
          flush()
          if (!SKIPPED.has(tag) && !child.hasAttribute(EMBED)) walk(child)
          flush()
        }
      }
    }
  }
  walk(root)
  flush()
  return units
}

export function sampleText(root: Element, length: number): string {
  const text = collectUnits(root).map((unit) => unit.map((piece) => (piece.fixed ? ' ' : piece.text)).join(''))
  return text.join(' ').replace(/\s+/g, ' ').trim().slice(0, length)
}

function splitMarked(result: string, pieces: Piece[]): string[] | null {
  const parts = result.split(MARK)
  if (parts.length !== pieces.length * 2 - 1) return null
  const texts = parts.filter((_, i) => i % 2 === 0)
  const inOrder = parts.every((part, i) => i % 2 === 0 || Number(part) === (i + 1) / 2)
  return inOrder && pieces.every((piece, i) => !hasLetters(piece) || LETTER.test(texts[i] ?? '')) ? texts : null
}

function spaced(original: string, translated: string, padStart: boolean, padEnd: boolean): string {
  const text = translated.trim()
  if (!text) return /^\s+$/.test(translated || original) ? ' ' : ''
  const start = /^\s/.test(original) || (padStart && !/^[\p{Pe}\p{Pf}.,;:!?]/u.test(text))
  const end = /\s$/.test(original) || padEnd
  return (start ? ' ' : '') + text + (end ? ' ' : '')
}

export function unitTranslator(translate: (text: string) => Promise<string>, source: string, target: string): (unit: Unit) => Promise<string[]> {
  const addSpaces = UNSPACED.has(source) && !UNSPACED.has(target)
  let lostMarks = 0
  return async (unit) => {
    const pieces = unit.filter((piece) => !piece.fixed)
    const results = new Map<Piece, string>()
    if (pieces.length > 1 && lostMarks < MAX_LOST_MARKS) {
      const marked = pieces.map((piece, i) => (i ? `<${i}>` : '') + piece.text).join('')
      const parts = splitMarked(await translate(marked.replace(/\s+/g, ' ').trim()), pieces)
      if (parts) {
        pieces.forEach((piece, i) => {
          const part = parts[i] ?? ''
          results.set(piece, spaced(piece.text, part, /^\s/.test(part), /\s$/.test(part)))
        })
        lostMarks = 0
      } else lostMarks++
    }
    if (!results.size) {
      for (const piece of pieces.filter(hasLetters)) {
        const at = unit.indexOf(piece)
        const next = unit[at + 1]
        const padStart = addSpaces && !!unit[at - 1]?.fixed
        const padEnd = addSpaces && !!next && (next.fixed || hasLetters(next))
        results.set(piece, spaced(piece.text, (await translate(piece.text.replace(/\s+/g, ' ').trim())).trim() || piece.text, padStart, padEnd))
      }
    }
    return unit.map((piece) => results.get(piece) ?? piece.text)
  }
}

export function fillUnits(units: Unit[], translations: string[][]): void {
  const values = new Map<Text, string>()
  units.forEach((unit, i) =>
    unit.forEach((piece, j) => {
      if (piece.node) values.set(piece.node, (values.get(piece.node) ?? '') + (translations[i]?.[j] ?? piece.text))
    }),
  )
  for (const [node, value] of values) node.nodeValue = value
}

function embedLink(doc: Document, embed: Element): Element | null {
  const source = embed.getAttribute('src') ?? embed.querySelector('source')?.getAttribute('src') ?? ''
  const video = /\/embed\/(?:youtube\/)?([\w-]{11})(?:[/?#]|$)/.exec(source)?.[1]
  const url = video ? `https://www.youtube.com/watch?v=${video}` : source
  if (!url.startsWith('https://')) return null
  const text = video || embed.matches('video') ? strings.openVideo : strings.openEmbed
  return el(doc, 'p', { attrs: { [EMBED]: '' } }, [el(doc, 'a', { text, attrs: { href: url, target: '_blank', rel: 'noopener nofollow ugc' } })])
}

export function copyDescription(body: Element): HTMLElement {
  const inert = document.implementation.createHTMLDocument('')
  const copy = inert.importNode(body, true) as HTMLElement
  for (const embed of copy.querySelectorAll('iframe,video,audio')) {
    const link = embedLink(inert, embed)
    if (link) embed.replaceWith(link)
    else embed.remove()
  }
  for (const element of [copy, ...copy.querySelectorAll('[id]')]) element.removeAttribute('id')
  return copy
}
