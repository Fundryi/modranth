import type { ReadyApi } from '../../../loader/src/api.ts'
import { findComponent } from '../../shared/components.ts'
import { inLayers } from '../../shared/layers.ts'
import type { Entry, Picks } from './picks.ts'

export interface Form {
  dialog: Element
  tree: Element
  isOpen(): boolean
  entries(): Entry[]
  picks(): Picks
  pick(picks: Picks): void
  fill(version: string, description: string): void
  isExport(target: EventTarget | null): boolean
  rename(name: (now: string) => string): () => void
}

function type(field: HTMLInputElement | HTMLTextAreaElement | null, value: string): void {
  if (!field || field.value === value) return
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

export function findDialog(api: ReadyApi): Element | null {
  for (const root of inLayers('[data-modal-root]')) {
    const dialog = root.querySelector('[role=dialog]')
    const title = dialog && document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')
    if (title?.textContent?.trim() === api.t('app.export-modal.header')) return dialog
  }
  return null
}

export function openForm(api: ReadyApi, dialog: Element): Form | null {
  const component = findComponent(({ props, subTree }) => ['items', 'modelValue', 'excludedPaths'].every((name) => Array.isArray(props[name])) && subTree.el instanceof Element && dialog.contains(subTree.el))
  if (!component) return null
  const { props, emit, subTree } = component
  if (typeof emit !== 'function') return null
  const named = <T extends Element>(tag: string, id: string) => dialog.querySelector<T>(`${tag}[placeholder="${CSS.escape(api.t(id))}"]`)
  return {
    dialog,
    tree: subTree.el as Element,
    isOpen: () => !component.isUnmounted && dialog.isConnected,
    entries: () => props.items as Entry[],
    picks: () => ({ included: [...(props.modelValue as string[])], excluded: [...(props.excludedPaths as string[])] }),
    pick({ included, excluded }) {
      emit('update:modelValue', included)
      emit('update:excludedPaths', excluded)
    },
    fill(version, description) {
      type(named<HTMLInputElement>('input', 'app.export-modal.version-number-placeholder'), version)
      type(named<HTMLTextAreaElement>('textarea', 'app.export-modal.description-placeholder'), description)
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
