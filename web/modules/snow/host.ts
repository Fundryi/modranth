import type { ReadyApi } from '../../loader/src/api.ts'
import type { FeatureApi, FeatureManifest } from '../shared/features/contract.ts'
import { createHost } from '../shared/features/host.ts'
import manifest from './manifest.json'

export const featureApi = (api: ReadyApi): FeatureApi => createHost(api, manifest as FeatureManifest)
