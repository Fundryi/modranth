import type { ModuleEntry, ModuleManifest } from './api.ts'
import { addEnglish, defineTexts } from './texts.ts'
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
import packReadyCode from '../../modules/own/pack-ready/index.ts'
import packReadyManifest from '../../modules/own/pack-ready/manifest.json'
import packReadyAbout from '../../modules/own/pack-ready/about.json'
import packReadyCss from '../../modules/own/pack-ready/pack-ready.css'
import updateHistoryCode from '../../modules/own/update-history/index.ts'
import updateHistoryManifest from '../../modules/own/update-history/manifest.json'
import updateHistoryAbout from '../../modules/own/update-history/about.json'
import updateHistoryCss from '../../modules/own/update-history/update-history.css'
import modProblemsCode from '../../modules/own/mod-problems/index.ts'
import modProblemsManifest from '../../modules/own/mod-problems/manifest.json'
import modProblemsAbout from '../../modules/own/mod-problems/about.json'
import modProblemsCss from '../../modules/own/mod-problems/mod-problems.css'
import librariesCode from '../../modules/own/libraries/index.ts'
import librariesManifest from '../../modules/own/libraries/manifest.json'
import librariesAbout from '../../modules/own/libraries/about.json'
import librariesCss from '../../modules/own/libraries/libraries.css'
import crashFinderCode from '../../modules/own/crash-finder/index.ts'
import crashFinderManifest from '../../modules/own/crash-finder/manifest.json'
import crashFinderAbout from '../../modules/own/crash-finder/about.json'
import crashFinderCss from '../../modules/own/crash-finder/crash-finder.css'
import changelogsCode from '../../modules/own/changelogs/index.ts'
import changelogsManifest from '../../modules/own/changelogs/manifest.json'
import changelogsAbout from '../../modules/own/changelogs/about.json'
import changelogsCss from '../../modules/own/changelogs/changelogs.css'
import discoverInstalledCode from '../../modules/own/discover-installed/index.ts'
import discoverInstalledManifest from '../../modules/own/discover-installed/manifest.json'
import discoverInstalledAbout from '../../modules/own/discover-installed/about.json'
import discoverInstalledCss from '../../modules/own/discover-installed/discover-installed.css'
import modNotesCode from '../../modules/own/mod-notes/index.ts'
import modNotesManifest from '../../modules/own/mod-notes/manifest.json'
import modNotesAbout from '../../modules/own/mod-notes/about.json'
import modNotesCss from '../../modules/own/mod-notes/mod-notes.css'
import oldModsCode from '../../modules/own/old-mods/index.ts'
import oldModsManifest from '../../modules/own/old-mods/manifest.json'
import oldModsAbout from '../../modules/own/old-mods/about.json'
import oldModsCss from '../../modules/own/old-mods/old-mods.css'
import pictureViewCode from '../../modules/own/picture-view/index.ts'
import pictureViewManifest from '../../modules/own/picture-view/manifest.json'
import pictureViewAbout from '../../modules/own/picture-view/about.json'
import pictureViewCss from '../../modules/own/picture-view/picture-view.css'
import downloadsFilterCode from '../../modules/own/downloads-filter/index.ts'
import downloadsFilterManifest from '../../modules/own/downloads-filter/manifest.json'
import downloadsFilterAbout from '../../modules/own/downloads-filter/about.json'
import downloadsFilterCss from '../../modules/own/downloads-filter/downloads-filter.css'
import discoverMemoryCode from '../../modules/own/discover-memory/index.ts'
import discoverMemoryManifest from '../../modules/own/discover-memory/manifest.json'
import discoverMemoryAbout from '../../modules/own/discover-memory/about.json'
import discoverMemoryCss from '../../modules/own/discover-memory/discover-memory.css'
import listNumbersCode from '../../modules/own/list-numbers/index.ts'
import listNumbersManifest from '../../modules/own/list-numbers/manifest.json'
import listNumbersAbout from '../../modules/own/list-numbers/about.json'
import listNumbersCss from '../../modules/own/list-numbers/list-numbers.css'
import listFiltersCode from '../../modules/own/list-filters/index.ts'
import listFiltersManifest from '../../modules/own/list-filters/manifest.json'
import listFiltersAbout from '../../modules/own/list-filters/about.json'
import changelogTabCode from '../../modules/own/changelog-tab/index.ts'
import changelogTabManifest from '../../modules/own/changelog-tab/manifest.json'
import changelogTabAbout from '../../modules/own/changelog-tab/about.json'
import changelogTabCss from '../../modules/own/changelog-tab/changelog-tab.css'
import addCollectionCode from '../../modules/own/add-collection/index.ts'
import addCollectionManifest from '../../modules/own/add-collection/manifest.json'
import addCollectionAbout from '../../modules/own/add-collection/about.json'
import addCollectionCss from '../../modules/own/add-collection/add-collection.css'
import compareInstancesCode from '../../modules/own/compare-instances/index.ts'
import compareInstancesManifest from '../../modules/own/compare-instances/manifest.json'
import compareInstancesAbout from '../../modules/own/compare-instances/about.json'
import compareInstancesCss from '../../modules/own/compare-instances/compare-instances.css'
import copyLogsCode from '../../modules/own/copy-logs/index.ts'
import copyLogsManifest from '../../modules/own/copy-logs/manifest.json'
import copyLogsAbout from '../../modules/own/copy-logs/about.json'
import copyLogsCss from '../../modules/own/copy-logs/copy-logs.css'
import libraryCardsCode from '../../modules/own/library-cards/index.ts'
import libraryCardsManifest from '../../modules/own/library-cards/manifest.json'
import libraryCardsAbout from '../../modules/own/library-cards/about.json'
import libraryCardsCss from '../../modules/own/library-cards/library-cards.css'
import unfreezeCode from '../../modules/own/unfreeze/index.ts'
import unfreezeManifest from '../../modules/own/unfreeze/manifest.json'
import unfreezeAbout from '../../modules/own/unfreeze/about.json'
import unfreezeCss from '../../modules/own/unfreeze/unfreeze.css'
import instanceAccountCode from '../../modules/own/instance-account/index.ts'
import instanceAccountManifest from '../../modules/own/instance-account/manifest.json'
import instanceAccountAbout from '../../modules/own/instance-account/about.json'
import instanceAccountCss from '../../modules/own/instance-account/instance-account.css'
import offlineAccountsCode from '../../modules/own/offline-accounts/index.ts'
import offlineAccountsManifest from '../../modules/own/offline-accounts/manifest.json'
import offlineAccountsAbout from '../../modules/own/offline-accounts/about.json'
import secondCopyCode from '../../modules/own/second-copy/index.ts'
import secondCopyManifest from '../../modules/own/second-copy/manifest.json'
import secondCopyAbout from '../../modules/own/second-copy/about.json'
import secondCopyCss from '../../modules/own/second-copy/second-copy.css'
import instanceBinCode from '../../modules/own/instance-bin/index.ts'
import instanceBinManifest from '../../modules/own/instance-bin/manifest.json'
import instanceBinAbout from '../../modules/own/instance-bin/about.json'
import instanceBinCss from '../../modules/own/instance-bin/instance-bin.css'
import neededModsCode from '../../modules/own/needed-mods/index.ts'
import neededModsManifest from '../../modules/own/needed-mods/manifest.json'
import neededModsAbout from '../../modules/own/needed-mods/about.json'
import neededModsCss from '../../modules/own/needed-mods/needed-mods.css'
import worldToolsCode from '../../modules/own/world-tools/index.ts'
import worldToolsManifest from '../../modules/own/world-tools/manifest.json'
import worldToolsAbout from '../../modules/own/world-tools/about.json'
import worldToolsCss from '../../modules/own/world-tools/world-tools.css'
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
import crashReasonCode from '../../modules/own/crash-reason/index.ts'
import crashReasonManifest from '../../modules/own/crash-reason/manifest.json'
import crashReasonAbout from '../../modules/own/crash-reason/about.json'
import crashReasonCss from '../../modules/own/crash-reason/crash-reason.css'
import worldBackupsCode from '../../modules/own/world-backups/index.ts'
import worldBackupsManifest from '../../modules/own/world-backups/manifest.json'
import worldBackupsAbout from '../../modules/own/world-backups/about.json'
import worldBackupsCss from '../../modules/own/world-backups/world-backups.css'
import makeFasterCode from '../../modules/own/make-faster/index.ts'
import makeFasterManifest from '../../modules/own/make-faster/manifest.json'
import makeFasterAbout from '../../modules/own/make-faster/about.json'
import makeFasterCss from '../../modules/own/make-faster/make-faster.css'
import packContentCode from '../../modules/own/pack-content/index.ts'
import packContentManifest from '../../modules/own/pack-content/manifest.json'
import packContentAbout from '../../modules/own/pack-content/about.json'
import packContentCss from '../../modules/own/pack-content/pack-content.css'
import keepSettingsCode from '../../modules/own/keep-settings/index.ts'
import keepSettingsManifest from '../../modules/own/keep-settings/manifest.json'
import keepSettingsAbout from '../../modules/own/keep-settings/about.json'
import keepSettingsCss from '../../modules/own/keep-settings/keep-settings.css'
import findByModCode from '../../modules/own/find-by-mod/index.ts'
import findByModManifest from '../../modules/own/find-by-mod/manifest.json'
import findByModAbout from '../../modules/own/find-by-mod/about.json'
import findByModCss from '../../modules/own/find-by-mod/find-by-mod.css'
import severalAtOnceCode from '../../modules/own/several-at-once/index.ts'
import severalAtOnceManifest from '../../modules/own/several-at-once/manifest.json'
import severalAtOnceAbout from '../../modules/own/several-at-once/about.json'
import severalAtOnceCss from '../../modules/own/several-at-once/several-at-once.css'
import javaHelpCode from '../../modules/own/java-help/index.ts'
import javaHelpManifest from '../../modules/own/java-help/manifest.json'
import javaHelpAbout from '../../modules/own/java-help/about.json'
import javaHelpCss from '../../modules/own/java-help/java-help.css'
import packOrderCode from '../../modules/own/pack-order/index.ts'
import packOrderManifest from '../../modules/own/pack-order/manifest.json'
import packOrderAbout from '../../modules/own/pack-order/about.json'
import packOrderCss from '../../modules/own/pack-order/pack-order.css'
import modSettingsCode from '../../modules/own/mod-settings/index.ts'
import modSettingsManifest from '../../modules/own/mod-settings/manifest.json'
import modSettingsAbout from '../../modules/own/mod-settings/about.json'
import appSizeCode from '../../modules/own/app-size/index.ts'
import appSizeManifest from '../../modules/own/app-size/manifest.json'
import appSizeAbout from '../../modules/own/app-size/about.json'
import appSizeCss from '../../modules/own/app-size/app-size.css'
import gameReadyCode from '../../modules/own/game-ready/index.ts'
import gameReadyManifest from '../../modules/own/game-ready/manifest.json'
import gameReadyAbout from '../../modules/own/game-ready/about.json'
import gameReadyCss from '../../modules/own/game-ready/game-ready.css'
import betterExportCode from '../../modules/own/better-export/index.ts'
import betterExportManifest from '../../modules/own/better-export/manifest.json'
import betterExportAbout from '../../modules/own/better-export/about.json'
import betterExportCss from '../../modules/own/better-export/better-export.css'
import smootherPagesCode from '../../modules/own/smoother-pages/index.ts'
import smootherPagesManifest from '../../modules/own/smoother-pages/manifest.json'
import smootherPagesAbout from '../../modules/own/smoother-pages/about.json'
import quietBackgroundCode from '../../modules/own/quiet-background/index.ts'
import quietBackgroundManifest from '../../modules/own/quiet-background/manifest.json'
import quietBackgroundAbout from '../../modules/own/quiet-background/about.json'
import fasterPagesCode from '../../modules/own/faster-pages/index.ts'
import fasterPagesManifest from '../../modules/own/faster-pages/manifest.json'
import fasterPagesAbout from '../../modules/own/faster-pages/about.json'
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
  about: { readonly title: string; readonly short: string; readonly what: string; readonly where: string; readonly network?: string; readonly words: string; login: boolean }
  picture: string | null
}

