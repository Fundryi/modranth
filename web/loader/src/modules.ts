import type { ModuleEntry, ModuleManifest } from './api.ts'
import adsCode from '../../modules/ads/index.ts'
import adsManifest from '../../modules/ads/manifest.json'
import adsPinCss from '../../modules/ads/pin.css'
import adsIpcCss from '../../modules/ads/ipc-css.css'
import plusCode from '../../modules/plus-upsell/index.ts'
import plusManifest from '../../modules/plus-upsell/manifest.json'
import plusCss from '../../modules/plus-upsell/links.css'
import hostingCode from '../../modules/hosting-promo/index.ts'
import hostingManifest from '../../modules/hosting-promo/manifest.json'
import hostingCss from '../../modules/hosting-promo/hosting.css'
import nagsCode from '../../modules/nags/index.ts'
import nagsManifest from '../../modules/nags/manifest.json'
import nagsCss from '../../modules/nags/nags.css'
import newsCode from '../../modules/news/index.ts'
import newsManifest from '../../modules/news/manifest.json'
import newsCss from '../../modules/news/news.css'

export const modules: ModuleEntry[] = [
  { manifest: adsManifest as ModuleManifest, code: adsCode, stylesheets: { 'pin.css': adsPinCss, 'ipc-css.css': adsIpcCss } },
  { manifest: plusManifest as ModuleManifest, code: plusCode, stylesheets: { 'links.css': plusCss } },
  { manifest: hostingManifest as ModuleManifest, code: hostingCode, stylesheets: { 'hosting.css': hostingCss } },
  { manifest: nagsManifest as ModuleManifest, code: nagsCode, stylesheets: { 'nags.css': nagsCss } },
  { manifest: newsManifest as ModuleManifest, code: newsCode, stylesheets: { 'news.css': newsCss } },
]
