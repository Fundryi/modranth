# Source register

One row per source a finding or decision rests on. Reports cite the id.

Grades: A = primary (upstream source code, vendor documentation), C = first-hand measurement of ours, S = second-hand (blog, forum, third-party readme).
Status: unverified, verified, wrong. A wrong row stays, marked.

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|

## 01-extras-features.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| E1 | modrinth-extras:LICENSE:1@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | AGPL-3.0 | verified |
| E2 | modrinth-extras:wxt.config.ts:44-61@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | WXT, Vue module, permissions | verified |
| E3 | modrinth-extras:docs/ARCHITECTURE.md:17-40@1d4b0994; AGENTS.md | Docs | A | 2026-12-19 | 2026-12-21 | Structure, worlds, helpers, packages | verified |
| E4 | modrinth-extras:src/entrypoints/content.ts:28-160@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Main content script, injection list, navigation | verified |
| E5 | modrinth-extras:src/entrypoints/modrinth-bridge.content.ts:1-158@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Nuxt `__vue_app__` bridge, hydration | verified |
| E6 | modrinth-extras:src/content/injection.ts:26,46,122@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | createExtensionApp, createInjection, createDynamicInjection | verified |
| E7 | modrinth-extras:src/core/settings.ts:37-106,161-163@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Settings schema, defaults, storage keys | verified |
| E8 | modrinth-extras:src/api/client.ts:20-24,58-86@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Auth from cookie, API client | verified |
| E9 | modrinth-extras:src/entrypoints/background.ts:47-48,78-220@1d4b0994; src/entrypoints/popup/App.vue | Code | A | 2026-12-19 | 2026-12-21 | Polling, message handlers, popup views | verified |
| E10 | modrinth-extras:src/core/telemetry.ts:9-16@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | PostHog telemetry | verified |
| E11 | modrinth-extras:src/core/i18n/i18n.ts:6-26@1d4b0994; src/locales/ | Code | A | 2026-12-19 | 2026-12-21 | vue-i18n, 17 locales | verified |
| E12 | modrinth-extras:src/content/page.ts:25-76@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Website sidebar selectors, ordering | verified |
| E13 | modrinth-extras:src/content/injections/header.ts:8-72@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Notifications bell, quick search, header hat anchors | verified |
| E14 | modrinth-extras:src/content/injections/project.ts:40-237@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Project page anchors | verified |
| E15 | modrinth-extras:src/content/injections/sidebar.ts:35-120@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Sidebar cards | verified |
| E16 | modrinth-extras:src/content/injections/site.ts:26-154@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Site-wide injections | verified |
| E17 | modrinth-extras:src/content/injections/search.ts:10-60@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Search card anchors | verified |
| E18 | modrinth-extras:src/content/injections/settings.ts:7-18@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Theme picker anchor | verified |
| E19 | modrinth-extras:src/content/injections/collection.ts:11-30@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Collection page anchor | verified |
| E20 | modrinth-extras:src/features/accent-color/apply.ts:95-101; images.ts:147-179@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Accent variables, image recolouring | verified |
| E21 | modrinth-extras:src/features/themes/themes.ts:13,47,197-251; website-theme.ts:16-36; library.ts:19-22@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Themes | verified |
| E22 | modrinth-extras:src/features/activity/releases.ts:15-27@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Activity counts | verified |
| E23 | modrinth-extras:src/features/collection-download/collection.ts:63-100; resolve.ts:30-172; export.ts:28-75; loader-versions.ts:15,45@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Collection export | verified |
| E24 | modrinth-extras:src/features/creator/analytics.ts:36-89; revenue.ts:17-27@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Creator stats | verified |
| E25 | modrinth-extras:src/features/curseforge/; src/entrypoints/curseforge.content.ts:27; src/background/curseforge-scripts.ts:9-80@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | CurseForge button | verified |
| E26 | modrinth-extras:src/features/decompilers/urls.ts:2-7; compare.ts:48; links.ts:11@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Decompile and compare links | verified |
| E27 | modrinth-extras:src/features/dependencies/graph.ts:54-142; useForceGraph.ts:59@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Dependency tree | verified |
| E28 | modrinth-extras:src/features/hosting/servers.ts:34-87; live.ts:34-90@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Hosting popup | verified |
| E29 | modrinth-extras:src/features/notifications/notifications.ts:59-146; store.ts:16-32; src/background/notifications.ts:58-81; badge.ts:20-30@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Notifications | verified |
| E30 | modrinth-extras:src/features/platforms/matching.ts:28-90; src/background/external/platforms/curseforge.ts:19, hangar.ts:10, spigot.ts:21-28, smithed.ts:11@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Platform matching and hosts | verified |
| E31 | modrinth-extras:src/features/prompts/state.ts:10-30@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Prompts | verified |
| E32 | modrinth-extras:src/features/quick-actions/version.ts:29; download.ts:5-8; follow.ts:10-34; collection.ts:10-43; profiles.ts:9-11@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Quick actions | verified |
| E33 | modrinth-extras:src/features/repository/links.ts:21-53; src/background/external/repositories/*.ts@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Repository stats hosts | verified |
| E34 | modrinth-extras:src/features/review-estimate/estimate.ts:32-41@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Review estimate | verified |
| E35 | modrinth-extras:src/features/reviews/; src/background/external/moddex.ts:15; platforms/curseforge.ts:157@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Reviews sources | verified |
| E36 | modrinth-extras:src/features/search/recent-searches.ts:14-17; src/components/header/QuickSearch.vue:627,676-693@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Quick search | verified |
| E37 | modrinth-extras:src/features/sidebar-layout/cards.ts:4-18; drag.ts:102-113; editing.ts:10-54@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Sidebar layout | verified |
| E38 | modrinth-extras:src/features/snow/toggle.ts:3-10; jingle.ts:9; snowfall.ts@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Snow | verified |
| E39 | modrinth-extras:src/features/tour/state.ts:3-7@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Tour flags | verified |
| E40 | modrinth-extras:src/features/translation/translator.ts:38-41,87@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Chrome on-device translation | verified |
| E41 | modrinth-extras:src/features/update-notice/state.ts:4-29@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Update notice | verified |
| E42 | modrinth-extras:src/features/wrapped/stats.ts:66,99; twin.ts:93; music.ts:23@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Wrapped | verified |
| E43 | modrinth-extras:src/features/account/account.ts:12-37@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Account cache | verified |
| E44 | modrinth-extras:src/background/external/discord.ts:11; modgrade.ts:1-29@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Discord and Modgrade hosts | verified |
| E45 | modrinth-extras:src/components/sidebar/ToolsSidebar.vue:116-151@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Tools card commands | verified |
| E46 | modrinth-extras:src/components/sidebar/ModpacksSidebar.vue:78-79@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Modpacks card | verified |
| E47 | modrinth-extras:src/components/project/GalleryBackground.vue:40-44; MonetizationBadge.vue:43-47@1d4b0994 | Code | A | 2026-12-19 | 2026-12-21 | Gallery background, monetization | verified |
| E48 | modrinth/code:apps/app/tauri.conf.json:104-112@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App CSP connect-src, img-src | verified |
| E49 | modrinth/code:apps/app/capabilities/plugins.json:23-63@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | HTTP plugin scope | verified |
| E50 | modrinth/code:apps/app/capabilities/ads.json:1-9@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | Ads webview capability | verified |
| E51 | modrinth/code:apps/app-frontend/src/routes.js:9-161@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App routes | verified |
| E52 | modrinth/code:apps/app-frontend/src/pages/project/Index.vue:3-57,656-664@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | Teleported sidebar, sidebar components, Follow entry disabled ("Coming soon") | verified |
| E53 | modrinth/code:apps/app-frontend/src/composables/use-theme.ts:4-5,104-106@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App themes, root classes | verified |
| E54 | modrinth/code:apps/app-frontend/src/features/browse/pages/BrowsePage.vue:50-73; use-app-browse-manager.ts:4-23@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App browse and install | verified |
| E55 | modrinth/code:apps/app-frontend/src/App.vue:310-315,396,1440-1444,2033; app/shell/title-bar/action-bar.vue:5-13@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App API client, live notifications, title-bar download button, loader manifest | verified |
| E56 | modrinth/code:apps/app-frontend/src/pages/project/Version.vue:12,207-222@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App dependency list | verified |
| E57 | modrinth/code:apps/app-frontend/src/pages/User.vue:107,216,305@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | App lists collections | verified |
| E58 | modrinth/code:apps/app-frontend/src/main.js:19,46@1fad8eee | Code | A | 2026-12-21 | 2026-12-21 | Plain Vue app on `#app` | verified |
| E59 | modrinth/code:apps/app-frontend/LICENSE:1; packages/ui/LICENSE:1@1fad8eee | Licence | A | 2026-12-21 | 2026-12-21 | GPL-3.0 | verified |
| E60 | modrinth/code:COPYING.md@1fad8eee | Docs | A | 2026-12-21 | 2026-12-21 | Branding prohibited | verified |
| E61 | modrinth-extras:README.md features section@1d4b0994 | Docs | A | 2026-12-19 | 2026-12-21 | Feature descriptions | verified |
| E62 | modrinth-extras:src/ search for ad terms; src/entrypoints/popup/components/DonateCard.vue:60@1d4b0994 | Code | C | 2026-12-19 | 2026-12-21 | No ad handling in the extension | verified |

## 02-app-architecture.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| A1 | modrinth/code:apps/app/Cargo.toml:33-54,62-63,85-93@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Tauri features, plugin deps (`tauri-plugin-updater` unconditional for all targets), cargo features | verified |
| A2 | modrinth/code:apps/app/tauri.conf.json:3-8,52-70,71-115@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | frontendDist, deep-link scheme, withGlobalTauri, window config, CSP, asset scope | verified |
| A3 | modrinth/code:apps/app-frontend/vite.config.ts:90-104@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | minify, sourcemap, targets, no custom file names | verified |
| A4 | modrinth/code:Cargo.toml:252-265,302,362-369@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | pinned Tauri and plugin versions, git patch rev | verified |
| A5 | modrinth/code:Cargo.lock (tauri 13835, tauri-codegen 13908, wry 17713, tao 13760, webview2-com 16941, webkit2gtk 16870)@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | resolved versions, brotli in codegen | verified |
| A6 | modrinth/code:apps/app/src/main.rs:25-121,125-362,464-508@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | commands, plugins, setup, deep links, asset scope at runtime, platform branches | verified |
| A7 | modrinth/code:apps/app/build.rs:8-25,513@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | codegen, inlined plugins, default permissions | verified |
| A8 | modrinth/code:apps/app/capabilities/{core,plugins,ads,updater}.json@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | capabilities and scopes | verified |
| A9 | modrinth/code:apps/app/build.rs:11-512 (command lists; settings 341, utils 403, ads 425)@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | command names per plugin | verified |
| A10 | modrinth/code:apps/app-frontend/package.json:6-70@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | frontend deps and build script | verified |
| A11 | modrinth/code:pnpm-lock.yaml:290,347,353,378,402@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | resolved Vue 3.5.47, Vite 8.0.3, vue-router 5.6.1, api 2.10.1 | verified |
| A12 | modrinth/code:apps/app-frontend/index.html:1-17@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | entry HTML, mount point, remote tally script | verified |
| A13 | modrinth/code:apps/app-frontend/src/main.js:1-50@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | app setup, DEV-only tooling | verified |
| A14 | modrinth/code:apps/app/tauri.macos.conf.json:1-24@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | macOS window config | verified |
| A15 | modrinth/code:apps/app-frontend/src/routes.js:1-169@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | router history, routes, lazy chunks | verified |
| A16 | modrinth/code:apps/app-frontend/src/App.vue:372,519-545,583-601,741-797,991,1350-1356,1965-1989@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | settings load, flags menu, context menu, i18n ids, events | verified |
| A17 | modrinth/code:apps/app-frontend/src/helpers/settings.ts:135-144@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | settings invoke strings | verified |
| A18 | modrinth/code:packages/app-lib/src/state/settings.rs:11-124,132-158,226-233,469-500@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | settings struct, FeatureFlag enum, table, theme enum | verified |
| A19 | modrinth/code:apps/app-frontend/src/composables/use-app-settings.ts:3-74@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | frontend flag defaults, settings store | verified |
| A20 | modrinth/code:apps/app-frontend/src/features/settings/app-settings-modal/index.vue:282-315,330-365@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | developer mode 6-click toggle | verified |
| A21 | modrinth/code:apps/app-frontend/src/features/settings/display/feature-flag-settings.vue:14-45@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | flag UI saves through settings_set | verified |
| A22 | modrinth/code:packages/app-lib/src/state/dirs.rs:30-62,229-230 and state/db.rs:20@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | settings dir, THESEUS_CONFIG_DIR, app.db | verified |
| A22b | modrinth/code:apps/app-frontend/src/composables/use-theme.ts:21-106 and other localStorage users@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | theme classes, localStorage keys | verified |
| A23 | modrinth/code:packages/app-lib/migrations/20240711194701_init.sql:1 and 20241222013857_feature-flags.sql:2@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | settings table and feature_flags column | verified |
| A24 | modrinth/code:apps/app/src/api/utils.rs:226-270@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | argv[1] opening command, handle_command | verified |
| A24c | modrinth/code:packages/app-lib/src (env::var_os and env! sites: state/db_backup.rs:174, logger.rs:20-36, api/pack/import/mod.rs:294-329, state/cache.rs, state/mr_auth.rs)@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | runtime env vars vs compile-time URLs | verified |
| A25 | modrinth/code:packages/app-lib/src/event/mod.rs:26-84 and apps/app-frontend/src/providers/setup/app-events.ts:42-64@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | single postcard event channel | verified |
| A26 | modrinth/code:apps/app/App.entitlements:5-11 and apps/app/src/macos/menu.rs:85@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | macOS entitlements, menu events | verified |
| A27 | modrinth/code:apps/app/src/api/ads.rs:43-58,503-584,723-726@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads child webview, init script, URL on Windows and macOS, empty Linux stub | verified |
| A28 | modrinth/code:apps/app/src/api/auth.rs:100-121@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | signin window | verified |
| A29 | modrinth/code:apps/app/tauri-release.conf.json:23-30@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | release capabilities and updater feature | verified |
| A30 | modrinth/code:apps/app-frontend/src/config.ts:1-22@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | build-time MODRINTH_* URLs in the frontend | verified |
| A31 | modrinth/code:apps/app-frontend/src/**/*.vue and packages/ui/src/**/*.vue (counted scoped styles, data-* attributes, named components)@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | anchor kinds and counts | verified |
| A32 | modrinth/code:apps/app/tauri.linux.conf.json:2@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Linux binary name | verified |
| A33 | modrinth/code:apps/app/src/api/ads.rs:22-23,46-49,136-175,503-504,723-726 and api/mod.rs:25-28@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | per-OS ads webview handling; no ads webview on Linux | verified |
| A34 | tauri-apps/tauri:crates/tauri-codegen/src/embedded_assets.rs:166-199, crates/tauri-utils/src/html.rs:147-158, crates/tauri/src/manager/mod.rs:127-157@5dc4023a | source | A | 2026-12-21 | 2026-12-21 | every JS asset hashed into `script-src`; runtime nonce for external scripts and styles. Read at a revision newer than the one the app pins. | verified |
| A35 | This repo, `docs/recon/06-installed-build.md` (rows L5, L6, L11) | own report | C | 2026-12-21 | 2026-12-21 | `__name` values and script hash count in the 0.25.0 bundle | verified |

