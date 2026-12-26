import type { Island, ReadyApi } from '../../loader/src/api.ts'
import { el, icon, type Shape } from '../../loader/src/ui/dom.ts'
import type { ContentPage } from './content.ts'
import { useStyles } from './window.ts'

type Kind = 'notice' | 'tool'

const ORDER: Record<Kind, string[]> = {
  notice: ['crash-finder', 'update-history', 'mod-problems', 'libraries'],
  tool: ['pack-ready', 'update-history', 'crash-finder'],
}

function placer(kind: Kind, module: string): (parent: Element, end: Element | null) => Element | null {
  const later = new Set(ORDER[kind].slice(ORDER[kind].indexOf(module) + 1).map((id) => `${id}-${kind}`))
  return (parent, end) => {
    if (later.size) for (const child of parent.children) if (later.has(child.getAttribute('data-modranth-island') ?? '')) return child
    return end
  }
}

export function notice(api: ReadyApi, page: ContentPage, module: string, spec: { shown(): boolean; key(): string; render(element: HTMLElement, onUnmount: (fn: () => void) => void): void }): Island {
  useStyles(api)
  const next = placer('notice', module)
  return api.island({
    id: `${module}-notice`,
    key: spec.key,
    place() {
      const table = page.table()
      return table?.parentElement && spec.shown() ? { parent: table.parentElement, before: next(table.parentElement, table) } : null
    },
    render(element, onUnmount) {
      element.className = 'modranth-notice'
      spec.render(element, onUnmount)
    },
  })
}

export function tool(api: ReadyApi, page: ContentPage, module: string, spec: { label: string; why: string; shapes: Shape[]; shown(): boolean; onClick(): void }): Island {
  useStyles(api)
  const next = placer('tool', module)
  return api.island({
    id: `${module}-tool`,
    place() {
      const table = page.table()
      const row = table && spec.shown() ? table.parentElement?.querySelector('.accordion-content .flex-wrap.pt-4') : null
      return row ? { parent: row, before: next(row, null) } : null
    },
    render(element, onUnmount) {
      element.className = 'modranth-tool'
      const button = el(document, 'button', { class: 'modranth-tool-button', attrs: { type: 'button', 'aria-label': spec.label }, onClick: spec.onClick }, [icon(document, 16, spec.shapes), el(document, 'span', { text: spec.label })])
      element.append(button)
      api.tooltip(button, `${spec.label}: ${spec.why.charAt(0).toLowerCase()}${spec.why.slice(1)}`, onUnmount)
    },
  })
}
