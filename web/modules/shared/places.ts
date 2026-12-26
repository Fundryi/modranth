import type { Island, ReadyApi } from '../../loader/src/api.ts'
import { el, icon, type Shape } from '../../loader/src/ui/dom.ts'
import { TABLE, type ContentPage } from './content.ts'
import { useStyles } from './window.ts'

type Kind = 'notice' | 'tool'

const ORDER: Record<Kind, string[]> = {
  notice: ['crash-finder', 'update-history', 'mod-problems', 'libraries'],
  tool: ['pack-ready', 'update-history', 'crash-finder'],
}

function nextOf(parent: Element, kind: Kind, module: string, end: Element | null): Element | null {
  const later = ORDER[kind].slice(ORDER[kind].indexOf(module) + 1)
  return [...parent.children].find((child) => later.some((id) => child.getAttribute('data-modranth-island') === `${id}-${kind}`)) ?? end
}

export function notice(api: ReadyApi, page: ContentPage, module: string, spec: { shown(): boolean; key(): string; render(element: HTMLElement, onUnmount: (fn: () => void) => void): void }): Island {
  useStyles(api)
  return api.island({
    id: `${module}-notice`,
    key: spec.key,
    place() {
      const table = page.manager() && document.querySelector(TABLE)
      return table?.parentElement && spec.shown() ? { parent: table.parentElement, before: nextOf(table.parentElement, 'notice', module, table) } : null
    },
    render(element, onUnmount) {
      element.className = 'modranth-notice'
      spec.render(element, onUnmount)
    },
  })
}

export function tool(api: ReadyApi, page: ContentPage, module: string, spec: { label: string; why: string; shapes: Shape[]; shown(): boolean; onClick(): void }): Island {
  useStyles(api)
  return api.island({
    id: `${module}-tool`,
    place() {
      const table = page.manager() && document.querySelector(TABLE)
      const row = table?.parentElement?.querySelector('.accordion-content .flex-wrap.pt-4')
      return row && spec.shown() ? { parent: row, before: nextOf(row, 'tool', module, null) } : null
    },
    render(element, onUnmount) {
      element.className = 'modranth-tool'
      const button = el(document, 'button', { class: 'modranth-tool-button', attrs: { type: 'button' }, onClick: spec.onClick }, [icon(document, 16, spec.shapes), spec.label])
      element.append(button)
      api.tooltip(button, spec.why, onUnmount)
    },
  })
}