interface AboutFile {
  short: string
  what: string
  where: string
  network: string | null
  login: boolean
  words: string
}

export interface FeatureGroup {
  id: string
  major: boolean
  features: string[]
}

export const modules: Array<ModuleEntry & { about: AboutFile }> = [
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
  { about: packReadyAbout, manifest: packReadyManifest as ModuleManifest, code: packReadyCode, stylesheets: { 'pack-ready.css': packReadyCss } },
  { about: updateHistoryAbout, manifest: updateHistoryManifest as ModuleManifest, code: updateHistoryCode, stylesheets: { 'update-history.css': updateHistoryCss } },
  { about: modProblemsAbout, manifest: modProblemsManifest as ModuleManifest, code: modProblemsCode, stylesheets: { 'mod-problems.css': modProblemsCss } },
  { about: librariesAbout, manifest: librariesManifest as ModuleManifest, code: librariesCode, stylesheets: { 'libraries.css': librariesCss } },
  { about: crashFinderAbout, manifest: crashFinderManifest as ModuleManifest, code: crashFinderCode, stylesheets: { 'crash-finder.css': crashFinderCss } },
  { about: changelogsAbout, manifest: changelogsManifest as ModuleManifest, code: changelogsCode, stylesheets: { 'changelogs.css': changelogsCss } },
  { about: discoverInstalledAbout, manifest: discoverInstalledManifest as ModuleManifest, code: discoverInstalledCode, stylesheets: { 'discover-installed.css': discoverInstalledCss } },
  { about: modNotesAbout, manifest: modNotesManifest as ModuleManifest, code: modNotesCode, stylesheets: { 'mod-notes.css': modNotesCss } },
  { about: oldModsAbout, manifest: oldModsManifest as ModuleManifest, code: oldModsCode, stylesheets: { 'old-mods.css': oldModsCss } },
  { about: pictureViewAbout, manifest: pictureViewManifest as ModuleManifest, code: pictureViewCode, stylesheets: { 'picture-view.css': pictureViewCss } },
  { about: downloadsFilterAbout, manifest: downloadsFilterManifest as ModuleManifest, code: downloadsFilterCode, stylesheets: { 'downloads-filter.css': downloadsFilterCss } },
  { about: discoverMemoryAbout, manifest: discoverMemoryManifest as ModuleManifest, code: discoverMemoryCode, stylesheets: { 'discover-memory.css': discoverMemoryCss } },
  { about: listNumbersAbout, manifest: listNumbersManifest as ModuleManifest, code: listNumbersCode, stylesheets: { 'list-numbers.css': listNumbersCss } },
  { about: listFiltersAbout, manifest: listFiltersManifest as ModuleManifest, code: listFiltersCode, stylesheets: {} },
  { about: changelogTabAbout, manifest: changelogTabManifest as ModuleManifest, code: changelogTabCode, stylesheets: { 'changelog-tab.css': changelogTabCss } },
  { about: addCollectionAbout, manifest: addCollectionManifest as ModuleManifest, code: addCollectionCode, stylesheets: { 'add-collection.css': addCollectionCss } },
  { about: compareInstancesAbout, manifest: compareInstancesManifest as ModuleManifest, code: compareInstancesCode, stylesheets: { 'compare-instances.css': compareInstancesCss } },
  { about: copyLogsAbout, manifest: copyLogsManifest as ModuleManifest, code: copyLogsCode, stylesheets: { 'copy-logs.css': copyLogsCss } },
  { about: libraryCardsAbout, manifest: libraryCardsManifest as ModuleManifest, code: libraryCardsCode, stylesheets: { 'library-cards.css': libraryCardsCss } },
  { about: unfreezeAbout, manifest: unfreezeManifest as ModuleManifest, code: unfreezeCode, stylesheets: { 'unfreeze.css': unfreezeCss } },
  { about: instanceAccountAbout, manifest: instanceAccountManifest as ModuleManifest, code: instanceAccountCode, stylesheets: { 'instance-account.css': instanceAccountCss } },
  { about: offlineAccountsAbout, manifest: offlineAccountsManifest as ModuleManifest, code: offlineAccountsCode, stylesheets: {} },
  { about: secondCopyAbout, manifest: secondCopyManifest as ModuleManifest, code: secondCopyCode, stylesheets: { 'second-copy.css': secondCopyCss } },
  { about: instanceBinAbout, manifest: instanceBinManifest as ModuleManifest, code: instanceBinCode, stylesheets: { 'instance-bin.css': instanceBinCss } },
  { about: neededModsAbout, manifest: neededModsManifest as ModuleManifest, code: neededModsCode, stylesheets: { 'needed-mods.css': neededModsCss } },
  { about: worldToolsAbout, manifest: worldToolsManifest as ModuleManifest, code: worldToolsCode, stylesheets: { 'world-tools.css': worldToolsCss } },
  { about: crashReasonAbout, manifest: crashReasonManifest as ModuleManifest, code: crashReasonCode, stylesheets: { 'crash-reason.css': crashReasonCss } },
  { about: worldBackupsAbout, manifest: worldBackupsManifest as ModuleManifest, code: worldBackupsCode, stylesheets: { 'world-backups.css': worldBackupsCss } },
  { about: makeFasterAbout, manifest: makeFasterManifest as ModuleManifest, code: makeFasterCode, stylesheets: { 'make-faster.css': makeFasterCss } },
  { about: packContentAbout, manifest: packContentManifest as ModuleManifest, code: packContentCode, stylesheets: { 'pack-content.css': packContentCss } },
  { about: keepSettingsAbout, manifest: keepSettingsManifest as ModuleManifest, code: keepSettingsCode, stylesheets: { 'keep-settings.css': keepSettingsCss } },
  { about: findByModAbout, manifest: findByModManifest as ModuleManifest, code: findByModCode, stylesheets: { 'find-by-mod.css': findByModCss } },
  { about: severalAtOnceAbout, manifest: severalAtOnceManifest as ModuleManifest, code: severalAtOnceCode, stylesheets: { 'several-at-once.css': severalAtOnceCss } },
  { about: javaHelpAbout, manifest: javaHelpManifest as ModuleManifest, code: javaHelpCode, stylesheets: { 'java-help.css': javaHelpCss } },
  { about: packOrderAbout, manifest: packOrderManifest as ModuleManifest, code: packOrderCode, stylesheets: { 'pack-order.css': packOrderCss } },
  { about: modSettingsAbout, manifest: modSettingsManifest as ModuleManifest, code: modSettingsCode, stylesheets: {} },
  { about: appSizeAbout, manifest: appSizeManifest as ModuleManifest, code: appSizeCode, stylesheets: { 'app-size.css': appSizeCss } },
  { about: gameReadyAbout, manifest: gameReadyManifest as ModuleManifest, code: gameReadyCode, stylesheets: { 'game-ready.css': gameReadyCss } },
  { about: betterExportAbout, manifest: betterExportManifest as ModuleManifest, code: betterExportCode, stylesheets: { 'better-export.css': betterExportCss } },
  { about: fasterPagesAbout, manifest: fasterPagesManifest as ModuleManifest, code: fasterPagesCode, stylesheets: {} },
  { about: smootherPagesAbout, manifest: smootherPagesManifest as ModuleManifest, code: smootherPagesCode, stylesheets: {} },
  { about: quietBackgroundAbout, manifest: quietBackgroundManifest as ModuleManifest, code: quietBackgroundCode, stylesheets: {} },
  { about: linksAbout, manifest: linksManifest as ModuleManifest, code: linksCode, stylesheets: { 'links.css': linksCss } },
  { about: actionsAbout, manifest: actionsManifest as ModuleManifest, code: actionsCode, stylesheets: { 'quick-actions.css': actionsCss } },
  { about: layoutAbout, manifest: layoutManifest as ModuleManifest, code: layoutCode, stylesheets: { 'sidebar-layout.css': layoutCss } },
  { about: snowAbout, manifest: snowManifest as ModuleManifest, code: snowCode, stylesheets: {} },
]

