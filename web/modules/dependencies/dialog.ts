import type { DependencyType } from './data.ts'
import { typeRank } from './data.ts'
import { avatar, button, h, icon, iconButton, s } from './dom.ts'
import { createGraphView } from './graph.ts'
import type { GraphView } from './graph.ts'
import { strings, typeLabels } from './strings.ts'
import { MAX_DEPENDENCIES, MAX_DEPTH } from './tree.ts'
import type { Tree, TreeNode } from './tree.ts'

const FOCUSABLE = 'a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])'
const ZOOM_STEP = 1.3

export interface DialogSpec {
  blur: boolean
  load(alive: () => boolean): Promise<Tree | null>
  close(): void
  open(node: TreeNode): void
  report(what: string, e: unknown): void
}

export interface Dialog {
  start(): void
  destroy(): void
  facts(): Record<string, unknown>
}

const describe = (node: TreeNode) => (node.type ? strings.typeAndLevel(typeLabels[node.type], node.depth) : strings.thisProject)

function legend(): Element {
  const line = (type: DependencyType) =>
    h('span', { class: 'flex items-center gap-2' }, s('svg', { class: 'modranth-dependencies-sample', viewBox: '0 0 32 8', 'aria-hidden': 'true' }, s('path', { d: 'M2 4H30', class: `modranth-dependencies-edge modranth-dependencies-${type}` })), typeLabels[type])
  return h('div', { class: 'modranth-dependencies-legend flex items-center gap-3 rounded-xl px-3 text-sm text-secondary' }, line('required'), line('optional'), line('embedded'))
}

