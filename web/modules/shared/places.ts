import type { Island, Marks, ReadyApi } from '../../loader/src/api.ts'
import { el, icon, type Shape } from '../../loader/src/ui/dom.ts'
import type { ContentPage } from './content.ts'
import { unfolds } from './unfold.ts'
import { useStyles } from './window.ts'

type Kind = 'notice' | 'tool'

const ORDER: Record<Kind, string[]> = {
  notice: ['crash-finder', 'pack-ready', 'crash-reason', 'keep-settings', 'update-history', 'mod-problems', 'libraries', 'pack-order'],
  tool: ['make-faster', 'pack-ready', 'compare-instances', 'copy-logs', 'update-history', 'crash-finder'],
}

function placer(kind: Kind, module: string): (parent: Element, end: Element | null) => Element | null {
  const later = new Set(ORDER[kind].slice(ORDER[kind].indexOf(module) + 1).map((id) => `${id}-${kind}`))
  return (parent, end) => {
    if (later.size) for (const child of parent.children) if (later.has(child.getAttribute('data-modranth-island') ?? '')) return child
    return end
  }
}

export function markedLine(line: Element): Marks {
  const column = line.parentElement
  const row = column?.classList.contains('flex-col') ? column.parentElement : null
  return { 'data-modranth-marked': line, ...(column && row && { 'data-modranth-marked-column': column, 'data-modranth-marked-row': row }) }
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

export function tool(api: ReadyApi, page: ContentPage, module: string, spec: { label(): string; tip(): string; shapes: Shape[]; shown(): boolean; onClick(): void }): Island {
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
      const label = spec.label()
      const name = el(document, 'span', { text: label })
      const button = el(document, 'button', { class: 'modranth-tool-button', attrs: { type: 'button', 'aria-label': label }, onClick: spec.onClick }, [icon(document, 16, spec.shapes), name])
      element.append(button)
      api.tooltip(button, spec.tip(), onUnmount)
      unfolds(element, button, { edge: 12, least: 120, label: () => name, mates: () => [...(element.parentElement?.querySelectorAll<HTMLElement>(':scope>.modranth-tool') ?? [])] }, onUnmount)
    },
  })
}