## 03-ads.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| D1 | modrinth/code@1fad8eee:apps/app/src/api/ads.rs:1-1070 | Source code | A | 2026-12-21 | 2026-12-21 | Ads plugin, state, webview creation, UA, URL, commands, loops, Linux stub | verified |
| D2 | modrinth/code@1fad8eee:apps/app/src/api/ads.rs:43,538-579 | Source code | A | 2026-12-21 | 2026-12-21 | Ad URL, child webview, init script | verified |
| D3 | modrinth/code@1fad8eee:apps/app/src/main.rs:346; apps/app/src/api/mod.rs:24-28 | Source code | A | 2026-12-21 | 2026-12-21 | Plugin registration, per-platform modules | verified |
| D4 | modrinth/code@1fad8eee:apps/app/build.rs:425-447 | Source code | A | 2026-12-21 | 2026-12-21 | Command list and permission | verified |
| D5 | modrinth/code@1fad8eee:apps/app/capabilities/ads.json:1-10; capabilities/plugins.json:114; tauri.conf.json:103-106 | Config | A | 2026-12-21 | 2026-12-21 | Remote capability, main webview permission, CSP | verified |
| D6 | modrinth/code@1fad8eee:apps/app/src/api/ads-consent/{bridge,cmp,controller,debug-state,index,media,state,styles}.js | Source code | A | 2026-12-21 | 2026-12-21 | Injected script: muting, clicks, consent, fill detection | verified |
| D7 | modrinth/code@1fad8eee:apps/app/src/api/ads_occlusion_windows.rs:11-191 | Source code | A | 2026-12-21 | 2026-12-21 | Windows occlusion | verified |
| D8 | modrinth/code@1fad8eee:apps/app/src/api/ads_occlusion_macos.rs:18-236 | Source code | A | 2026-12-21 | 2026-12-21 | macOS occlusion | verified |
| D9 | modrinth/code@1fad8eee:apps/app-frontend/src/helpers/ads.js:1-62 | Source code | A | 2026-12-21 | 2026-12-21 | Frontend command wrappers | verified |
| D10 | modrinth/code@1fad8eee:apps/app-frontend/src/App.vue:223-240,254-260,343-383,529,658-701,1335-1343,1402-1417,2254 | Source code | A | 2026-12-21 | 2026-12-21 | Show conditions, holds, consent popup, watcher | verified |
| D11 | modrinth/code@1fad8eee:apps/app-frontend/src/{providers/setup/image-viewer-editor.ts:8-18, components/ui/SurveyPopup.vue:99-131, components/ui/modal/ModalWrapper.vue:25-29, components/ui/download-manager/download-manager-panel.vue:37,111, features/settings/account/privacy-settings.vue:19,78,124, features/settings/system/troubleshooting-settings.vue:35,187-215,279-307} | Source code | A | 2026-12-21 | 2026-12-21 | Other ad callers and ad-dependent UI; Troubleshooting ad section disabled, not hidden | verified |
| D12 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/index.vue:18-45,95,115,145,155-160 | Source code | A | 2026-12-21 | 2026-12-21 | Sidebar slot and paddings | verified |
| D13 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/promotion.vue:1-104 | Source code | A | 2026-12-21 | 2026-12-21 | House ad, upgrade link, positioning calls | verified |
| D14 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/sidebar-size.ts:5-33 | Source code | A | 2026-12-21 | 2026-12-21 | Sidebar width and ad size | verified |
| D15 | modrinth/code@1fad8eee:packages/ui/src/providers/page-context.ts:8-9; packages/ui/src/providers/modal-behavior.ts:7-8 | Source code | A | 2026-12-21 | 2026-12-21 | Shared context and modal hooks | verified |
| D16 | modrinth/code@1fad8eee:apps/app/src/api/auth.rs:100 | Source code | A | 2026-12-21 | 2026-12-21 | Sign-in uses its own window | verified |
| D17 | modrinth/code@1fad8eee:packages/app-lib/src/state/settings.rs:61 | Source code | A | 2026-12-21 | 2026-12-21 | `personalized_ads` setting | verified |
| D18 | modrinth/code@1fad8eee:packages/app-lib/src/event/mod.rs:93-99,133 | Source code | A | 2026-12-21 | 2026-12-21 | Main-window lookup, `AdsConsentRequired` event | verified |
| D19 | modrinth/code@1fad8eee:apps/app-frontend/src/helpers/user-campaigns.ts:3-10 | Source code | A | 2026-12-21 | 2026-12-21 | Plus detection by badge bit | verified |
| D20 | modrinth/code@1fad8eee:apps/frontend/src/public/promo-frame.html:1-108 | Source code | A | 2026-12-21 | 2026-12-21 | Third-party ad scripts and slot ids (older page, guess) | verified |
| D21 | tauri-apps/tauri `crates/tauri-runtime-wry/src/lib.rs:4706-4727`, `crates/tauri/src/manager/webview.rs:534-545`@7cc68e74; modrinth/code@1fad8eee:apps/app/src (search: no `data_directory`) | Source code | A | pinned rev | 2026-12-21 | web context keyed by data directory; `main` and `ads-window` share one WebView2 profile | verified |
| D22 | This repo, `docs/recon/08-start-hook.md` (rows H8, H9) | own report | C | 2026-12-21 | 2026-12-21 | `invoke` frozen; IPC via `fetch`, `Tauri-Response: ok`, `postMessage` fallback after a rejection | verified |