const ORDER: Array<FeatureGroup & { title: string }> = [
  { id: 'ads', title: 'Ads and offers', major: true, features: ['ads', 'plus-upsell', 'hosting-promo', 'nags', 'news'] },
  { id: 'look', title: 'Look', major: true, features: ['themes', 'gallery-background', 'app-size'] },
  { id: 'speed', title: 'Speed', major: false, features: ['faster-pages', 'smoother-pages', 'quiet-background'] },
  { id: 'project', title: 'Project pages', major: false, features: ['dependencies', 'project-cards', 'activity', 'changelog-tab', 'version-links', 'pack-content', 'sidebar-layout'] },
  { id: 'mods', title: 'Your mods', major: false, features: ['version-check', 'mod-problems', 'update-history', 'changelogs', 'libraries', 'crash-finder', 'list-numbers', 'list-filters', 'mod-notes', 'mod-settings', 'old-mods', 'unfreeze', 'needed-mods'] },
  { id: 'instances', title: 'Your instances', major: false, features: ['world-backups', 'world-tools', 'instance-bin', 'second-copy', 'instance-account', 'pack-ready', 'keep-settings', 'find-by-mod', 'compare-instances', 'add-collection', 'copy-logs', 'library-cards', 'better-export'] },
  { id: 'game', title: 'Minecraft itself', major: false, features: ['crash-reason', 'make-faster', 'java-help', 'pack-order', 'game-ready'] },
  { id: 'discover', title: 'Discover', major: false, features: ['picture-view', 'downloads-filter', 'discover-memory', 'discover-installed', 'several-at-once'] },
  { id: 'account', title: 'Your account', major: false, features: ['offline-accounts', 'notifications', 'quick-actions'] },
  { id: 'extras', title: 'Extras', major: false, features: ['quick-search', 'snow'] },
]

