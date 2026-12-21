import type { ReadyApi } from '../../loader/src/api.ts'
import type { FeatureApi, FeatureManifest } from '../shared/features/contract.ts'
import { createHost } from '../shared/features/host.ts'
import manifest from './manifest.json'

interface TooltipDirective {
  mounted?(element: HTMLElement, binding: { value: string; modifiers: Record<string, boolean> }): void
  beforeUnmount?(element: HTMLElement): void
}

type VueRoot = Element & { __vue_app__?: { directive(name: string): TooltipDirective | undefined } }

export const featureApi = (api: ReadyApi): FeatureApi => createHost(api, manifest as FeatureManifest)

export function appTooltip(element: HTMLElement, text: string, onUnmount: (fn: () => void) => void): void {
  const directive = document.querySelector<VueRoot>('#app')?.__vue_app__?.directive('tooltip')
  if (!directive?.mounted || !directive.beforeUnmount) return
  directive.mounted(element, { value: text, modifiers: { bottom: true } })
  onUnmount(() => directive.beforeUnmount?.(element))
}
