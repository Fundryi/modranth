import type { ReadyApi, StartApi } from '../../loader/src/api.ts'
import type { FeatureApi, FeatureHost, FeatureManifest } from '../shared/features/contract.ts'
import { createHost } from '../shared/features/host.ts'
import manifest from './manifest.json'

export const startValue = (api: StartApi): FeatureHost['value'] => createHost(api as ReadyApi, manifest as FeatureManifest).value

export const featureApi = (api: ReadyApi): FeatureApi => createHost(api, manifest as FeatureManifest)

export const LIVE_CLASS = 'modranth-themes-live'

export function createLiveStyle(app: FeatureApi, startStyle: boolean): (css: string) => void {
  let element: HTMLStyleElement | null = null
  app.onDispose(() => element?.remove())
  return (css) => {
    element?.remove()
    element = null
    if (css) {
      element = document.createElement('style')
      element.setAttribute('data-modranth-themes', '')
      element.textContent = css
      document.head.append(element)
    }
    app.setRootClass(LIVE_CLASS, false)
    app.setRootClass(LIVE_CLASS, startStyle || css !== '')
  }
}