## 04-injection-methods.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| M1 | modrinth/code `apps/app/tauri.conf.json:6-110`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | frontendDist/devUrl, identifier, withGlobalTauri false, CSP, asset scope, capabilities | verified |
| M2 | modrinth/code `apps/app/Cargo.toml:52-54,85-93`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | tauri features devtools, macos-private-api; custom-protocol default | verified |
| M3 | modrinth/code `apps/app/App.entitlements:5-8`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | disable-library-validation, allow-dyld-environment-variables | verified |
| M4 | modrinth/code `apps/app/tauri-release.conf.json:3-36`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Windows signCommand, updater pubkey/endpoint, quiet install mode | verified |
| M5 | modrinth/code `.github/workflows/theseus-build.yml:183-248`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | jsign/DigiCert signing, Apple signing+notarisation creds, AppImage/deb/rpm | verified |
| M6 | modrinth/code `apps/app/src/api/ads.rs:43,553-571`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads child webview, AD_LINK on modrinth.com, init script | verified |
| M7 | modrinth/code `apps/app/src/main.rs:88,196`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | single-instance plugin, env var for updates; no devtools override | verified |
| M8 | modrinth/code `apps/app-frontend/index.html:9-15`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | external tally.so script, no inline style | verified |
| M9 | modrinth/code `apps/app/capabilities/core.json`, `plugins.json:114`, `ads.json`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | main window permissions incl. ads:default, fs scope = profiles | verified |
| M10 | tauri-apps/tauri `crates/tauri-codegen/src/embedded_assets.rs:155-195,395-441`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | brotli embed via include_bytes/phf, CSP hashes of JS | verified |
| M11 | tauri-apps/tauri `crates/tauri-utils/src/assets.rs:116-184`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | assets as static slices, decompressed at run time, no integrity check | verified |
| M12 | tauri-apps/tauri `crates/tauri/src/manager/mod.rs:54-157`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | runtime CSP nonce/hash injection | verified |
| M13 | tauri-apps/tauri `crates/tauri-utils/src/html.rs:131-157`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | nonce on `script[src^=http]` and `style` | verified |
| M14 | tauri-apps/tauri `crates/tauri-runtime-wry/src/lib.rs:4497,4790-4829,4970-4972`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | devtools default true with feature, TAURI_WEBVIEW_AUTOMATION, extension options; env-var grep | verified |
| M15 | tauri-apps/tauri `crates/tauri/src/manager/webview.rs:178-191,580-586`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | `__TAURI_INTERNALS__` always defined; data dir = app_local_data_dir | verified |
| M16 | tauri-apps/tauri `crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi:283,524,563-682`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | relaunch via RunAsUser; non-recursive `RMDir "$INSTDIR"` only in the Uninstall section, which update mode does not run | verified |
| M17 | tauri-apps/wry `src/webview2/mod.rs:331-395,684`@53c99f5 | source | A | 2026-12-12 | 2026-12-21 | default browser args, extensions option, AreDevToolsEnabled | verified |
| M18 | tauri-apps/wry `src/webkitgtk/mod.rs:461-462`@53c99f5 | source | A | 2026-12-12 | 2026-12-21 | enable-developer-extras when devtools | verified |
| M19 | tauri-apps/wry `src/wkwebview/mod.rs:607-619`@53c99f5 | source | A | 2026-12-12 | 2026-12-21 | setInspectable(true), private developerExtrasEnabled | verified |
| M20 | tauri-apps/wry `src/lib.rs:304-305`@53c99f5 | source | A | 2026-12-12 | 2026-12-21 | devtools feature enables devtools in release | verified |
| M21 | Microsoft Learn, WebView2 Win32 globals, CreateCoreWebView2EnvironmentWithOptions, https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/webview2-idl | vendor doc | A | 2026 | 2026-12-21 | env vars and registry policy, additional args appended | verified |
| M22 | Microsoft Learn, CoreWebView2EnvironmentOptions.AreBrowserExtensionsEnabled, https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2environmentoptions.arebrowserextensionsenabled | vendor doc | A | 2026 | 2026-12-21 | extensions default off, host opt-in Read as a search excerpt only. | unverified |
| M23 | Microsoft Learn, ICoreWebView2Profile7, https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2profile7 | vendor doc | A | 2026 | 2026-12-21 | AddBrowserExtension fails when disabled Read as a search excerpt only. | unverified |
| M24 | MicrosoftEdge/WebView2Feedback issue 4421, https://github.com/MicrosoftEdge/WebView2Feedback/issues/4421 | forum | S | unknown | 2026-12-21 | `--load-extension` workaround | unverified |
| M25 | WebKit EnvironmentVariables wiki https://trac.webkit.org/wiki/EnvironmentVariables and WebKitGTK remote-inspector doc | vendor doc | A | unknown | 2026-12-21 | WEBKIT_INSPECTOR_(HTTP_)SERVER, needs developer extras Read as a search excerpt only. | unverified |
| M26 | WebKit, Web Inspector reference, Inspector Bootstrap Script, https://webkit.org/inspector | vendor doc | A | unknown | 2026-12-21 | bootstrap script runs first in every global object Read as a search excerpt only. | unverified |
| M27 | Apple, WKWebView.isInspectable, https://developer.apple.com/documentation/webkit/wkwebview/isinspectable | vendor doc | A | unknown | 2026-12-21 | Safari attach only, macOS 13.3+; no public controller Read as a search excerpt only. | unverified |
| M28 | Apple, allow-dyld-environment-variables entitlement, https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.allow-dyld-environment-variables | vendor doc | A | unknown | 2026-12-21 | DYLD vars honoured under hardened runtime Read as a search excerpt only. | unverified |
| M29 | Apple, Hardened Runtime, https://developer.apple.com/documentation/security/hardened-runtime | vendor doc | A | unknown | 2026-12-21 | library validation and DYLD stripping by default | unverified |
| M30 | Chrome DevTools Protocol, Page domain, https://chromedevtools.github.io/devtools-protocol/1-3/Page | vendor doc | A | unknown | 2026-12-21 | addScriptToEvaluateOnNewDocument, setBypassCSP Read as a search excerpt only. | unverified |
| M31 | Injectra, arXiv 2611.20713v1, https://arxiv.org/abs/2611.20713v1 | paper | S | 2026-11-16 | 2026-12-21 | injection into installed Tauri apps is done in practice Read as an abstract only. | unverified |
| M32 | Spicetify FAQ, https://spicetify.app/docs/faq | third-party doc | S | unknown | 2026-12-21 | re-apply after host update Read as a search excerpt only. | unverified |
| M33 | Vencord Installer `patcher.go`, https://github.com/Vencord/Installer/blob/main/patcher.go | third-party source | S | unknown | 2026-12-21 | asar loader patch removed by host updates | unverified |
| M34 | SpikeHD/Dorion `src-tauri/injection/`, https://github.com/SpikeHD/Dorion; lainsec/ventauri, https://github.com/lainsec/ventauri | third-party source | S | unknown | 2026-12-21 | Tauri shells injecting into a web app | unverified |
| M35 | modrinth/code `Cargo.lock`@1fad8eee (entries tauri, wry, webview2-com, webkit2gtk) | source | A | 2026-12-21 | 2026-12-21 | pinned versions | verified |
| M36 | This repo, `docs/recon/08-start-hook.md` (rows H1, H2, H3) | own report | C | 2026-12-21 | 2026-12-21 | update mode: no uninstaller run, no shortcut recreation, protocol and `.mrpack` keys rewritten, `/R /ARGS` only after Reload | verified |

