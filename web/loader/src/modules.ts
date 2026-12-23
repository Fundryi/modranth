import type { ModuleEntry, ModuleManifest } from './api.ts'
import adsCode from '../../modules/ads/index.ts'
import adsManifest from '../../modules/ads/manifest.json'
import adsAbout from '../../modules/ads/about.json'
import adsPinCss from '../../modules/ads/pin.css'
import adsIpcCss from '../../modules/ads/ipc-css.css'
import plusCode from '../../modules/plus-upsell/index.ts'
import plusManifest from '../../modules/plus-upsell/manifest.json'
import plusAbout from '../../modules/plus-upsell/about.json'
import plusCss from '../../modules/plus-upsell/links.css'
import hostingCode from '../../modules/hosting-promo/index.ts'
import hostingManifest from '../../modules/hosting-promo/manifest.json'
import hostingAbout from '../../modules/hosting-promo/about.json'
import hostingCss from '../../modules/hosting-promo/hosting.css'
import nagsCode from '../../modules/nags/index.ts'
import nagsManifest from '../../modules/nags/manifest.json'
import nagsAbout from '../../modules/nags/about.json'
import nagsCss from '../../modules/nags/nags.css'
import newsCode from '../../modules/news/index.ts'
import newsManifest from '../../modules/news/manifest.json'
import newsAbout from '../../modules/news/about.json'
import newsCss from '../../modules/news/news.css'
import themesCode from '../../modules/themes/index.ts'
import themesManifest from '../../modules/themes/manifest.json'
import themesAbout from '../../modules/themes/about.json'
import { OPTIONS_CSS, renderOptions } from '../../modules/themes/options.ts'
import galleryCode from '../../modules/gallery-background/index.ts'
import galleryManifest from '../../modules/gallery-background/manifest.json'
import galleryAbout from '../../modules/gallery-background/about.json'
import galleryCss from '../../modules/gallery-background/banner.css'
import dependenciesCode from '../../modules/dependencies/index.ts'
import dependenciesManifest from '../../modules/dependencies/manifest.json'
import dependenciesAbout from '../../modules/dependencies/about.json'
import dependenciesCss from '../../modules/dependencies/dependencies.css'
import searchCode from '../../modules/quick-search/index.ts'
import searchManifest from '../../modules/quick-search/manifest.json'
import searchAbout from '../../modules/quick-search/about.json'
import searchCss from '../../modules/quick-search/quick-search.css'
import notificationsCode from '../../modules/notifications/index.ts'
import notificationsManifest from '../../modules/notifications/manifest.json'
import notificationsAbout from '../../modules/notifications/about.json'
import notificationsCss from '../../modules/notifications/notifications.css'
import cardsCode from '../../modules/project-cards/index.ts'
import cardsManifest from '../../modules/project-cards/manifest.json'
import cardsAbout from '../../modules/project-cards/about.json'
import cardsCss from '../../modules/project-cards/cards.css'
import activityCode from '../../modules/activity/index.ts'
import activityManifest from '../../modules/activity/manifest.json'
import activityAbout from '../../modules/activity/about.json'
import activityCss from '../../modules/activity/activity.css'
import linksCode from '../../modules/version-links/index.ts'
import linksManifest from '../../modules/version-links/manifest.json'
import linksAbout from '../../modules/version-links/about.json'
import linksCss from '../../modules/version-links/links.css'
import actionsCode from '../../modules/quick-actions/index.ts'
import actionsManifest from '../../modules/quick-actions/manifest.json'
import actionsAbout from '../../modules/quick-actions/about.json'
import actionsCss from '../../modules/quick-actions/quick-actions.css'
import layoutCode from '../../modules/sidebar-layout/index.ts'
import layoutManifest from '../../modules/sidebar-layout/manifest.json'
import layoutAbout from '../../modules/sidebar-layout/about.json'
import layoutCss from '../../modules/sidebar-layout/sidebar-layout.css'
import translationCode from '../../modules/translation/index.ts'
import translationManifest from '../../modules/translation/manifest.json'
import translationAbout from '../../modules/translation/about.json'
import translationCss from '../../modules/translation/translation.css'
import snowCode from '../../modules/snow/index.ts'
import snowManifest from '../../modules/snow/manifest.json'
import snowAbout from '../../modules/snow/about.json'
import snowCss from '../../modules/snow/snow.css'

