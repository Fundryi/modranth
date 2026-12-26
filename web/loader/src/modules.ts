import type { ModuleEntry, ModuleManifest } from './api.ts'
import adsCode from '../../modules/own/ads/index.ts'
import adsManifest from '../../modules/own/ads/manifest.json'
import adsAbout from '../../modules/own/ads/about.json'
import adsPinCss from '../../modules/own/ads/pin.css'
import adsIpcCss from '../../modules/own/ads/ipc-css.css'
import plusCode from '../../modules/own/plus-upsell/index.ts'
import plusManifest from '../../modules/own/plus-upsell/manifest.json'
import plusAbout from '../../modules/own/plus-upsell/about.json'
import plusCss from '../../modules/own/plus-upsell/links.css'
import hostingCode from '../../modules/own/hosting-promo/index.ts'
import hostingManifest from '../../modules/own/hosting-promo/manifest.json'
import hostingAbout from '../../modules/own/hosting-promo/about.json'
import hostingCss from '../../modules/own/hosting-promo/hosting.css'
import nagsCode from '../../modules/own/nags/index.ts'
import nagsManifest from '../../modules/own/nags/manifest.json'
import nagsAbout from '../../modules/own/nags/about.json'
import nagsCss from '../../modules/own/nags/nags.css'
import newsCode from '../../modules/own/news/index.ts'
import newsManifest from '../../modules/own/news/manifest.json'
import newsAbout from '../../modules/own/news/about.json'
import newsCss from '../../modules/own/news/news.css'
import versionCheckCode from '../../modules/own/version-check/index.ts'
import versionCheckManifest from '../../modules/own/version-check/manifest.json'
import versionCheckAbout from '../../modules/own/version-check/about.json'
import versionCheckCss from '../../modules/own/version-check/version-check.css'
import themesCode from '../../modules/extras/themes/index.ts'
import themesManifest from '../../modules/extras/themes/manifest.json'
import themesAbout from '../../modules/extras/themes/about.json'
import { OPTIONS_CSS, renderOptions } from '../../modules/extras/themes/options.ts'
import galleryCode from '../../modules/extras/gallery-background/index.ts'
import galleryManifest from '../../modules/extras/gallery-background/manifest.json'
import galleryAbout from '../../modules/extras/gallery-background/about.json'
import galleryCss from '../../modules/extras/gallery-background/banner.css'
import dependenciesCode from '../../modules/extras/dependencies/index.ts'
import dependenciesManifest from '../../modules/extras/dependencies/manifest.json'
import dependenciesAbout from '../../modules/extras/dependencies/about.json'
import dependenciesCss from '../../modules/extras/dependencies/dependencies.css'
import searchCode from '../../modules/extras/quick-search/index.ts'
import searchManifest from '../../modules/extras/quick-search/manifest.json'
import searchAbout from '../../modules/extras/quick-search/about.json'
import searchCss from '../../modules/extras/quick-search/quick-search.css'
import notificationsCode from '../../modules/extras/notifications/index.ts'
import notificationsManifest from '../../modules/extras/notifications/manifest.json'
import notificationsAbout from '../../modules/extras/notifications/about.json'
import notificationsCss from '../../modules/extras/notifications/notifications.css'
import cardsCode from '../../modules/extras/project-cards/index.ts'
import cardsManifest from '../../modules/extras/project-cards/manifest.json'
import cardsAbout from '../../modules/extras/project-cards/about.json'
import cardsCss from '../../modules/extras/project-cards/cards.css'
import activityCode from '../../modules/extras/activity/index.ts'
import activityManifest from '../../modules/extras/activity/manifest.json'
import activityAbout from '../../modules/extras/activity/about.json'
import activityCss from '../../modules/extras/activity/activity.css'
import linksCode from '../../modules/extras/version-links/index.ts'
import linksManifest from '../../modules/extras/version-links/manifest.json'
import linksAbout from '../../modules/extras/version-links/about.json'
import linksCss from '../../modules/extras/version-links/links.css'
import actionsCode from '../../modules/extras/quick-actions/index.ts'
import actionsManifest from '../../modules/extras/quick-actions/manifest.json'
import actionsAbout from '../../modules/extras/quick-actions/about.json'
import actionsCss from '../../modules/extras/quick-actions/quick-actions.css'
import layoutCode from '../../modules/extras/sidebar-layout/index.ts'
import layoutManifest from '../../modules/extras/sidebar-layout/manifest.json'
import layoutAbout from '../../modules/extras/sidebar-layout/about.json'
import layoutCss from '../../modules/extras/sidebar-layout/sidebar-layout.css'
import snowCode from '../../modules/extras/snow/index.ts'
import snowManifest from '../../modules/extras/snow/manifest.json'
import snowAbout from '../../modules/extras/snow/about.json'

