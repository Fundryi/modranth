import type { ModuleEntry, ModuleManifest } from './api.ts'
import adsCode from '../../modules/ads/index.ts'
import adsManifest from '../../modules/ads/manifest.json'
import adsPinCss from '../../modules/ads/pin.css'
import adsIpcCss from '../../modules/ads/ipc-css.css'

export const modules: ModuleEntry[] = [
  {
    manifest: adsManifest as ModuleManifest,
    code: adsCode,
    stylesheets: { 'pin.css': adsPinCss, 'ipc-css.css': adsIpcCss },
  },
]
