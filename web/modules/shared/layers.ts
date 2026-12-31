import { perTurn } from './turn.ts'

const layers = perTurn((_: void): Element[] => [...document.body.children, ...(document.getElementById('teleports')?.children ?? [])].filter((layer) => layer.id !== 'app' && layer.firstElementChild))

export const inLayers = perTurn((css: string): Element[] => layers().flatMap((layer) => [...(layer.matches(css) ? [layer] : []), ...layer.querySelectorAll(css)]))
