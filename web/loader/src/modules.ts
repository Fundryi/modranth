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
import themesCode from '../../modules/themes/index.ts'
import themesManifest from '../../modules/themes/manifest.json'
import { OPTIONS_CSS, renderOptions } from '../../modules/themes/options.ts'
import galleryCode from '../../modules/gallery-background/index.ts'
import galleryManifest from '../../modules/gallery-background/manifest.json'
import galleryCss from '../../modules/gallery-background/banner.css'
import dependenciesCode from '../../modules/dependencies/index.ts'
import dependenciesManifest from '../../modules/dependencies/manifest.json'
import dependenciesCss from '../../modules/dependencies/dependencies.css'
import searchCode from '../../modules/quick-search/index.ts'
import searchManifest from '../../modules/quick-search/manifest.json'
import searchCss from '../../modules/quick-search/quick-search.css'
import notificationsCode from '../../modules/notifications/index.ts'
import notificationsManifest from '../../modules/notifications/manifest.json'
import notificationsCss from '../../modules/notifications/notifications.css'
import cardsCode from '../../modules/project-cards/index.ts'
import cardsManifest from '../../modules/project-cards/manifest.json'
import cardsCss from '../../modules/project-cards/cards.css'
import activityCode from '../../modules/activity/index.ts'
import activityManifest from '../../modules/activity/manifest.json'
import activityCss from '../../modules/activity/activity.css'
import linksCode from '../../modules/version-links/index.ts'
import linksManifest from '../../modules/version-links/manifest.json'
import linksCss from '../../modules/version-links/links.css'
import actionsCode from '../../modules/quick-actions/index.ts'
import actionsManifest from '../../modules/quick-actions/manifest.json'
import actionsCss from '../../modules/quick-actions/quick-actions.css'
import layoutCode from '../../modules/sidebar-layout/index.ts'
import layoutManifest from '../../modules/sidebar-layout/manifest.json'
import layoutCss from '../../modules/sidebar-layout/sidebar-layout.css'
import translationCode from '../../modules/translation/index.ts'
import translationManifest from '../../modules/translation/manifest.json'
import translationCss from '../../modules/translation/translation.css'
import snowCode from '../../modules/snow/index.ts'
import snowManifest from '../../modules/snow/manifest.json'
import snowCss from '../../modules/snow/snow.css'

export const modules: ModuleEntry[] = [
  { manifest: adsManifest as ModuleManifest, code: adsCode, stylesheets: { 'pin.css': adsPinCss, 'ipc-css.css': adsIpcCss } },
  { manifest: plusManifest as ModuleManifest, code: plusCode, stylesheets: { 'links.css': plusCss } },
  { manifest: hostingManifest as ModuleManifest, code: hostingCode, stylesheets: { 'hosting.css': hostingCss } },
  { manifest: nagsManifest as ModuleManifest, code: nagsCode, stylesheets: { 'nags.css': nagsCss } },
  { manifest: newsManifest as ModuleManifest, code: newsCode, stylesheets: { 'news.css': newsCss } },
  { manifest: themesManifest as ModuleManifest, code: themesCode, stylesheets: {}, extra: true, optionsView: { css: OPTIONS_CSS, render: renderOptions } },
  { manifest: galleryManifest as ModuleManifest, code: galleryCode, stylesheets: { 'banner.css': galleryCss }, extra: true },
  { manifest: dependenciesManifest as ModuleManifest, code: dependenciesCode, stylesheets: { 'dependencies.css': dependenciesCss }, extra: true },
  { manifest: searchManifest as ModuleManifest, code: searchCode, stylesheets: { 'quick-search.css': searchCss }, extra: true },
  { manifest: notificationsManifest as ModuleManifest, code: notificationsCode, stylesheets: { 'notifications.css': notificationsCss }, extra: true },
  { manifest: cardsManifest as ModuleManifest, code: cardsCode, stylesheets: { 'cards.css': cardsCss }, extra: true },
  { manifest: activityManifest as ModuleManifest, code: activityCode, stylesheets: { 'activity.css': activityCss }, extra: true },
  { manifest: linksManifest as ModuleManifest, code: linksCode, stylesheets: { 'links.css': linksCss }, extra: true },
  { manifest: actionsManifest as ModuleManifest, code: actionsCode, stylesheets: { 'quick-actions.css': actionsCss }, extra: true },
  { manifest: layoutManifest as ModuleManifest, code: layoutCode, stylesheets: { 'sidebar-layout.css': layoutCss }, extra: true },
  { manifest: translationManifest as ModuleManifest, code: translationCode, stylesheets: { 'translation.css': translationCss }, extra: true },
  { manifest: snowManifest as ModuleManifest, code: snowCode, stylesheets: { 'snow.css': snowCss }, extra: true },
]