const unlisted = modules.map((m) => m.manifest.id).filter((id) => !ORDER.some((g) => g.features.includes(id)))

export const groups: FeatureGroup[] = ORDER.map((g) => (g.id === 'extras' ? { ...g, features: [...g.features, ...unlisted] } : g))

export const pictures = typeof MODRANTH_PICTURES === 'undefined' ? {} : MODRANTH_PICTURES

addEnglish('group', Object.fromEntries(ORDER.map(({ id, title }) => [id, title])))
for (const { manifest } of modules) {
  for (const option of manifest.options ?? []) {
    addEnglish(`${manifest.id}.option.${option.id}`, { title: option.title, ...Object.fromEntries(option.kind === 'choice' ? option.choices.filter(({ swatches }) => !swatches).map(({ value, label }) => [`choice.${value}`, label]) : []) })
  }
}

function aboutTexts({ manifest, about: { login, network, ...rest } }: (typeof modules)[number]): FeatureInfo['about'] {
  const texts = defineTexts(`${manifest.id}.about`, { title: manifest.title, ...rest, ...(network ? { network } : {}) })
  return Object.assign(texts, { login })
}

export const features: Record<string, FeatureInfo> = Object.fromEntries(modules.map((module) => [module.manifest.id, { about: aboutTexts(module), picture: pictures[module.manifest.id] ?? null }]))