export function createDialog(root: HTMLElement, spec: DialogSpec): Dialog {
  const others = () => [...document.querySelectorAll<HTMLElement>('[data-modal-root]')].filter((e) => e !== root).map((e) => Number(e.dataset.modalDepth) || 0)
  const depth = Math.max(-1, ...others()) + 1
  root.setAttribute('data-modal-root', '')
  root.setAttribute('data-modal-depth', String(depth))
  root.className = 'modranth-dependencies-modal'
  root.style.setProperty('--modranth-dependencies-layer', String(119 + depth * 10))

  const content = h('div', { class: 'modranth-dependencies-content flex min-h-0 flex-1' })
  const heading = h('span', { class: 'text-2xl font-semibold text-contrast', id: 'modranth-dependencies-title' }, strings.dialogTitle)
  const panel = h(
    'div',
    { class: 'modranth-dependencies-panel flex flex-col bg-bg-raised rounded-2xl border border-solid border-surface-5 outline-none', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': heading.id, tabindex: -1 },
    h(
      'div',
      { class: 'grid grid-cols-[1fr_auto] items-center gap-4 p-6 border-0 border-b border-solid border-surface-5 max-w-full', 'data-tauri-drag-region': '' },
      h('div', { class: 'flex text-wrap break-words items-center gap-3 min-w-0' }, heading),
      iconButton(strings.close, 'close', spec.close),
    ),
    content,
  )
  root.append(
    h('div', { class: `modranth-dependencies-backdrop${spec.blur ? ' modranth-dependencies-blur' : ''}`, click: spec.close }),
    h('div', { class: 'modranth-dependencies-grip', 'data-tauri-drag-region': '', click: spec.close }),
    h('div', { class: 'modranth-dependencies-frame' }, panel),
  )

  let alive = true
  let state = 'loading'
  let view: GraphView | null = null
  let tree: Tree | null = null
  let selected: string | null = null

  const show = (next: string, ...children: Node[]) => {
    state = next
    const lost = content.contains(document.activeElement)
    content.replaceChildren(...children)
    if (lost) panel.focus({ preventScroll: true })
  }
  const centred = (role: string, ...children: Node[]) => h('div', { class: 'flex flex-1 flex-col items-center justify-center gap-3 text-primary', role }, ...children)

  const showTree = (found: Tree) => {
    tree = found
    const rows = new Map<string, HTMLLIElement>()
    const summary = h('div', { class: 'modranth-dependencies-summary absolute left-3 top-3 flex items-center gap-3 rounded-2xl p-3' })
    const openButton = (node: TreeNode, small: boolean) => {
      const control = small ? iconButton(strings.openNamed(node.name), 'open', () => spec.open(node)) : button(strings.open, () => spec.open(node))
      control.classList.add('modranth-dependencies-open')
      return control
    }
    const select = (key: string | null) => {
      if (selected) {
        const row = rows.get(selected)
        row?.firstElementChild?.setAttribute('aria-pressed', 'false')
        row?.querySelector('.modranth-dependencies-open')?.remove()
      }
      selected = key
      view?.select(key)
      const node = found.nodes.find((n) => n.key === key)
      summary.hidden = !node
      if (!node) return
      const canOpen = node.depth > 0 && node.project !== null
      const row = rows.get(node.key)!
      row.firstElementChild?.setAttribute('aria-pressed', 'true')
      if (canOpen) row.append(openButton(node, true))
      const box = row.getBoundingClientRect()
      const frame = list.getBoundingClientRect()
      if (box.top < frame.top) list.scrollTop -= frame.top - box.top
      else if (box.bottom > frame.bottom) list.scrollTop += box.bottom - frame.bottom
      summary.replaceChildren(
        avatar(node.project?.icon_url, 40),
        h('div', { class: 'flex min-w-0 flex-col gap-1' }, h('span', { class: 'truncate font-semibold leading-tight text-contrast' }, node.name), h('span', { class: 'text-sm leading-tight text-secondary' }, describe(node))),
        ...(canOpen ? [openButton(node, false)] : []),
      )
    }

    const sorted = [...found.nodes].sort((a, b) => a.depth - b.depth || (a.type && b.type ? typeRank(a.type) - typeRank(b.type) : 0) || a.name.localeCompare(b.name))
    const list = h('ul', { class: 'modranth-dependencies-list m-0 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-3', 'aria-label': strings.listLabel })
    for (const node of sorted) {
      const pick = h(
        'button',
        {
          type: 'button',
          class: 'modranth-dependencies-pick flex min-w-0 flex-1 items-center gap-2 rounded-xl p-2 text-left',
          'aria-pressed': 'false',
          click: () => {
            select(node.key)
            view?.reveal(node.key)
          },
        },
        avatar(node.project?.icon_url, 32),
        h('span', { class: 'flex min-w-0 flex-col leading-[1.2]' }, h('span', { class: 'truncate font-medium text-primary', title: node.name }, node.name), h('span', { class: 'text-sm font-normal text-secondary' }, describe(node))),
      )
      const row = h('li', { class: 'flex items-center gap-1' }, pick)
      rows.set(node.key, row)
      list.append(row)
    }
    summary.hidden = true
    const graph = s('svg', { class: 'modranth-dependencies-graph', role: 'img', 'aria-label': strings.graphLabel })
    const footer = h(
      'div',
      { class: 'modranth-dependencies-footer absolute flex flex-wrap items-end justify-between gap-2' },
      legend(),
      h('div', { class: 'ml-auto flex items-center gap-2' }, iconButton(strings.zoomOut, 'minus', () => view?.zoomBy(1 / ZOOM_STEP)), iconButton(strings.zoomIn, 'plus', () => view?.zoomBy(ZOOM_STEP)), iconButton(strings.fit, 'fit', () => view?.fit())),
    )
    const count = h('span', { class: 'font-semibold text-contrast' }, strings.count(found.nodes.length - 1))
    show(
      'ready',
      h(
        'div',
        { class: 'modranth-dependencies-stage relative min-w-0 flex-1 overflow-hidden' },
        graph,
        summary,
        footer,
      ),
      h(
        'div',
        { class: 'modranth-dependencies-side flex min-h-0 shrink-0 flex-col' },
        h('div', { class: 'flex flex-col gap-1 p-4 border-0 border-b border-solid border-surface-5' }, count, ...(found.cut ? [h('span', { class: 'modranth-dependencies-cut text-sm leading-tight text-secondary' }, strings.cut(MAX_DEPENDENCIES, MAX_DEPTH))] : [])),
        list,
      ),
    )
    view = createGraphView(graph, found, () => footer.offsetHeight, select)
  }

  const load = async () => {
    show('loading', centred('status', icon('spinner', 'size-6 animate-spin'), h('span', {}, strings.loading)))
    try {
      const found = await spec.load(() => alive)
      if (alive && found) showTree(found)
    } catch (e) {
      if (!alive) return
      spec.report('dependency graph', e)
      show('error', centred('alert', h('span', {}, strings.failed), button(strings.retry, () => void load())))
    }
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || Math.max(-1, ...others()) > depth) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      spec.close()
      return
    }
    if (event.key !== 'Tab') return
    const stops = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.getClientRects().length > 0)
    const [first, last] = [stops[0], stops.at(-1)]
    const active = document.activeElement
    const outside = !panel.contains(active)
    const target = event.shiftKey ? (outside || active === first || active === panel ? last : null) : outside || active === last ? first : null
    if (!target) return
    event.preventDefault()
    target.focus()
  }
  const overflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  window.addEventListener('keydown', onKey, true)

  return {
    start() {
      panel.focus({ preventScroll: true })
      void load()
    },
    destroy() {
      alive = false
      view?.destroy()
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
    },
    facts: () => ({ state, nodes: tree?.nodes.length ?? 0, edges: tree?.edges.length ?? 0, cut: tree?.cut ?? false, selected: selected !== null }),
  }
}
