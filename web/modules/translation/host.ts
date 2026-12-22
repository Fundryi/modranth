import type { ReadyApi } from '../../loader/src/api.ts'
import type { FeatureApi, FeatureManifest } from '../shared/features/contract.ts'
import { createHost } from '../shared/features/host.ts'
import manifest from './manifest.json'

type VueRoot = Element & { __vue_app__?: { config?: { globalProperties?: { $i18n?: { locale?: unknown } } } } }

export const featureApi = (api: ReadyApi): FeatureApi => createHost(api, manifest as FeatureManifest)

export function appLocale(): string {
  const locale = document.querySelector<VueRoot>('#app')?.__vue_app__?.config?.globalProperties?.$i18n?.locale
  return typeof locale === 'string' && locale ? locale : navigator.language
}
