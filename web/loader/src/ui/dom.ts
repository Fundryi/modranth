const FADE_MS = 120

const THEME = `
:host{all:initial;
--m-deep:var(--surface-1,#16181c);
--m-page:var(--surface-2,var(--color-bg,#1d1f23));
--m-hover:var(--surface-3,#27292e);
--m-raised:var(--color-raised-bg,#27292e);
--m-control:var(--surface-4,#34363c);
--m-line:var(--surface-5,#42444a);
--m-strong:var(--color-contrast,#fff);
--m-text:var(--color-base,#b0bac5);
--m-quiet:var(--color-secondary,#96a2b0);
--m-brand:var(--color-brand,#1bd96a);
--m-on-brand:var(--color-accent-contrast,#000);
--m-warn:var(--color-orange,#ffa347);
--m-risk:var(--lightningcss-light,color-mix(in srgb,var(--m-warn) 70%,#000)) var(--lightningcss-dark,var(--m-warn));
--m-good:var(--lightningcss-light,color-mix(in srgb,var(--m-brand) 65%,#000)) var(--lightningcss-dark,var(--m-brand));
--m-radius-s:var(--radius-sm,.5rem);
--m-radius-l:var(--radius-lg,1rem);
--m-shadow:var(--shadow-card,rgba(0,0,0,.25) 0 2px 4px 0);
font-family:var(--font-standard,Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Oxygen,Ubuntu,Roboto,Cantarell,Fira Sans,Droid Sans,Helvetica Neue,sans-serif);
font-size:14px;line-height:1.4;color:var(--m-text)}
*{box-sizing:border-box}
[hidden]{display:none!important}
`

export const MARK: Shape = ['path', { fill: 'currentColor', stroke: 'none', d: 'M3 4H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 5a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM21 11H9.899a5 5 0 0 1 0 2H21a1 1 0 0 0 0-2zM2 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0zM3 18H14.101a5 5 0 0 0 0 2H3a1 1 0 0 1 0-2zM16 19a3 3 0 1 1 6 0a3 3 0 1 1-6 0z' }]

export const BASE_CSS = `
h2,p{margin:0;padding:0}
button{font:inherit;margin:0;cursor:pointer;border:0;background:transparent;color:inherit}
button:focus-visible{outline:2px solid var(--m-brand);outline-offset:2px}
.btn{padding:6px 12px;border-radius:var(--m-radius-s);background:var(--m-control);color:var(--m-strong);font-weight:600}
.btn:hover{filter:brightness(var(--hover-brightness,1.15))}
.btn.primary{background:var(--m-brand);color:var(--m-on-brand)}
.btn.quiet{background:transparent;color:var(--m-quiet);font-weight:500}
.btn.quiet:hover{color:var(--m-strong);filter:none}
.x{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border-radius:var(--m-radius-s);color:var(--m-quiet)}
.x:hover{background:var(--m-control);color:var(--m-strong)}
.fade{animation:m-in ${FADE_MS}ms ease-out}
.fade.leaving{opacity:0;transition:opacity ${FADE_MS}ms ease-in}
@keyframes m-in{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.fade,.fade.leaving{animation:none;transition:none}}
`

export interface Host {
  element: HTMLElement
  root: ShadowRoot
}

type Child = Node | string

export const focused = (doc: Document): Element | null => {
  let node = doc.activeElement
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement
  return node
}

export function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: { class?: string; text?: string; attrs?: Record<string, string>; onClick?: () => void } = {}, children: Child[] = []): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag)
  if (props.class) node.className = props.class
  if (props.text !== undefined) node.textContent = props.text
  for (const [name, value] of Object.entries(props.attrs ?? {})) node.setAttribute(name, value)
  if (props.onClick) node.addEventListener('click', props.onClick)
  node.append(...children)
  return node
}

export function createHost(doc: Document, name: string, css: string, mode: ShadowRootMode = 'closed'): Host {
  const element = doc.createElement('div')
  element.setAttribute(`data-modranth-${name}`, '')
  const root = element.attachShadow({ mode })
  root.append(el(doc, 'style', { text: THEME + css }))
  return { element, root }
}

export function leave(win: Window, host: Host, box: HTMLElement): void {
  box.classList.add('leaving')
  const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches
  win.setTimeout(() => host.element.remove(), still ? 0 : FADE_MS)
}

export type Shape = [tag: string, attrs: Record<string, string>]

export function drawing(doc: Document, attrs: Record<string, string>, shapes: Shape[]): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = doc.createElementNS(ns, 'svg')
  for (const [name, value] of Object.entries({ ...attrs, 'aria-hidden': 'true' })) svg.setAttribute(name, value)
  for (const [tag, shape] of shapes) {
    const node = doc.createElementNS(ns, tag)
    for (const [name, value] of Object.entries(shape)) node.setAttribute(name, value)
    svg.append(node)
  }
  return svg
}

export function icon(doc: Document, size: number, shapes: Shape[], grid = 24, stroke = 2): SVGSVGElement {
  return drawing(doc, { width: String(size), height: String(size), viewBox: `0 0 ${grid} ${grid}`, fill: 'none', stroke: 'currentColor', 'stroke-width': String(stroke), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, shapes)
}

export function titleBarBottom(doc: Document): number | null {
  const bar = doc.querySelector('.app-title-bar')
  const bottom = bar ? bar.getBoundingClientRect().bottom : 0
  return bottom > 0 ? bottom : null
}