declare const MODRANTH_PICTURES: Record<string, string> | undefined

export interface FeatureInfo {
  about: { short: string; inText?: string; what: string; where: string; network: string | null; login: boolean; words: string }
  picture: string | null
}

export interface FeatureGroup {
  id: string
  title: string
  major: boolean
  features: string[]
}

export const modules: Array<ModuleEntry & Pick<FeatureInfo, 'about'>> = [
  { about: adsAbout, manifest: adsManifest as ModuleManifest, code: adsCode, stylesheets: { 'pin.css': adsPinCss, 'ipc-css.css': adsIpcCss } },
  { about: plusAbout, manifest: plusManifest as ModuleManifest, code: plusCode, stylesheets: { 'links.css': plusCss } },
  { about: hostingAbout, manifest: hostingManifest as ModuleManifest, code: hostingCode, stylesheets: { 'hosting.css': hostingCss } },
  { about: nagsAbout, manifest: nagsManifest as ModuleManifest, code: nagsCode, stylesheets: { 'nags.css': nagsCss } },
  { about: newsAbout, manifest: newsManifest as ModuleManifest, code: newsCode, stylesheets: { 'news.css': newsCss } },
  { about: themesAbout, manifest: themesManifest as ModuleManifest, code: themesCode, stylesheets: {}, optionsView: { css: OPTIONS_CSS, render: renderOptions } },
  { about: galleryAbout, manifest: galleryManifest as ModuleManifest, code: galleryCode, stylesheets: { 'banner.css': galleryCss } },
  { about: dependenciesAbout, manifest: dependenciesManifest as ModuleManifest, code: dependenciesCode, stylesheets: { 'dependencies.css': dependenciesCss } },
  { about: searchAbout, manifest: searchManifest as ModuleManifest, code: searchCode, stylesheets: { 'quick-search.css': searchCss } },
  { about: notificationsAbout, manifest: notificationsManifest as ModuleManifest, code: notificationsCode, stylesheets: { 'notifications.css': notificationsCss } },
  { about: cardsAbout, manifest: cardsManifest as ModuleManifest, code: cardsCode, stylesheets: { 'cards.css': cardsCss } },
  { about: activityAbout, manifest: activityManifest as ModuleManifest, code: activityCode, stylesheets: { 'activity.css': activityCss } },
  { about: versionCheckAbout, manifest: versionCheckManifest as ModuleManifest, code: versionCheckCode, stylesheets: { 'version-check.css': versionCheckCss } },
  { about: linksAbout, manifest: linksManifest as ModuleManifest, code: linksCode, stylesheets: { 'links.css': linksCss } },
  { about: actionsAbout, manifest: actionsManifest as ModuleManifest, code: actionsCode, stylesheets: { 'quick-actions.css': actionsCss } },
  { about: layoutAbout, manifest: layoutManifest as ModuleManifest, code: layoutCode, stylesheets: { 'sidebar-layout.css': layoutCss } },
  { about: snowAbout, manifest: snowManifest as ModuleManifest, code: snowCode, stylesheets: {} },
]

const ORDER: FeatureGroup[] = [
  { id: 'ads', title: 'Ads and offers', major: true, features: ['ads', 'plus-upsell', 'hosting-promo', 'nags', 'news'] },
  { id: 'look', title: 'Look', major: true, features: ['themes', 'gallery-background'] },
  { id: 'project', title: 'Project pages', major: false, features: ['dependencies', 'project-cards', 'activity', 'version-links', 'sidebar-layout'] },
  { id: 'instances', title: 'Your instances', major: false, features: ['version-check'] },
  { id: 'account', title: 'Your account', major: false, features: ['notifications', 'quick-actions'] },
  { id: 'extras', title: 'Extras', major: false, features: ['quick-search', 'snow'] },
]

const unlisted = modules.map((m) => m.manifest.id).filter((id) => !ORDER.some((g) => g.features.includes(id)))

export const groups: FeatureGroup[] = ORDER.map((g) => (g.id === 'extras' ? { ...g, features: [...g.features, ...unlisted] } : g))

export const pictures = typeof MODRANTH_PICTURES === 'undefined' ? {} : MODRANTH_PICTURES

export const features: Record<string, FeatureInfo> = Object.fromEntries(modules.map(({ manifest, about }) => [manifest.id, { about, picture: pictures[manifest.id] ?? null }]))
