type Attributes = Record<string, string | number | boolean | ((event: Event) => void)>

const SVG = 'http://www.w3.org/2000/svg'

function fill(element: Element, attributes: Attributes, children: Array<Node | string>): void {
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') element.addEventListener(name, value)
    else if (value !== false) element.setAttribute(name, value === true ? '' : String(value))
  }
  element.append(...children)
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  fill(element, attributes, children)
  return element
}

export function s<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Array<Node | string>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag)
  fill(element, attributes, children)
  return element
}

const icons = {
  close: 'M18 6 6 18M6 6l12 12',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  fit: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  graph: 'M16 16h6v6h-6zM2 16h6v6H2zM9 2h6v6H9zM5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8',
  open: 'M5 12h14M12 5l7 7-7 7',
  spinner: 'M21 12a9 9 0 1 1-6.219-8.56',
}

export const icon = (name: keyof typeof icons, classes = '') =>
  s('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: classes }, s('path', { d: icons[name] }))

const BUTTON =
  'relative inline-flex min-w-0 shrink-0 items-center justify-center whitespace-nowrap border-0 cursor-pointer select-none [&:not(:disabled):not([aria-disabled=true]):hover]:brightness-[--hover-brightness] focus-visible:outline-none [&:not(:disabled):not([aria-disabled=true]):focus-visible]:ring-4 [&:not(:disabled):not([aria-disabled=true]):focus-visible]:ring-brand-shadow disabled:cursor-not-allowed disabled:opacity-50 bg-surface-4 text-contrast [&>svg]:text-primary [&>svg]:shrink-0'
const SMALL = 'h-8 gap-1 rounded-[10px] px-1.5 text-sm font-semibold leading-5 [&>svg]:size-4'
const ICON_ONLY = 'h-9 w-9 !px-0 rounded-xl text-base font-semibold leading-5 [&>svg]:size-5'

export const button = (label: string, run: () => void, lead?: Node) =>
  h('button', { type: 'button', class: `modranth-dependencies-button custom-focus-indicator ${BUTTON} ${SMALL}`, click: run }, ...(lead ? [lead] : []), label)

export const iconButton = (label: string, name: keyof typeof icons, run: () => void) =>
  h('button', { type: 'button', class: `modranth-dependencies-button custom-focus-indicator ${BUTTON} ${ICON_ONLY}`, 'aria-label': label, title: label, click: run }, icon(name))

export function iconUrl(url: string | null | undefined): string | null {
  try {
    const parsed = new URL(url ?? '')
    return parsed.protocol === 'https:' && parsed.host === 'cdn.modrinth.com' ? parsed.href : null
  } catch {
    return null
  }
}

export const CUBE = 'M51.7 92.5V51.7L16.4 31.3l35.3 20.4L87 31.3 51.7 11 16.4 31.3v40.8l35.3 20.4L87 72V31.3L51.7 11'

export function avatar(url: string | null | undefined, size: number): Element {
  const attributes = { class: 'modranth-dependencies-avatar shrink-0', style: `--modranth-dependencies-size:${size}px` }
  const blank = () => s('svg', { ...attributes, viewBox: '0 0 104 104', 'aria-hidden': 'true' }, s('path', { d: CUBE, fill: 'none', stroke: '#9a9a9a', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
  const source = iconUrl(url)
  if (!source) return blank()
  const image = h('img', { ...attributes, src: source, alt: '', loading: 'lazy' })
  image.addEventListener('error', () => image.replaceWith(blank()))
  return image
}
