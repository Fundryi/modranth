import type { ReadyApi } from '../../../loader/src/api.ts'
import type { Entry, Picks } from './picks.ts'

interface Component {
  props?: Record<string, unknown>
  emit?: unknown
  subTree?: { el?: unknown }
  isUnmounted?: boolean
}

export interface Form {
  dialog: Element
  tree: Element
  isOpen(): boolean
  entries(): Entry[]
  picks(): Picks
  pick(picks: Picks): void
  description(): string
  fill(version: string, description: string): void
  isExport(target: EventTarget | null): boolean
  rename(name: (now: string) => string): () => void
}

function findComponent(node: unknown, fits: (component: Component) => boolean): Component | null {
  if (typeof node !== 'object' || node === null) return null
  const { component, suspense, children } = node as { component?: Component | null; suspense?: { activeBranch?: unknown } | null; children?: unknown }
  if (component) return fits(component) ? component : findComponent(component.subTree, fits)
  if (suspense) return findComponent(suspense.activeBranch, fits)
  if (!Array.isArray(children)) return null
  for (const child of children) {
    const found = findComponent(child, fits)
    if (found) return found
  }
  return null
}

function type(field: HTMLInputElement | HTMLTextAreaElement | null, value: string): void {
  if (!field || field.value === value) return
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

export function findDialog(api: ReadyApi): Element | null {
  for (const root of document.body.children) {
    const dialog = root.hasAttribute('data-modal-root') ? root.querySelector('[role=dialog]') : null
    const title = dialog && document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')
    if (title?.textContent?.trim() === api.t('app.export-modal.header')) return dialog
  }
  return null
}

export function openForm(api: ReadyApi, dialog: Element): Form | null {
  const inDialog = ({ subTree }: Component) => subTree?.el instanceof Element && dialog.contains(subTree.el)
  const component = findComponent((document.querySelector('#app') as { _vnode?: unknown } | null)?._vnode, (one) => !!one.props && ['items', 'modelValue', 'excludedPaths'].every((name) => Array.isArray(one.props?.[name])) && inDialog(one))
  const { props, emit, subTree } = component ?? {}
  if (!component || !props || typeof emit !== 'function' || !(subTree?.el instanceof Element)) return null
  const named = <T extends Element>(tag: string, id: string) => dialog.querySelector<T>(`${tag}[placeholder="${CSS.escape(api.t(id))}"]`)
  const words = () => named<HTMLTextAreaElement>('textarea', 'app.export-modal.description-placeholder')
  return {
    dialog,
    tree: subTree.el,
    isOpen: () => !component.isUnmounted && dialog.isConnected,
    entries: () => props.items as Entry[],
    picks: () => ({ included: [...(props.modelValue as string[])], excluded: [...(props.excludedPaths as string[])] }),
    pick({ included, excluded }) {
      emit('update:modelValue', included)
      emit('update:excludedPaths', excluded)
    },
    description: () => words()?.value ?? '',
    fill(version, description) {
      type(named<HTMLInputElement>('input', 'app.export-modal.version-number-placeholder'), version)
      type(words(), description)
    },
    isExport: (target) => target instanceof Element && dialog.contains(target) && target.closest('button')?.textContent?.trim() === api.t('app.export-modal.export-button'),
    rename(name) {
      const field = named<HTMLInputElement>('input', 'app.export-modal.modpack-name-placeholder')
      const before = field?.value ?? ''
      const after = name(before)
      type(field, after)
      return () => {
        if (field?.value === after) type(field, before)
      }
    },
  }
}
