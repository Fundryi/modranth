import type { ReadyApi } from '../../loader/src/api.ts'
import type { FeatureApi, FeatureManifest } from '../shared/features/contract.ts'
import { createHost } from '../shared/features/host.ts'
import manifest from './manifest.json'

interface VueNode {
  component?: { subTree?: VueNode; provides?: Record<symbol, unknown> } | null
  suspense?: { activeBranch?: VueNode | null } | null
  children?: unknown
}

export const featureApi = (api: ReadyApi): FeatureApi => createHost(api, manifest as FeatureManifest)

export function modifierShortcut(app: FeatureApi, key: string, when: (event: KeyboardEvent) => boolean, run: () => void): void {
  const mac = app.facts.os === 'macos'
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return
    if (event.key.toLowerCase() !== key || event.metaKey !== mac || event.ctrlKey === mac || !when(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) run()
  }
  window.addEventListener('keydown', onKey, true)
  app.onDispose(() => window.removeEventListener('keydown', onKey, true))
}

export function componentProvide<T>(key: string): T | undefined {
  const symbol = Symbol.for(key)
  const find = (node: unknown): unknown => {
    if (typeof node !== 'object' || node === null) return undefined
    const { component, suspense, children } = node as VueNode
    if (component) return component.provides && Object.hasOwn(component.provides, symbol) ? component.provides[symbol] : find(component.subTree)
    if (suspense) return find(suspense.activeBranch)
    if (!Array.isArray(children)) return undefined
    for (const child of children) {
      const found = find(child)
      if (found) return found
    }
    return undefined
  }
  return find((document.querySelector('#app') as (Element & { _vnode?: VueNode }) | null)?._vnode) as T | undefined
}
