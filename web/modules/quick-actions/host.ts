import type { ReadyApi } from '../../loader/src/api.ts'
import type { FeatureApi, FeatureManifest, Island } from '../shared/features/contract.ts'
import { createHost } from '../shared/features/host.ts'
import manifest from './manifest.json'

export interface IslandsPlace {
  parent: Element
  before: Node | null
  key: string
}

export interface IslandsSpec<P extends IslandsPlace> {
  id: string
  tag?: keyof HTMLElementTagNameMap
  places(): P[]
  render(element: HTMLElement, place: P, onUnmount: (fn: () => void) => void): void
}

interface TooltipDirective {
  mounted?(element: HTMLElement, binding: { value: string; modifiers: Record<string, boolean> }): void
  beforeUnmount?(element: HTMLElement): void
}

type VueRoot = Element & { __vue_app__?: { directive(name: string): TooltipDirective | undefined } }

const allowedRequests = manifest.clientRequests.map((pattern) => new RegExp(`^${pattern.replace('{id}', '[A-Za-z0-9]{8}')}$`))

export const featureApi = (api: ReadyApi): FeatureApi => createHost(api, manifest as FeatureManifest)

export async function requestClient(api: Pick<ReadyApi, 'rootProvide'>, method: string, path: string): Promise<unknown> {
  if (!allowedRequests.some((allowed) => allowed.test(`${method} ${path}`))) throw new Error('client request not declared')
  const client = api.rootProvide<{ request?(path: string, options: { api: 'labrinth'; version: 2; method: string }): Promise<unknown> }>('modrinth:modrinthClient')
  if (typeof client?.request !== 'function') throw new Error('client has no request')
  return client.request(path, { api: 'labrinth', version: 2, method })
}

export function islands<P extends IslandsPlace>(app: FeatureApi, spec: IslandsSpec<P>): Island {
  const mounted = new Map<Element, { key: string; element: HTMLElement; cleanups: Array<() => void> }>()

  const unmount = (parent: Element) => {
    const island = mounted.get(parent)
    if (!island) return
    mounted.delete(parent)
    for (const fn of island.cleanups.reverse()) fn()
    island.element.remove()
  }
  const update = (force: boolean) => {
    const places = spec.places()
    const wanted = new Map(places.map((place) => [place.parent, place]))
    for (const [parent, island] of [...mounted]) if (force || wanted.get(parent)?.key !== island.key) unmount(parent)
    for (const place of places) {
      let island = mounted.get(place.parent)
      if (!island) {
        const element = document.createElement(spec.tag ?? 'div')
        element.setAttribute('data-modranth-island', spec.id)
        island = { key: place.key, element, cleanups: [] }
        spec.render(element, place, (fn) => island!.cleanups.push(fn))
        mounted.set(place.parent, island)
      }
      if (island.element.parentNode !== place.parent) place.parent.insertBefore(island.element, place.before)
    }
  }
  const stop = app.onDomChange(() => update(false))
  const remove = () => {
    stop()
    for (const parent of [...mounted.keys()]) unmount(parent)
  }
  app.onDispose(remove)
  update(false)
  return { refresh: () => update(true), remove }
}

export function appTooltip(element: HTMLElement, text: string, onUnmount: (fn: () => void) => void): void {
  const directive = document.querySelector<VueRoot>('#app')?.__vue_app__?.directive('tooltip')
  if (!directive?.mounted || !directive.beforeUnmount) return
  directive.mounted(element, { value: text, modifiers: {} })
  onUnmount(() => directive.beforeUnmount?.(element))
}