## 05-updates-platforms.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| U1 | modrinth/code:apps/app/src/updater_impl.rs:15-121@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Payload held in memory, download via plugin | verified |
| U2 | modrinth/code:apps/app/src/updater_impl_noop.rs:1-22@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Noop updater when feature is off | verified |
| U3 | modrinth/code:apps/app/src/main.rs:85-95@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `are_updates_enabled` = feature AND no `MODRINTH_EXTERNAL_UPDATE_PROVIDER` | verified |
| U4 | modrinth/code:apps/app/src/main.rs:180-193@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Updater plugin registered with launcher user agent | verified |
| U5 | modrinth/code:apps/app/src/main.rs:195-208@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Single instance forwards deep link / file arg | verified |
| U6 | modrinth/code:apps/app/src/main.rs:395-463@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Install on exit, restart only on request, error dialog | verified |
| U7 | modrinth/code:apps/app/tauri.conf.json@1fad8eee | config | A | 2026-12-21 | 2026-12-21 | NSIS currentUser, hooks, `.mrpack` association, `modrinth` scheme, identifier, names, CSP | verified |
| U8 | modrinth/code:apps/app/tauri-release.conf.json:1-40@1fad8eee | config | A | 2026-12-21 | 2026-12-21 | updater feature, endpoint, pubkey, `installMode quiet`, jsign signing, v1Compatible | verified |
| U9 | modrinth/code:apps/app/tauri.linux.conf.json@1fad8eee | config | A | 2026-12-21 | 2026-12-21 | Linux binary name `ModrinthApp` | verified |
| U10 | modrinth/code:apps/app/nsis/hooks.nsi:31-67@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Pre-install migration of per-machine install, desktop shortcut re-target | verified |
| U11 | modrinth/code:apps/app/Cargo.toml:33-41,62-63,85-93@1fad8eee | config | A | 2026-12-21 | 2026-12-21 | Plugins linked, `updater` feature, no autostart plugin | verified |
| U12 | modrinth/code:.github/workflows/theseus-build.yml:55-233@1fad8eee | CI | A | 2026-12-21 | 2026-12-21 | Build matrix, release config for main/tags, universal mac, NSIS-only Windows, signing secrets | verified |
| U13 | modrinth/code:.github/workflows/theseus-release.yml@1fad8eee | CI | A | 2026-12-21 | 2026-12-21 | Manifest format, payload names, upload bucket, GitHub release assets | verified |
| U14 | modrinth/code:apps/app-frontend/src/App.vue:539,1748-1830@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Check at mount + every 5 min, auto-download unless metered, Linux notice path | verified |
| U15 | modrinth/code:apps/app-frontend/src/App.vue:1879-1898@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Reload sets restart flag and closes app | verified |
| U16 | modrinth/code:packages/app-lib/src/state/dirs.rs:11-15,36-38,216-225@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Data root `dirs::data_dir()/ModrinthApp`, `THESEUS_CONFIG_DIR`, logs, caches | verified |
| U17 | modrinth/code:packages/app-lib/src/logger.rs:39-40,76-106@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Session logs, 14-day retention | verified |
| U18 | modrinth/code:apps/app/Info.plist@1fad8eee | config | A | 2026-12-21 | 2026-12-21 | macOS URL schemes `modrinth`, `modrinthscheme` | verified |
| U19 | https://launcher-files.modrinth.com/updates.json | live endpoint | C | 2026-12-18 | 2026-12-21 | Live manifest 0.25.0, six platform keys, AppImage-only Linux payload | verified |
| U20 | `gh api repos/modrinth/code/releases` | API | C | 2026-12-18 | 2026-12-21 | Release dates, cadence, asset list | verified |
| U21 | https://modrinth.com/app | vendor page | A | 2026-12-21 | 2026-12-21 | Windows/Mac downloads, Linux via Flathub, Linux caveat | verified |
| U22 | https://flathub.org/apps/com.modrinth.ModrinthApp and Flathub API `/api/v2/appstream/com.modrinth.ModrinthApp` | store page | A | 2026-12-21 | 2026-12-21 | Verified via modrinth.com, Rinth Inc, 0.23.1, x86_64+aarch64 | verified |
| U23 | github.com/flathub/com.modrinth.ModrinthApp com.modrinth.ModrinthApp.yml (search result snippet) | packaging manifest | S | unknown | 2026-12-21 | `MODRINTH_EXTERNAL_UPDATE_PROVIDER=1`, `MODRINTH_APP_SOURCE=flatpak` | unverified |
| U24 | https://aur.archlinux.org/packages?K=modrinth-app | package index | S | 2026-12-19 | 2026-12-21 | `modrinth-app-bin` 0.25.0-1, `modrinth-app-git` 0.15.0 | verified |
| U25 | nixpkgs.fyi/package/modrinth-app and mynixos.com (search snippets) | package index | S | unknown | 2026-12-21 | nixpkgs `modrinth-app` 0.21.6, outdated, built from `-unwrapped` | unverified |
| U26 | Third-party package overview (search snippets): winget `Modrinth.ModrinthApp`, cask `modrinth`, Scoop none | package index | S | unknown | 2026-12-21 | winget/Homebrew ids, cask notes self-update | unverified |
| U27 | https://v2.tauri.app/plugin/updater/ | vendor docs | A | 2026 | 2026-12-21 | installMode semantics, signature cannot be disabled, static JSON format, Windows exits before install | verified |
| U28 | tauri-plugin-updater 2.10.1 source (docs.rs/GitHub, via search result snippets) | vendor source | S | unknown | 2026-12-21 | `/UPDATE` + `/ARGS` NSIS args, `exit(0)`, `restart_after_install`, Linux `install_inner` deb/rpm/AppImage | unverified |
| U29 | modrinth/code commit bddc40e "Readd MODRINTH_EXTERNAL_UPDATE_PROVIDER (#4444)" (search snippet) | commit | S | unknown | 2026-12-21 | Env var exists deliberately for external providers | unverified |
| U30 | First-hand: test install of 0.25.0 on a Windows PC (paths only, generic) | measurement | C | 2026-12-21 | 2026-12-21 | Program in `%LOCALAPPDATA%\Modrinth App\`, data in `%APPDATA%\ModrinthApp\`, `%LOCALAPPDATA%\ModrinthApp\` exists | verified |
| U31 | First-hand: static copy of the installed build, frontend assets extracted from the exe (R6 workspace) | measurement | C | 2026-12-21 | 2026-12-21 | Frontend embedded in the main binary | verified |
| U32 | modrinth/code:Cargo.lock@1fad8eee | lockfile | A | 2026-12-21 | 2026-12-21 | tauri 2.11.5, tauri-plugin-updater 2.10.1, single-instance 2.3.4, deep-link 2.4.3 | verified |
| U33 | This repo, `docs/recon/08-start-hook.md` (rows H1, H3, H4) | own report | C | 2026-12-21 | 2026-12-21 | NSIS update mode: `/R /ARGS` only after Reload, no uninstaller run, no shortcut recreation | verified |

## 06-installed-build.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| L1 | PE header, sections, imports, version, signature: our measurement script (not published) + `Get-AuthenticodeSignature` on a copy of the installed exe | measurement | C | 2026-12-18 (link time) | 2026-12-21 | Section 1, signature, no self-check import | verified |
| L2 | String scans: our measurement script (not published) with regexes for CSP, env vars, URLs, UA, devtools, flags; inline UTF-16 scan | measurement | C | 2026-12-18 | 2026-12-21 | Section 4, ads URL, UA, embedded ads-consent scripts | verified |
| L3 | Asset table extraction: our measurement script (not published), walks the phf table and brotli-decodes every asset | measurement | C | 2026-12-18 | 2026-12-21 | Section 2, counts, sizes, brotli, hash list match | verified |
| L4 | Base relocation coverage of the 1798 table pointer slots (inline pefile check) | measurement | C | 2026-12-18 | 2026-12-21 | Relocating an asset is possible | verified |
| L5 | Bundle survey: our measurement script (not published), counts identifiers, strings and selectors in the extracted assets | measurement | C | 2026-12-18 | 2026-12-21 | Section 3 counts and examples | verified |
| L6 | Bundle vs source: our measurement script (not published) against `modrinth/code@1fad8eee` | measurement | C | 2026-12-21 | 2026-12-21 | Anchors survive and match newer source | verified |
| L7 | `modrinth/code:apps/app/Cargo.toml:52-54` and `apps/app/src/main.rs:86-89` @1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `devtools` feature on; update gate env var | verified |
| L8 | `modrinth/code:apps/app/tauri.conf.json` (security.csp) @1fad8eee | source | A | 2026-12-21 | 2026-12-21 | CSP content | verified |
| L9 | WebView2 loader UTF-16 strings at `0x3606DC0`-`0x360D920` of the exe | measurement | C | 2026-12-18 | 2026-12-21 | Static loader, env vars it reads | verified |
| L10 | `modrinth/code:apps/app/tauri-release.conf.json:32-38` @1fad8eee and exe offset `0x3520FBD` | source + measurement | A | 2026-12-21 | 2026-12-21 | Updater endpoint, pubkey, quiet install | verified |
| L11 | `tauri-apps/tauri:crates/tauri-codegen/src/embedded_assets.rs:157-440`, `crates/tauri-utils/src/assets.rs:88-210` @5dc4023a | source | A | 2026-12-21 | 2026-12-21 | phf asset map, brotli, per-JS CSP hashes | verified |
| L12 | `tauri-apps/tauri:crates/tauri-runtime-wry/src/lib.rs:4970-4973` @5dc4023a | source | A | 2026-12-21 | 2026-12-21 | Devtools default on when feature compiled Read at a revision newer than the one the app pins. | verified |
| L13 | `tauri-apps/tauri:packages/api-e2e/README.md:20-23` @5dc4023a | vendor doc | A | 2026-12-21 | 2026-12-21 | `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` passes `--remote-debugging-port` to a Tauri app | verified |
| L14 | Registry reads (HKCU Uninstall, Classes `modrinth`, `.mrpack`, `mrpack`, Run keys, EdgeUpdate client) via `Get-ItemProperty` | measurement | C | 2026-12-21 | 2026-12-21 | Section 5 registry facts | verified |
| L15 | Program folder listing (`Get-ChildItem -Recurse -Force`) | measurement | C | 2026-12-21 | 2026-12-21 | Only exe + uninstaller | verified |
| L16 | App data, `ModrinthApp\EBWebView` and `Modrinth\Backups` listings, names only | measurement | C | 2026-12-21 | 2026-12-21 | Data folder locations | verified |
| L17 | `modrinth/code:apps/app-frontend/src/helpers/ads.js:52-58` @1fad8eee, plus a search of `apps/app-frontend/src` and `packages/ui/src` | source | A | 2026-12-21 | 2026-12-21 | `record_ads_click` and `open_ads_link` wrappers have no callers | verified |

## 07-upsell.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| P1 | modrinth/code@1fad8eee:apps/app-frontend/src/App.vue:262-286,343-362,608-611,876-889,1327-1343,1493-1525,1897,2087-2098,2199,2239,2253 | Source code | A | 2026-12-21 | 2026-12-21 | `hasPlus`, nav button, account menu, Intercom, survey mount, notifications | verified |
| P2 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/promotion.vue:19,81-104 | Source code | A | 2026-12-21 | 2026-12-21 | Upgrade link, house ad | verified |
| P3 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/index.vue:20,40-45,142,145,160 | Source code | A | 2026-12-21 | 2026-12-21 | Sidebar slots for promotion, fundraiser, news | verified |
| P4 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/sidebar-size.ts:5-13 | Source code | A | 2026-12-21 | 2026-12-21 | Width tied to Plus | verified |
| P5 | modrinth/code@1fad8eee:apps/app-frontend/src/components/ui/SurveyPopup.vue:99-220 | Source code | A | 2026-12-21 | 2026-12-21 | Survey fetch, conditions, dismissal | verified |
| P6 | modrinth/code@1fad8eee:apps/app-frontend/src/features/campaigns/pride-fundraiser-banner.vue:10-105 | Source code | A | 2026-12-21 | 2026-12-21 | Fundraiser banner | verified |
| P7 | modrinth/code@1fad8eee:apps/app-frontend/src/features/news/{news-sidebar.vue:21-48, queries.ts:10-25} | Source code | A | 2026-12-21 | 2026-12-21 | News feed | verified |
| P8 | modrinth/code@1fad8eee:packages/ui/src/components/user/UserBadges.vue:180-205,440-452; packages/ui/src/layouts/shared/user-profile/layout.vue:409,889-890 | Source code | A | 2026-12-21 | 2026-12-21 | Plus badge on profiles | verified |
| P9 | modrinth/code@1fad8eee:packages/ui/src/components/{servers/server-list-empty/ServerListEmpty.vue:30-70, servers/marketing/MedalServerListing.vue:132,222,276-307, servers/ServerListing.vue:229-235, billing/ServersPurchase1Region.vue:256, billing/ServersSpecs.vue:76} | Source code | A | 2026-12-21 | 2026-12-21 | Empty state, Medal upgrade, purchase links | verified |
| P10 | modrinth/code@1fad8eee:packages/ui/src/layouts/wrapped/hosting/manage/index.vue:7-46,97-152,183-219,513-519,654-701 | Source code | A | 2026-12-21 | 2026-12-21 | Hosting list page, purchase flow | verified |
| P11 | modrinth/code@1fad8eee:apps/app-frontend/src/features/hosting/prefetch.ts:17-58 | Source code | A | 2026-12-21 | 2026-12-21 | Server list prefetch | verified |
| P12 | modrinth/code@1fad8eee:packages/ui/src/composables/server-queries.ts:5-66 | Source code | A | 2026-12-21 | 2026-12-21 | `['servers']` query key | verified |
| P13 | modrinth/code@1fad8eee:packages/ui/src/layouts/wrapped/hosting/manage/root.vue:2-19,249,943-961,1027-1045,1503-1506 | Source code | A | 2026-12-21 | 2026-12-21 | Server notices, survey notice, Medal countdown | verified |
| P14 | modrinth/code@1fad8eee:apps/app/tauri.conf.json:106-111 | Config | A | 2026-12-21 | 2026-12-21 | CSP allows Stripe, Intercom, Tally | verified |
| P15 | modrinth/code@1fad8eee:packages/app-lib/src/state/settings.rs:88; packages/app-lib/src (search) | Source code | A | 2026-12-21 | 2026-12-21 | No promo in app-lib; flags local | verified |
| P16 | modrinth/code@1fad8eee:apps/app-frontend/src/features/updates/new-update-modal/{use-notification.ts:21-150, show-notification.ts:1-20}; packages/ui/src/components/sharing/server-sharing-update/{target.ts:40-77, ServerSharingUpdateModal.vue:357-368} | Source code | A | 2026-12-21 | 2026-12-21 | Server sharing update popup | verified |
| P17 | modrinth/code@1fad8eee:packages/ui/src/composables/hosting-intercom.ts:26,44-120,129-130,261-291 | Source code | A | 2026-12-21 | 2026-12-21 | Intercom launcher, its CSS variables and `enabled` gate | verified |
| P18 | modrinth/code@1fad8eee:apps/app-frontend/src/platform/adapters/hosting/{servers-page.vue:1-36, manage/layout.vue:11-15}; packages/ui/src/layouts/shared/browse-tab/composables/use-server-install.ts:299-307 | Source code | A | 2026-12-21 | 2026-12-21 | Hosting routes, products query, functional links | verified |
| P19 | modrinth/code@1fad8eee:apps/app-frontend/index.html:14 | Source code | A | 2026-12-21 | 2026-12-21 | Tally script loaded globally | verified |
| P20 | modrinth/code@1fad8eee:apps/app-frontend/src/{composables/use-app-settings.ts:3-36, features/settings/display/feature-flag-settings.vue:35-73} | Source code | A | 2026-12-21 | 2026-12-21 | Local feature flags, `pride_fundraiser` default | verified |
| P21 | modrinth/code@1fad8eee:apps/frontend/src/public/news/article/ (folder names) | Source code | A | 2026-12-21 | 2026-12-21 | Feed contains marketing articles | verified |
| P22 | modrinth/code@1fad8eee:apps/app-frontend/src/{features/onboarding/checklist.vue:50-92, pages/Skins.vue:296-301, pages/instance/share/index.vue:97-105} | Source code | A | 2026-12-21 | 2026-12-21 | Items judged not promotional | verified |
| P23 | modrinth/code@1fad8eee:apps/app-frontend/src/App.vue:817-829,2223-2230 | Source code | A | 2026-12-21 | 2026-12-21 | Critical announcement fetched at startup and shown as an admonition | verified |

## 08-start-hook.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| H1 | tauri-apps/tauri `crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi:187,310-321,477-491,638-741,743-754,776-822,914-977`@7cc68e74 | source | A | pinned rev | 2026-12-21 | reinstall page (not shown in silent mode) skips uninstall in update mode; Install section has no uninstall call, `RMDir` or wildcard delete; files written; protocol/association rewritten; shortcuts only re-targeted from an old binary name, otherwise skipped in update mode; `/R` RunAsUser relaunch; uninstall non-recursive | verified |
| H2 | modrinth/code `apps/app/nsis/hooks.nsi:31-67`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | pre-install runs the old per-machine uninstaller when an all-users Start Menu shortcut exists; post-install only re-targets old-install Desktop shortcut | verified |
| H3 | modrinth/plugins-workspace `plugins/updater/src/updater.rs:825-895,1026-1175,1275-1368`@998825c7 | source | A | pinned rev | 2026-12-21 | Windows ShellExecute + exit; AppImage in-place replace; deb/rpm via pkexec; macOS whole-bundle swap + touch | verified |
| H4 | modrinth/plugins-workspace `plugins/updater/src/config.rs:41-58`@998825c7 | source | A | pinned rev | 2026-12-21 | quiet = `/S`, restart = `/R` | verified |
| H5 | modrinth/code `apps/app/src/main.rs:125-133,180-215,395-445`@1fad8eee; `packages/modrinth-sandbox/src/helper.rs:24`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | sandbox helper runs the app exe with `--modrinth-sandbox-helper`; install on `RunEvent::Exit`, restart only on Reload, single-instance hand-off | verified |
| H6 | modrinth/code `apps/app/src/updater_impl.rs:16,66-121`, `apps/app/src/main.rs:395-444`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | pending update held in memory, installed on exit | verified |
| H7 | tauri-apps/tauri `crates/tauri/src/process.rs:74-128`@7cc68e74 | source | A | pinned rev | 2026-12-21 | restart spawns binary with inherited env | verified |
| H8 | tauri-apps/tauri `crates/tauri/scripts/core.js:25-33,81-113`, `scripts/ipc-protocol.js:17-90`, `src/manager/webview.rs:172-178`@7cc68e74 | source | A | pinned rev | 2026-12-21 | invoke frozen; IPC via global fetch; success needs `Tauri-Response: ok`; any fetch rejection switches IPC to `postMessage` for the document | verified |
| H9 | modrinth/code `apps/app-frontend/src/App.vue:1287,1400-1418,1755-1900`, `components/ui/ErrorModal.vue:134,141`, `app/shell/sidebar/promotion.vue:44-77`, `helpers/ads.js:5-37`, `helpers/utils.js:18-28`, `providers/app-update.ts:5,81-120`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads init timing, reloads, update state | verified |
| H10 | modrinth/code `apps/app/build.rs:403-423`, `apps/app/src/api/utils.rs:136-146`, `apps/app/capabilities/plugins.json:113`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `open_path` granted, unscoped | verified |
| H11 | modrinth/code `apps/app/tauri.conf.json:52-61`, `apps/app/Info.plist`, `apps/app/App.entitlements`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `.mrpack` MIME, URL schemes, TCC usage keys, DYLD entitlements | verified |
| H12 | Import table, load config and manifest of a copy of the installed exe 0.25.0 (pefile) | measurement | C | 2026-12-18 (link) | 2026-12-21 | 35 imports (06 counts 36), no DLL-directory APIs, DependentLoadFlags 0, Common Controls manifest | verified |
| H13 | KnownDLLs registry key on a Windows 11 25H2 (build 26200) test machine | measurement | C | 2026-12-21 | 2026-12-21 | candidate DLLs not in KnownDLLs | verified |
| H14 | String scan of the same exe for DLL-directory API names and DLL names | measurement | C | 2026-12-18 | 2026-12-21 | no hardening strings; `version.dll` in loader region | verified |
| H15 | Earlier install analysis of the same copy (install layout, registry keys, no self-check) | measurement | C | 2026-12-21 | 2026-12-21 | exe + uninstaller only; protocol/association point at exe | verified |
| H16 | tauri-apps/tauri `crates/tauri-runtime-wry/src/lib.rs:4705,5128`@7cc68e74 | source | A | pinned rev | 2026-12-21 | devtools default true; automation env (re-check of 04 at pinned rev) | verified |
| H17 | Microsoft Learn, WebView2 Win32 globals, CreateCoreWebView2EnvironmentWithOptions, https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/webview2-idl | vendor doc | A | 2026 | 2026-12-21 | env and registry overrides appended; `WEBVIEW2_WAIT_FOR_SCRIPT_DEBUGGER` | verified |
| H18 | Microsoft Learn, CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync, https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2 | vendor doc | A | 2026 | 2026-12-21 | script runs before any page script Read as a search excerpt only. | unverified |
| H19 | Microsoft Learn, AreBrowserExtensionsEnabled, https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2environmentoptions.arebrowserextensionsenabled | vendor doc | A | 2026 | 2026-12-21 | extensions need host opt-in Read as a search excerpt only. | unverified |
| H20 | Chrome for Developers, removal of `--load-extension` in branded Chrome 137, https://developer.chrome.com/blog | vendor doc | A | 2025 | 2026-12-21 | flag removed in branded Chromium Read as a secondary excerpt only. | unverified |
| H21 | Microsoft Learn, Smart App Control and code signing guidance, https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/overview | vendor doc | A | 2026 | 2026-12-21 | unsigned DLLs blocked under Smart App Control Read as a search excerpt only. | unverified |
| H22 | Microsoft Learn, Dynamic-link library search order, https://learn.microsoft.com/en-us/windows/win32/dlls/dynamic-link-library-search-order | vendor doc | A | 2026 | 2026-12-21 | app folder first, KnownDLLs and API sets excepted Not fetched in this round. | unverified |
| H23 | Apple, `com.apple.security.cs.allow-dyld-environment-variables`, https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.allow-dyld-environment-variables | vendor doc | A | unknown | 2026-12-21 | DYLD vars honoured under hardened runtime Read as a search excerpt only. | unverified |
| H24 | freedesktop.org Desktop Entry, Base Directory and MIME Applications specs, https://specifications.freedesktop.org/ | spec | A | unknown | 2026-12-21 | user dirs shadow system entries; `mimeapps.list` defaults Not fetched in this round. | unverified |
| H25 | This repo, `docs/recon/05-updates-platforms.md` (rows U8, U12, U13, U19, U23) | own report | C | 2026-12-21 | 2026-12-21 | quiet install mode, platforms, no deb/rpm payload, Flatpak updates off | verified |
| H26 | This repo, `docs/recon/04-injection-methods.md` (rows M1, M14, M17) | own report | C | 2026-12-21 | 2026-12-21 | CSP `'self'`, extensions off, devtools on | verified |
| H27 | P0 VM run, Windows 11 25H2, app 0.24.2 and 0.25.0 | measurement | C | 2026-12-21 | 2026-12-21 | `\KnownDlls` object directory and registry key contents; `pdh.dll` proxy loads on every tried route and after a real update; script added before Tauri's init scripts; hand-off instance injects nothing; no Defender detection or prompt | verified |
| H28 | P1 VM run of the release hook, Windows 11 25H2, app 0.24.2 and 0.25.0 | measurement | C | 2026-12-21 | 2026-12-21 | release names (`%LOCALAPPDATA%\modranth\`, `modranth.js`, `hook.log`), start line without the command line, safe start by marker file and environment variable, DLL unchanged and loaded after a real self-update on a normal close, one webview created with `ads` on | verified |
| H29 | This repo: `crates/cli`, `crates/hook-windows/src/lib.rs`; runs against a stand-in app folder and the hook test harness | own code and measurement | C | 2026-12-21 | 2026-12-21 | CLI commands, exit codes and refusals; the version marker is in the built DLL once, and exports equal the system DLL; not run with the real app | verified |
| H30 | VM run of the Windows installer with the real app, Windows 11 25H2, app 0.24.2 to 0.25.1, signed out | measurement | C | 2026-12-22 | 2026-12-22 | every command, dry run, refusal while the app runs, a foreign `pdh.dll` kept, safe start, app self-update on a normal close, removal with and without the settings, app folder equal to stock after `uninstall`; on 0.24.2 only `ads` is off | verified |
| H31 | VM runs of the Linux hook and installer, deb and AppImage, app 0.24.2, 0.25.0 and 0.25.1, signed out; `crates/hook-linux` | measurement and own code | C | 2026-12-22 | 2026-12-22 | script added before the page's first script and after Tauri's; deb clears the preload, AppImage keeps it and is patched after its own update; library inactive in child processes; glibc 2.34; install, status, uninstall and settings removal; two AppImages, a renamed AppImage; links and `.mrpack` files with both; safe start and foreign entries with the deb; the deb's own update fails in the stock app too | verified |

## 09-control-points.md

| Id | Title and URL | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| K1 | 0.25.0 Windows bundle, asset `index-BGAN2ROx.js` (App, promotion, sidebar, ads helpers, survey, news, banner, menus, storage keys) | shipped build | C | 2026-12-21 | 2026-12-21 | compiled form, quoted fragments in sections 1-6 | verified |
| K2 | 0.25.0 Windows bundle, asset `dist-CLqB9NMN.js` (Vue 3.5.47 runtime, VueUse) | shipped build | C | 2026-12-21 | 2026-12-21 | `__vue_app__`, `_vnode`, provides chain, `ComputedRefImpl`, `Dep.trigger`, `useMediaQuery` | verified |
| K3 | 0.25.0 Windows bundle, asset `create-context-D7s-mWot.js` | shipped build | C | 2026-12-21 | 2026-12-21 | `Symbol.for(\`modrinth:${i}\`)` keys | verified |
| K4 | 0.25.0 Windows bundle, asset `page-context-Byv8aCVC.js` | shipped build | C | 2026-12-21 | 2026-12-21 | `pageContext` key name | verified |
| K5 | 0.25.0 Windows bundle, asset `TeleportOverflowMenu-mVcrJ7AF.js` | shipped build | C | 2026-12-21 | 2026-12-21 | menu link options render as `<a href>` | verified |
| K6 | 0.25.0 Windows bundle, asset `creation-flow-modal-Bp6_-QKZ.js` | shipped build | C | 2026-12-21 | 2026-12-21 | ofetch calls `globalThis.fetch` at call time | verified |
| K7 | 0.25.0 Windows bundle, asset `useQuery-CbyaYGX3.js` | shipped build | C | 2026-12-21 | 2026-12-21 | `VUE_QUERY_CLIENT` key | verified |
| K8 | 0.25.0 Windows bundle, asset `format-date-time-C86AbDHr.js` (vue-router) | shipped build | C | 2026-12-21 | 2026-12-21 | `$router`, `$route`, `Symbol(\`\`)` keys | verified |
| K9 | 0.25.0 Windows bundle, `index.html` | shipped build | C | 2026-12-21 | 2026-12-21 | one script nonce (Tally), no `<style>` | verified |
| K10 | 0.25.0 Windows bundle, assets `queue-flush-CkStFZXo.js`, `layout-CTlEa6rw.js`, `content-page-umHayXPj.js`, `screenshots-page-Ci5ePRXi.js`, `Index-DqaeBrjc.js` | shipped build | C | 2026-12-21 | 2026-12-21 | storage keys | verified |
| K11 | 0.25.0 Windows bundle, asset `dist-js-L40wtke_.js` | shipped build | C | 2026-12-21 | 2026-12-21 | API client uses plugin-http `fetch` | verified |
| K12 | 0.25.0 Windows bundle, asset `layout-CTlEa6rw.js` | shipped build | C | 2026-12-21 | 2026-12-21 | server page reads `.Tally`, loads `embed.js` | verified |
| K20 | `modrinth/code:apps/app-frontend/src/App.vue:132,283,343-369,529,653,818,1131,1147-1168,1335-1342,1403-1414,2003,2054,2089,2196,2199,2254,2264,2372`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads state, width consumers, credentials, nav | verified |
| K21 | `modrinth/code:apps/app-frontend/src/app/shell/sidebar/index.vue:95,160`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `.app-sidebar`, `<Promotion v-if="showAd">` | verified |
| K22 | `modrinth/code:apps/app-frontend/src/app/shell/sidebar/promotion.vue:83,90`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | upgrade link, `.ad-parent` | verified |
| K23 | `modrinth/code:apps/app-frontend/src/app/shell/sidebar/sidebar-size.ts:5-12`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | 300/336/1136, `useMediaQuery` | verified |
| K24 | `modrinth/code:apps/app-frontend/src/helpers/ads.js:5-33`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads command wrappers | verified |
| K25 | `modrinth/code:packages/ui/src/providers/page-context.ts:5-30`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `PageContext` fields | verified |
| K26 | `modrinth/code:packages/ui/src/providers/create-context.ts:36-47`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | registered-symbol keys | verified |
| K27 | `modrinth/code:apps/app-frontend/src/plugins/i18n.ts`, `src/i18n.config.ts`, `packages/ui/src/providers/i18n.ts:11`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | vue-i18n composition mode, `Symbol('i18n')` | verified |
| K28 | `modrinth/code:apps/app-frontend/src/main.js:17-46`, `src/routes.js:1,6`, `index.html:13`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | plugin order, web history, `#app` | verified |
| K29 | `modrinth/code:packages/ui/src/composables/server-queries.ts:5-6`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `['servers']` key | verified |
| K30 | `modrinth/code:apps/app-frontend/src/features/hosting/prefetch.ts:17-37`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `{ servers }` shape, prefetch | verified |
| K31 | `modrinth/code:apps/app-frontend/src/components/ui/SurveyPopup.vue:5,162,200`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `$fetch` of `/v2/surveys` | verified |
| K32 | `modrinth/code:apps/app-frontend/src/features/news/queries.ts:14`, `news-sidebar.vue:2`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | news feed URL, empty renders nothing | verified |
| K33 | `modrinth/code:apps/app-frontend/src/features/campaigns/pride-fundraiser-banner.vue:59`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `aria-label` anchor | verified |
| K34 | `modrinth/code:packages/ui/src/layouts/wrapped/hosting/manage/root.vue:945,1020-1045`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | survey notice opens `Tally.openPopup` | verified |
| K35 | `modrinth/code:packages/ui/src/layouts/wrapped/hosting/manage/index.vue:121-124`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | "New server" button | verified |
| K36 | `modrinth/code:packages/ui/src/composables/hosting-intercom.ts:43-44`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | launcher selector | verified |
| K37 | `modrinth/code:apps/app-frontend/src/features/settings/app-settings-modal/index.vue:91,220,337-339`, `context.ts`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | static tab array | verified |
| K38 | `modrinth/code:apps/app-frontend/src/components/ui/NavButton.vue`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `RouterLink` with class `nav-button` | verified |
| K39 | `modrinth/code:packages/ui/src/components/base/buttons/button-menu/ButtonMenuItem.vue:126-130`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | link options render `<a :href>` | verified |
| K40 | `modrinth/code:apps/app-frontend/src/helpers/user-campaigns.ts:3,9-11`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Midas bit 0 | verified |
| K41 | `modrinth/code:apps/app-frontend/src/helpers/mr_auth.ts:28-29`, `helpers/cache.js:23-24`, `packages/app-lib/src/state/mr_auth.rs:10-15`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | credentials and user commands | verified |
| K42 | `modrinth/code:packages/api-client/src/platform/tauri.ts:61-72`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | API client over plugin-http | verified |
| K43 | `modrinth/code:apps/app/tauri.conf.json:62,72,82,103-111`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | identifier, label, CSP | verified |
| K44 | `modrinth/code:apps/app-frontend/src/components/ui/download-manager/download-manager-panel.vue:37,111`, `features/settings/account/privacy-settings.vue:19,124`, `features/settings/system/troubleshooting-settings.vue:35,187,287`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `pageContext` consumers | verified |
| K45 | `modrinth/code:packages/ui/src/components/base/FloatingActionBar.vue:88-97,327`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | JS width consumer | verified |
| K50 | `tauri-apps/tauri:crates/tauri/scripts/ipc-protocol.js:17-90` at the pinned rev (local copy) | source | A | pinned | 2026-12-21 | IPC fetch, headers, response handling, fallback | verified |
| K51 | `tauri-apps/tauri:crates/tauri/scripts/core.js:13-20,81-113` at the pinned rev (local copy) | source | A | pinned | 2026-12-21 | `convertFileSrc` URL forms, `invoke` | verified |
| K52 | `tauri-apps/tauri:crates/tauri/src/manager/webview.rs:157-224,244-252,403-416` at the pinned rev (local copy) | source | A | pinned | 2026-12-21 | script order, origin, `protocol_scheme` | verified |
| K53 | `tauri-apps/tauri:crates/tauri/scripts/process-ipc-message-fn.js`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | body encoding (newer clone) | verified |
| K54 | `tauri-apps/tauri:crates/tauri/src/event/mod.rs:227-243`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | event delivery path (newer clone) | verified |
| K55 | `tauri-apps/tauri:crates/tauri/src/manager/mod.rs:82-157`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | style nonce only when token or hashes present | verified |
| K56 | `tauri-apps/tauri:crates/tauri/src/manager/webview.rs:578-590`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | webview data dir on Windows and Linux | verified |
| K57 | `tauri-apps/wry:src/webview2/mod.rs:1001`, `src/wkwebview/mod.rs:724`, `src/webkitgtk/mod.rs:355`@53c99f5 | source | A | 2026-12-12 | 2026-12-21 | frozen `window.ipc` | verified |
| K60 | [06-installed-build.md](06-installed-build.md) sections 3 and 5 | own report | C | 2026-12-21 | 2026-12-21 | surviving names, WebView2 data folder, nonce | verified |
| K61 | [03-ads.md](03-ads.md), [07-upsell.md](07-upsell.md) | own report | A | 2026-12-21 | 2026-12-21 | item list, `hasPlus` consumers | verified |
| K62 | P0 VM run, Windows 11 25H2, app 0.24.2 and 0.25.0 | measurement | C | 2026-12-21 | 2026-12-21 | our script runs before Tauri's init scripts; `$te` false for flat dotted ids, `$t` resolves them; route `/hosting/manage/` with trailing slash; `chrome.webview.postMessage` own and writable; runtime checks 1 to 16; live sidebar DOM of 0.25.0 (inline paddings, fade height, no spacer) | verified |
| K63 | P0 ads prototype VM run, Windows 11 25H2, app 0.25.0, signed out | measurement | C | 2026-12-21 | 2026-12-21 | `pin` and `ipc-css`: no ad webview (one renderer), pin before first read, sidebar 300 px above and below 1136 px with the shim (336 px with a pin alone), paddings and fade as without ads, no pixel difference between the strategies, no flicker in a one-second series, no console error or fallback warning, settings pages | verified |
| K64 | P1 VM acceptance run of the loader and the `ads` module, Windows 11 25H2, app 0.24.2 and 0.25.0, signed out | measurement | C | 2026-12-21 | 2026-12-21 | `pin` before first read on every start; same DOM and pixels as the prototype; `ipc-css` identical with `pin` broken; one reload then stock with notice when all broken; crash-loop guard, run-stock-once; cached ready before first paint, first check about 0.1 s after; first-ever start about 9 s against about 5 s stock, another first start 5.6 s; 0.24.2 fails closed (no wide-sidebar query); i18n anchor passes; app keys untouched | verified |
| K65 | `modrinth/code:packages/api-client/src/modules/archon/types.ts:792-793,834-852`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | the server list response holds `sftp_username` and `sftp_password` per server | verified |
| K66 | `modrinth/code:packages/ui/src/components/base/buttons/button-menu/button-menu.ts:28`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | menu keyboard navigation skips items with `data-button-menu-submenu-item` | verified |
| K67 | 0.25.0 Windows bundle, assets `index-BGAN2ROx.js` and `server-queries-BBn_XJ5P.js`; `modrinth/code:apps/app-frontend/src/App.vue:876-889`@1fad8eee | shipped build | C | 2026-12-21 | 2026-12-21 | the app fetches the `['servers']` list by itself once a signed-in session is ready | verified |
| K68 | 0.25.1 Windows bundle compared with 0.25.0 | shipped build | C | 2026-12-22 | 2026-12-22 | all 136 anchors of all 17 modules are in both; only file hashes changed behind them | verified |
| K69 | VM run of the default modules, panel, notice, ask mode and guards, Windows 11 25H2, app 0.25.0 and 0.25.1, signed out | measurement | C | 2026-12-22 | 2026-12-22 | default modules clean on both; broken anchors leave stock with a notice; ask mode; crash-loop guard, run once, safe start; app keys untouched; bundle text read after first paint; cached start ready before it | verified |
| K70 | Reads in the real app, Windows, WebView2 159 | measurement | C | 2026-12-22 | 2026-12-22 | `Translator` exists and answers "unavailable" for English to German and Japanese; a page download saves no file and shows no dialog | verified |
| K71 | `modrinth/code`@1fad8eee and the 0.25.0 bundle: instance creation (`install_create_instance`, `install_create_modpack_instance`, the `modrinth:instanceCreation` object) | source and shipped build | A | 2026-12-22 | 2026-12-22 | creating an instance ends in an app command; the app's dialog cannot be opened with a project list | verified |
| K72 | Start time of the app with and without modranth, Windows VM, three first starts (0.25.0) and three later starts (0.25.1) each, one picture per second | measurement | C | 2026-12-22 | 2026-12-22 | later starts: median 2.06 s stock, 2.11 s with the default modules. First starts scatter too much for a verdict: 3.2 to 6.1 s stock, 4.0 to 10.9 s with modranth | verified |
| K73 | VM runs of the feature modules and of the Windows package, Windows 11 25H2, app 0.25.0 and 0.25.1, signed out | measurement | C | 2026-12-22 | 2026-12-22 | each of the twelve alone on one of the two versions, all together on both; no error, notice or trace after switching off; `translation` not available; focus returns after a click beside the panel; package: install, app update, `news`, theme, uninstall | verified |
| K74 | VM runs of the feature modules on Linux, deb with app 0.25.0, AppImage with 0.25.0 and 0.25.1, signed out | measurement | C | 2026-12-22 | 2026-12-22 | all twelve together: no notice, no overlap; `translation` not available; with the deb the stock look returns after switching off | verified |
| K75 | Start time of the app 0.25.1 with modranth, all twelve feature modules off and on, Windows VM, three later starts each, one picture per 0.4 seconds | measurement | C | 2026-12-22 | 2026-12-22 | no measurable difference: median 1.70 s with all off, 1.50 s with all on | verified |
| K76 | VM runs of version 0.1.1, app 0.25.0 and 0.25.1, signed out: test builds with every anchor of the twelve feature modules broken, or with places and answers missing later; the Windows and the Linux package | measurement | C | 2026-12-22 | 2026-12-22 | broken at the start: all twelve off, pages as stock, one reload; broken later: each affected module named in the notice, closed notice stays closed, no reload; update from 0.1.0, moved app folder, removed app, settings removal, `status` | verified |
