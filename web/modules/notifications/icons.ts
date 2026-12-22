const shapes = {
  bell: ['path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"', 'path d="M13.73 21a2 2 0 0 1-3.46 0"'],
  userPlus: ['path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"', 'circle cx="9" cy="7" r="4"', 'path d="M19 8v6M22 11h-6"'],
  scale: ['path d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"'],
  version: ['circle cx="12" cy="12" r="4"', 'path d="M1.05 12H7M17.01 12h5.95"'],
  external: ['path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"'],
} as const

export type IconName = keyof typeof shapes

const SVG = 'http://www.w3.org/2000/svg'

export function icon(name: IconName, className: string): SVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  const attributes = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: className }
  for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value)
  for (const shape of shapes[name]) {
    const node = document.createElementNS(SVG, shape.slice(0, shape.indexOf(' ')))
    for (const [, key, value] of shape.matchAll(/([\w-]+)="([^"]*)"/g)) node.setAttribute(key!, value!)
    svg.append(node)
  }
  return svg
}