declare const MODRANTH_PICTURES: Record<string, string> | undefined

export type GroupId = 'removed' | 'project' | 'browse' | 'look'

export interface FeatureInfo {
  group: GroupId
  about: { what: string; where: string; network: string | null; login: boolean }
  picture: string | null
}

export const GROUPS: Array<{ id: GroupId; title: string; text: string }> = [
  { id: 'removed', title: 'Removed from the app', text: 'Ads, offers and prompts that disappear. This only changes what you see, your account stays as it is.' },
  { id: 'project', title: 'Project page', text: 'More on the page of a mod, modpack or any other project.' },
  { id: 'browse', title: 'Browsing and inbox', text: 'Find projects faster and see what is new.' },
  { id: 'look', title: 'Look', text: 'Colors and effects for the whole app.' },
]

export const modules: Array<ModuleEntry & Omit<FeatureInfo, 'picture'>> = [
  { group: 'removed', about: adsAbout, manifest: adsManifest as ModuleManifest, code: adsCode, stylesheets: { 'pin.css': adsPinCss, 'ipc-css.css': adsIpcCss } },
  { group: 'removed', about: plusAbout, manifest: plusManifest as ModuleManifest, code: plusCode, stylesheets: { 'links.css': plusCss } },
  { group: 'removed', about: hostingAbout, manifest: hostingManifest as ModuleManifest, code: hostingCode, stylesheets: { 'hosting.css': hostingCss } },
  { group: 'removed', about: nagsAbout, manifest: nagsManifest as ModuleManifest, code: nagsCode, stylesheets: { 'nags.css': nagsCss } },
  { group: 'removed', about: newsAbout, manifest: newsManifest as ModuleManifest, code: newsCode, stylesheets: { 'news.css': newsCss } },
  { group: 'look', about: themesAbout, manifest: themesManifest as ModuleManifest, code: themesCode, stylesheets: {}, optionsView: { css: OPTIONS_CSS, render: renderOptions } },
  { group: 'project', about: galleryAbout, manifest: galleryManifest as ModuleManifest, code: galleryCode, stylesheets: { 'banner.css': galleryCss } },
  { group: 'project', about: dependenciesAbout, manifest: dependenciesManifest as ModuleManifest, code: dependenciesCode, stylesheets: { 'dependencies.css': dependenciesCss } },
  { group: 'browse', about: searchAbout, manifest: searchManifest as ModuleManifest, code: searchCode, stylesheets: { 'quick-search.css': searchCss } },
  { group: 'browse', about: notificationsAbout, manifest: notificationsManifest as ModuleManifest, code: notificationsCode, stylesheets: { 'notifications.css': notificationsCss } },
  { group: 'project', about: cardsAbout, manifest: cardsManifest as ModuleManifest, code: cardsCode, stylesheets: { 'cards.css': cardsCss } },
  { group: 'project', about: activityAbout, manifest: activityManifest as ModuleManifest, code: activityCode, stylesheets: { 'activity.css': activityCss } },
  { group: 'project', about: linksAbout, manifest: linksManifest as ModuleManifest, code: linksCode, stylesheets: { 'links.css': linksCss } },
  { group: 'browse', about: actionsAbout, manifest: actionsManifest as ModuleManifest, code: actionsCode, stylesheets: { 'quick-actions.css': actionsCss } },
  { group: 'project', about: layoutAbout, manifest: layoutManifest as ModuleManifest, code: layoutCode, stylesheets: { 'sidebar-layout.css': layoutCss } },
  { group: 'project', about: translationAbout, manifest: translationManifest as ModuleManifest, code: translationCode, stylesheets: { 'translation.css': translationCss } },
  { group: 'look', about: snowAbout, manifest: snowManifest as ModuleManifest, code: snowCode, stylesheets: { 'snow.css': snowCss } },
]

const pictures = typeof MODRANTH_PICTURES === 'undefined' ? {} : MODRANTH_PICTURES

export const features: Record<string, FeatureInfo> = Object.fromEntries(modules.map(({ manifest, group, about }) => [manifest.id, { group, about, picture: pictures[manifest.id] ?? null }]))
