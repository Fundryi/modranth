# 01 Modrinth Extras feature inventory, judged for the desktop app

Front R1. Read-only study of `creeperkatze/modrinth-extras` at `1d4b0994` (2026-12-19) against `modrinth/code` at `1fad8eee` (2026-12-21). No web access used.

## Bottom line

- The extension has 24 feature folders plus about 30 page injections; about half make sense in the app, and none port as-is, because every injection hooks website DOM classes (`.normal-page__sidebar`, `.project-card-container`, Nuxt's `#__nuxt`) that the app does not have [E5][E12][E52][E58].
- The logic layer (Modrinth API calls, theme math, dependency graph, collection resolver) is reusable; the anchors and the auth path must be rewritten for the app [E8][E55].
- Biggest technical blocker: the app's CSP `connect-src` and the HTTP plugin scope allow only Modrinth hosts plus a few others, so every feature that calls GitHub, Discord, CurseForge, Spiget, Hangar, Smithed, ModDex or Modgrade needs a network path outside the webview [E48][E49].
- Image hosts are not a problem: `img-src` allows any `https:` URL [E48].
- The extension does nothing about ads [E62]. Ad removal is a separate front.
- Licence is AGPL-3.0 [E1]. Copying its code makes those modules AGPL-3.0; the app UI it patches is GPL-3.0, which can be combined with AGPL-3.0 [E59].
- First five to port: themes plus accent colour, gallery background, dependency sidebar plus explorer, quick search (Ctrl+K), notifications inbox.

## How the extension is built

**Stack.** WXT with the Vue module, Vue 3, TypeScript, Tailwind. It imports `@modrinth/ui`, `@modrinth/api-client`, `@modrinth/assets` and `@modrinth/utils` from a git submodule of `modrinth/code` [E2][E3].

**Permissions.** `cookies`, `storage`, `alarms`, `activeTab`, `scripting`; host permissions `modrinth.com` and `api.modrinth.com`; optional `notifications` and optional CurseForge origins [E2]. No `declarativeNetRequest` and no `webRequest` anywhere [E62].

**Content script worlds.** The main content script runs in the isolated world on `https://modrinth.com/*`, mounts every component and owns settings [E4]. A bridge script in the page's main world reads the Nuxt app from `#__nuxt.__vue_app__`, waits for hydration, and turns `router.beforeEach/afterEach` into `modrinth-extras:before-navigate` and `after-navigate` events [E5].

**How a feature registers.** It does not register itself. Each page area has a file in `src/content/injections/` that returns a list of injections built with `createInjection` (one mount per page) or `createDynamicInjection` (one mount per matching element, driven by a MutationObserver) [E6]. The entrypoint concatenates all lists [E4]. Each injection has `isEnabled()` (a settings flag), `attach(container)` which returns `false` when its anchor is missing, `createApp()` which mounts a separate small Vue app, and flags `persistent`, `projectScoped`, `scopeKey` that decide when it is torn down on navigation [E4][E6].

**Settings.** One typed `ExtensionSettings` object with defaults, deep-merged over stored values; synced part in `sync:settings`, browser-local part in `local:settings` [E7]. The settings UI is the popup's `SettingsView.vue` [E7]. Themes and quick-action profiles live in separate synced lists [E21][E32].

**Auth.** Content scripts read the website's `auth-token` cookie on every call; the background and popup read it through the cookies API [E8]. The app keeps its token in the Rust side and calls the API through its own `tauriApiClient` [E55]. So every signed-in feature must switch to the app's client.

**i18n.** `vue-i18n` with messages from Crowdin JSON in `src/locales/` (17 locales), bridged into `@modrinth/ui`'s i18n provider [E11].

**Background worker.** Polls notifications every 5 minutes with an alarm, owns the toolbar badge and browser notifications, and does every third-party fetch through messages (`repository-stats`, `platform-matches`, `moddex-reviews`, `spigot-reviews`, `curseforge-comments`, `modgrade-project`, `discord-invite`, `image-data-url`) [E9].

**Telemetry.** PostHog with an embedded key, sent to the author's own host, on by default [E10]. Not to be carried over.

### Reusable as a base for our patch modules

- **Injection helpers** [E6]. `attach()` returning `false` when the anchor is missing is already the fail-closed behaviour our rules want. Reusable almost verbatim; only the navigation hook changes (vue-router of the app instead of Nuxt).
- **Settings store pattern** [E7]. Typed defaults plus deep merge that drops unknown keys. Storage must move from `browser.storage` to something the app offers (guess: `localStorage` in the webview, or a file next to the patcher).
- **Sidebar ordering** [E12][E37]. Generic; needs a new parent selector.
- **API-only logic**: dependency graph [E27], collection resolver and `.mrpack` builder [E23], version-compare picker [E26], activity counts [E22], theme variable maps and contrast checks [E20][E21].
- **Not reusable**: the Nuxt bridge [E5], cookie-based auth [E8], the background message bus [E9], the popup [E9], CurseForge scripts [E25].
- **Open design point** (guess): the extension mounts many separate Vue apps and ships its own copy of Vue and `@modrinth/ui`. Inside the app we could instead reach the app's own Vue instance on `#app` [E58], the same way the bridge reaches Nuxt's. That needs its own study.

### Licence

`LICENSE` is GNU AGPL-3.0 [E1]. `apps/app-frontend` and `packages/ui` of `modrinth/code` are GPL-3.0 [E59].

If we copy or adapt extension code:

- The module that contains it is a derivative work and must be released under AGPL-3.0, with source.
- Keep the copyright and licence notices, and mark our changes with a date.
- GPL-3.0 §13 and AGPL-3.0 §13 explicitly allow combining the two; each part keeps its own licence.
- AGPL's network clause only matters if users interact with the modified program over a network. For a local app patch it has little practical effect (guess, not legal advice).
- Simplest compliant path: license this repo AGPL-3.0 if we reuse any extension code, and credit the upstream repo per file or in a NOTICE.
- No Modrinth branding assets may be shipped [E60]. The extension's brand-image recolouring works on images already on the page and ships none [E20].

## Feature inventory

Legend for app screen: "website only" means no matching route or component in `apps/app-frontend` [E51].

### accent-color

1. **User gets:** a custom accent colour instead of Modrinth green, with a contrast warning.
2. **How it works:** sets CSS variables inline on the root and per-theme rules, and recolours green brand images in place [E20]. Settings `themes.customAccent` and `themes.accentColor` [E7]. No network calls. Runs on every page [E4].
3. **App screen:** the app uses the same `${theme}-mode` root classes as the website [E53], so the same variables apply (guess: same variable names, because both use `@modrinth/assets`). No accent setting in the app.
4. **Verdict:** ports with changes. Keep the variable logic; drop or retarget the brand-image recolouring, which targets website images.
5. **Cost and risk:** S. Risk: variables the app hard-codes outside the shared styles.

### account

1. **User gets:** nothing visible; it caches the signed-in user for other features.
2. **How it works:** reads the auth cookie, calls `users_v3.getAuthenticated`, stores `local:account` [E43][E8].
3. **App screen:** the app has its own signed-in state [E55].
4. **Verdict:** not applicable. Replace with the app's client.
5. **Cost and risk:** none.

### activity

1. **User gets:** a sparkline of releases per day (default 90 days) in the project header.
2. **How it works:** `versions_v3.getProjectVersions`, counts per day [E22]. Anchors `.normal-page__header`, then `div.border-b.border-solid.border-divider` [E14].
3. **App screen:** the project page `pages/project/Index.vue` [E51][E52].
4. **Verdict:** ports with changes (new header anchor).
5. **Cost and risk:** S. Modrinth API only, so the CSP allows it.

### collection-download

1. **User gets:** a button on a collection page that builds a `.mrpack` or `.zip` from every project in the collection that fits a chosen game version and loader, with required dependencies.
2. **How it works:** anchor is the last column of the `.ui-normal-page__header` grid on `/collection/<id>` [E19]. Calls `collections.get`, `projects_v3`, `versions_v3.getVersion`, loader versions from `launcher-meta.modrinth.com` and `meta.quiltmc.org`, then downloads every file and zips them with fflate [E23].
3. **App screen:** website only for the collection page. The app lists a user's collections on `pages/User.vue` [E57] and has no collection route [E51].
4. **Verdict:** ports with changes. In the app the useful form is "create an instance from this collection" from the user page, reusing the resolver and handing the `.mrpack` to the app's own import, instead of a browser download.
5. **Cost and risk:** M. `meta.quiltmc.org` is blocked by `connect-src` [E48]; the app has its own loader manifest source [E55] (guess: usable instead). Rate limits on large collections [E23].

### creator

1. **User gets:** a popup tab with revenue balance, upcoming payouts and charts of views, downloads and revenue.
2. **How it works:** `payout_v3.getBalance`, `analytics_v3.fetch` [E24]. Popup only, signed in.
3. **App screen:** website only (creator dashboard). The app has no creator pages [E51].
4. **Verdict:** not applicable for a first pass. It would be a new app page.
5. **Cost and risk:** L.

### curseforge

1. **User gets:** an "Open on Modrinth" button on CurseForge project pages.
2. **How it works:** runtime-registered content scripts on `www.curseforge.com` and `legacy.curseforge.com` after an optional permission grant; matching via the background [E25][E30].
3. **App screen:** none. The app does not show CurseForge pages.
4. **Verdict:** not applicable.
5. **Cost and risk:** none.

### decompilers

1. **User gets:** "Decompile with" links (Slicer, modsrc) in the tools card, and "Compare" buttons on version rows and changelog entries that open a modsrc diff between two versions (off by default).
2. **How it works:** builds URLs to `slicer.run` and `modsrc.dev`; picks the previous version on the same loader and game-version branch through `versions_v3` [E26]. Anchors `tr.version-row-link`, `.changelog-item .version-header > .ml-auto`, and a version page action row [E14]. Setting `compareVersions` defaults off [E7].
3. **App screen:** `pages/project/Versions.vue`, `Version.vue`, `Changelog.vue` [E51].
4. **Verdict:** ports with changes (new anchors; links open in the system browser).
5. **Cost and risk:** S. Only Modrinth API calls; the third parties are only opened as links.

### dependencies

1. **User gets:** a sidebar card listing dependencies and an interactive force graph of the full dependency tree (required, optional, embedded).
2. **How it works:** `versions_v3.getVersionFromIdOrNumber` then batched `projects` and `versions` lookups per layer, depth-capped [E27]. Sidebar card on project and version pages [E15].
3. **App screen:** `pages/project/Version.vue` already lists a version's dependencies [E56]. No tree or graph.
4. **Verdict:** ports with changes (anchor into the app's teleported sidebar [E52]).
5. **Cost and risk:** M (graph component is about 460 lines [E27]). Modrinth API only.

### hosting

1. **User gets:** a popup tab listing Modrinth Hosting servers with live stats and start, stop, restart.
2. **How it works:** `archon.servers_v0/v1`, `billing_internal`, websocket power state [E28].
3. **App screen:** the app already has `/hosting/manage` with overview and controls [E51].
4. **Verdict:** app already has it.
5. **Cost and risk:** none.

### notifications

1. **User gets:** a bell in the header with unread notifications, grouping, mark as read, accept or leave team invites, optional desktop notifications and a toolbar badge.
2. **How it works:** `notifications_v2.getUserNotifications`, `markMultipleAsRead`, extra data from projects, versions, users, organizations, reports [E29]. Background polls every 5 minutes and is the only writer of `local:notifications` [E9][E29]. Header anchor: last `.btn-dropdown-animation` with an avatar inside `header` [E13].
3. **App screen:** the app reacts to some live notifications and marks them read [E55], and its title-bar button with a download icon (no bell) is for downloads [E55]. No notification inbox found (searched `apps/app-frontend/src` for `getUserNotifications`).
4. **Verdict:** ports with changes: use the app's client and session, place the bell in the title bar, use the app's own notification system instead of `browser.notifications`, drop the badge.
5. **Cost and risk:** M. Must not fight the app's own live-notification handling.

### platforms

1. **User gets:** a sidebar card linking the same project or author on CurseForge, Hangar, SpigotMC and Smithed (off by default).
2. **How it works:** background clients for `api.curse.tools`, Hangar (`hangarmc-js`), Spiget (`spiget-js`) and `api.smithed.dev`, with name and author matching [E30]. Card on project and user pages [E15].
3. **App screen:** project page sidebar [E52] and `pages/User.vue` [E51].
4. **Verdict:** ports with changes, only with a network path outside the webview.
5. **Cost and risk:** M. All four hosts are blocked by `connect-src` and the HTTP scope [E48][E49]. Exact Hangar and Spiget API hosts sit inside libraries that are not installed locally; not verified.

### prompts

1. **User gets:** delayed donate and Discord prompts in the popup.
2. **How it works:** install date and dismissed flags [E31].
3. **App screen:** none.
4. **Verdict:** not applicable.
5. **Cost and risk:** none.

### quick-actions

1. **User gets:** download, follow and add-to-collection buttons on search result cards, with saved game version and loader profiles.
2. **How it works:** dynamic injection on `.project-card-container`, into `.grid-project-card-list__actions` or an `empty:hidden` row [E17]. Picks the matching version and downloads its files through a blob [E32]. Follow and collections through `users_v2.getFollowedProjects`, `collections.edit` [E32]. Profiles in a synced list, up to 30 [E32].
3. **App screen:** the browse page `features/browse/pages/BrowsePage.vue` [E54]. The app already installs from there into an instance [E54]. A Follow entry exists only in the project page menu, and it is a disabled placeholder with a "Coming soon" tooltip [E52].
4. **Verdict:** ports with changes: drop download (the app installs), keep follow and add-to-collection on browse cards.
5. **Cost and risk:** M. Fragile card selectors; needs the app's DOM study.

### repository

1. **User gets:** a sidebar card with stars, forks, open issues and pull requests of the source repo on GitHub, GitLab, Codeberg or Bitbucket.
2. **How it works:** detects the repo from the project's source URL [E33]; background fetches to `api.github.com`, `gitlab.com/api/v4`, `codeberg.org/api/v1`, `api.bitbucket.org/2.0` [E33].
3. **App screen:** project page sidebar, next to `ProjectSidebarLinks` [E52].
4. **Verdict:** ports with changes, only with a network path outside the webview.
5. **Cost and risk:** M. All four hosts blocked by `connect-src` [E48]. GitHub's unauthenticated rate limit (guess: 60 per hour per IP).

### review-estimate

1. **User gets:** an estimate of moderation queue time on a project's moderation page.
2. **How it works:** `projects_v2.getMultiple` over the queue [E34]; anchor on `/<type>/<slug>/moderation` [E14].
3. **App screen:** website only.
4. **Verdict:** not applicable.
5. **Cost and risk:** none.

### reviews

1. **User gets:** a "Reviews" tab on project pages with ModDex reviews, CurseForge comments and SpigotMC reviews.
2. **How it works:** tab appended to `.normal-page__content > div > nav` [E14]. Background calls through `moddex-js`, `www.curseforge.com/api/v1/mods/<id>/comments` and Spiget [E35][E9].
3. **App screen:** project page tabs in `pages/project/Index.vue` [E52].
4. **Verdict:** ports with changes, only with a network path outside the webview.
5. **Cost and risk:** M to L. All hosts blocked by `connect-src` [E48]. The ModDex API host is inside an uninstalled library; not verified.

### search

1. **User gets:** recent searches in the quick search palette. The palette itself (Ctrl+K or `/`) has faceted tags for loaders, versions, categories and types.
2. **How it works:** `local:recentSearches`, up to 6 [E36]. Palette mounted on `document.body`, global keydown, submits to the website's search URL [E13][E36].
3. **App screen:** the app has `/browse/:projectType` [E51] and no global palette (searched `App.vue` and the title bar for a Ctrl+K handler).
4. **Verdict:** ports with changes: navigate to the app's browse routes with the app's router instead of the website URL.
5. **Cost and risk:** M. Body-level mount, so little selector risk.

### sidebar-layout

1. **User gets:** drag-and-drop reordering and hiding of the extension's own sidebar cards.
2. **How it works:** card ids and order in settings, drag with pointer events and keyboard moves [E37][E12].
3. **App screen:** project page sidebar, teleported into `#sidebar-teleport-target` [E52][E54].
4. **Verdict:** ports with changes, only once we port two or more sidebar cards.
5. **Cost and risk:** M.

### snow

1. **User gets:** seasonal snowfall with piles, a Santa hat on the logo, and a "Jingle Bells" tap easter egg.
2. **How it works:** canvas layer on `document.body`; hats on `header a[href="/"] svg` and `.landing-hero > .modrinth-icon` [E16][E13][E38].
3. **App screen:** any page; the app has no website header logo.
4. **Verdict:** ports with changes (snowfall as-is, hats need new anchors or are dropped).
5. **Cost and risk:** S. Low value.

### themes

1. **User gets:** dozens of preset colour themes (Catppuccin, Nord, Dracula and more) and a custom theme editor with import and export, shown below the website's own theme picker.
2. **How it works:** sets a `data-modrinth-extras-theme` attribute and CSS variables, swaps the base `-mode` class without touching the saved website theme, reads the website's `color-mode` cookie [E21]. Picker injected after `.theme-options` on the website settings page [E18]. Theme library is a synced list of up to 100 [E21].
3. **App screen:** `features/settings/display/appearance-settings.vue` with themes `dark`, `light`, `oled`, `retro`, `system`, applied as `${theme}-mode` on the root [E53].
4. **Verdict:** ports with changes: inject the picker into the app's appearance settings, read the theme from the app instead of the cookie.
5. **Cost and risk:** M. Some app surfaces may not use the shared variables (guess).

### tour

1. **User gets:** an introduction tour in the popup after install or update.
2. **How it works:** flags in storage [E39].
3. **App screen:** none.
4. **Verdict:** not applicable.
5. **Cost and risk:** none.

### translation

1. **User gets:** a "Translate" bar above a project description in another language (off by default).
2. **How it works:** Chrome's on-device `LanguageDetector` and `Translator` globals; hidden when they are missing [E40]. Anchor `.normal-page__content .card` [E14].
3. **App screen:** `pages/project/Description.vue` [E51].
4. **Verdict:** ports with changes, only on webviews that expose these APIs. Guess: possibly on Windows (WebView2 is Chromium), not on macOS or Linux (WebKit).
5. **Cost and risk:** M. Uncertain availability; see open questions.

### update-notice

1. **User gets:** a banner above the website header after a new minor version of the extension.
2. **How it works:** stores the last seen version; banner before `.layout > header` [E41][E16].
3. **App screen:** none.
4. **Verdict:** not applicable. Our patcher may want its own notice later.
5. **Cost and risk:** none.

### wrapped

1. **User gets:** a yearly creator recap ("Wrapped") with slides, music, an archetype, a "twin" creator and share cards, in December and January.
2. **How it works:** `analytics_v3.fetch`, `projects_v2.search`, cached in `local:wrappedStats`; bundled audio and data files [E42]. Banner above the header, card on `/dashboard/projects`, overlay on the body [E16].
3. **App screen:** website only (dashboard).
4. **Verdict:** not applicable.
5. **Cost and risk:** L. Low value in the app.

### Injected features without their own folder

| Injection | User gets | Calls | App screen | Verdict | Cost and risk |
|---|---|---|---|---|---|
| Gallery background [E14][E47] | Featured gallery image as a full banner behind the project page | `projects_v3.get`, image from `cdn.modrinth.com` | Project page [E52] | Ports with changes (anchor) | S. `img-src https:` allows it [E48] |
| Monetization badge [E14][E47] | "Monetized" or "Not monetized" in the sidebar details | `projects_v3.get` | Sidebar details, `ProjectSidebarDetails` [E52] | Ports with changes | S |
| Modpacks card [E15][E46] | Modpacks that include this project | `projects_v2.search` | Project sidebar [E52] | Ports with changes | S |
| Tools card [E15][E45] | Copy a packwiz, ferium, pakku or lucy command; decompile link; Modfolio link | none for commands | Project sidebar [E52] | Ports with changes | S |
| Discord card [E15][E44] | Server name, icon, online and member counts for the project's Discord link | `discord.com/api/v9/invites` | Project sidebar [E52] | Ports with changes, needs a network path | S plus network. Blocked by `connect-src` [E48] |
| Modgrade card [E15][E44] | Modgrade score (off by default) | `modgrade.com/api/v1/projects` | Project sidebar [E52] | Ports with changes, needs a network path | S plus network. Blocked [E48] |
| Error notice [E16] | Link to the extension's issues on website 5xx errors | none | none | Not applicable | none |
| Footer badge [E16] | "Modrinth Extras" credit in the website footer | none | none | Not applicable | none |
| Popup search [E9] | Project and server search from the toolbar | `projects_v3.search` | App browse page [E54] | App already has it | none |

## Ads

No ad blocking or hiding anywhere in the extension: no `declarativeNetRequest`, no `webRequest`, no ad selectors (searched `src/` for `ads`, `advert`, `aditude`, `promo`, `sponsor`, `declarativeNetRequest`) [E62]. The only mention is the donate card saying the extension itself is ad-free [E62]. The app's ads run in a separate `ads-window` webview with its own `ads` capability [E50]; that is out of scope for this front.

## Value for the app, sorted

| Rank | Feature | Verdict | Cost | Needs network path outside webview |
|---|---|---|---|---|
| 1 | themes + accent-color | Ports with changes | M | No |
| 2 | Gallery background | Ports with changes | S | No |
| 3 | dependencies (card + explorer) | Ports with changes | M | No |
| 4 | search (Ctrl+K palette) | Ports with changes | M | No |
| 5 | notifications | Ports with changes | M | No |
| 6 | quick-actions (follow, collection on browse cards) | Ports with changes | M | No |
| 7 | collection-download as "instance from collection" | Ports with changes | M | No (use app loader data) |
| 8 | Tools, modpacks, monetization cards | Ports with changes | S each | No |
| 9 | activity sparkline | Ports with changes | S | No |
| 10 | decompilers (compare, decompile links) | Ports with changes | S | No |
| 11 | sidebar-layout | Ports with changes | M | No |
| 12 | repository card | Ports with changes | M | Yes |
| 13 | reviews tab | Ports with changes | M to L | Yes |
| 14 | platforms card | Ports with changes | M | Yes |
| 15 | Discord card | Ports with changes | S | Yes |
| 16 | Modgrade card | Ports with changes | S | Yes |
| 17 | translation | Ports with changes, Windows only (guess) | M | No |
| 18 | snow | Ports with changes | S | No |
| 19 | creator | Not applicable now | L | No |
| 20 | wrapped | Not applicable | L | No |
| — | hosting, popup search | App already has it | — | — |
| — | account, curseforge, prompts, tour, update-notice, review-estimate, error notice, footer badge | Not applicable | — | — |

## First five to port

1. **themes + accent-color.** Highest visible value, no network, same root classes as the app [E21][E53].
2. **Gallery background.** Small, Modrinth API only, images allowed by CSP [E47][E48].
3. **Dependency card and explorer.** Clear gap in the app; Modrinth API only [E27][E56].
4. **Quick search palette.** Body-level mount, so little anchor risk; retarget to app routes [E36][E51].
5. **Notifications inbox.** The app has no inbox; must use the app's client and not clash with its live handling [E29][E55].

## Open questions

- **Network path for third-party hosts.** Can a patch widen `connect-src` and the HTTP plugin scope, or must third-party calls go through a helper outside the webview? Both live in the shipped binary [E48][E49]. Settles: the front that studies how the installed app embeds its config and assets.
- **App DOM anchors.** Which stable classes or ids does the app render for browse cards, the project header and the sidebar? Settles: a read of `packages/ui` card and sidebar components plus a DOM dump from a running app (owner's go needed).
- **One Vue or many.** Can modules reach the app's own Vue app on `#app` and reuse its `@modrinth/ui` and i18n, instead of bundling a second copy? Settles: a read of the built app bundle.
- **Translator API in WebView2.** Are `Translator` and `LanguageDetector` exposed in WebView2? Settles: one check in the running app's devtools on Windows.
- **Unverified third-party hosts.** API hosts of `moddex-js`, `spiget-js`, `hangarmc-js` were not read, since `node_modules` is not installed. Settles: reading those packages on npm.
- **Theme variable coverage.** Does every app surface use the shared CSS variables the themes set? Settles: a visual run with a preset theme applied.

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
