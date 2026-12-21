# 02 App architecture and runtime surface

Front R2. Scope: how the Modrinth App desktop shell and UI are built, and what an added feature can hook into. Ads only where they shape the architecture; updater and packaging are covered by other fronts. All evidence is the upstream source at `modrinth/code@1fad8eee` (2026-12-21). No web sources were used, so behaviour that lives inside Tauri, Wry or Vite themselves is marked as a guess.

## Bottom line

- The app is Tauri 2.11.5 (patched to a pinned git revision) with one main window labelled `main`, plus a child webview `ads-window` and a popup window `signin` [A1][A2][A6][A7].
- The UI is Vue 3.5 + Vite 8 (Rolldown). The production bundle is minified, the file names are hashed (Vite default), and the whole `dist` is compiled into the executable through Tauri codegen. Brotli compression is very likely [A3][A10][A11][A12]. No UI files lie loose on disk to edit.
- `withGlobalTauri` is off and the CSP blocks inline and remote script, and `eval`. Inline `<style>` is allowed [A2]. Injected code has to arrive as a Tauri-style initialization script, through DevTools or the debug protocol, or by patching the embedded assets. That choice belongs to the injection front.
- The best anchors that survive a rebuild are string literals: Tauri command names (`plugin:settings|settings_get`), i18n message ids (`app.settings.app-version`), route names and paths, and a few `data-*` attributes. Hashed file names, scoped `data-v-*` ids and minified identifiers change with every build [A9][A13][A15][A17].
- There is no plugin, user-script or custom-CSS system. The app does have feature flags behind a hidden developer mode: click the Modrinth logo in the settings footer 6 times. The flags only toggle Modrinth's own unfinished UI [A19][A20][A21].
- Settings live in SQLite (`app.db`, table `settings`) in the app data folder. Theme and some UI state also live in webview `localStorage` [A18][A22][A23]. The patcher must not write either (AGENTS.md).
- The macOS build ships with `disable-library-validation` and `allow-dyld-environment-variables` entitlements [A26]. That is relevant to the injection front.

## 1. Shell

**Versions.** The workspace pins `tauri = "=2.11.5"` and plugins with `=` versions [A4]. A `[patch.crates-io]` block replaces tauri, tauri-build, tauri-codegen, tauri-macros, tauri-runtime, tauri-runtime-wry and tauri-utils with `github.com/tauri-apps/tauri` rev `7cc68e74` [A4]. Cargo.lock resolves tauri 2.11.5, tauri-runtime-wry 2.11.4, wry 0.56.1, tao 0.36.0, webview2-com 0.38.2 (Windows), webkit2gtk 2.0.2 (Linux), tauri-codegen 2.6.3 and tauri-utils 2.9.3 [A5]. The updater plugin comes from a Modrinth fork of plugins-workspace [A4]; the updater front covers it.

**Tauri features.** `devtools`, `macos-private-api` and `protocol-asset` are enabled on the `tauri` crate. The crate feature `custom-protocol` is on by default, and release builds add the `updater` feature [A1][A8]. `devtools` in a release build means the WebView inspector is compiled in. Whether it opens by default (F12 or right-click) depends on Tauri's default for `devtools` per webview, which the app never sets. [guess: Tauri turns it on when the feature is enabled.] The app suppresses the native context menu except on images, text inputs and selected text (`App.vue:1965-1989`) [A16].

**Plugins.** single-instance, http, os, dialog, deep-link, fs, opener, window-state (file `app-window-state.json`, `signin` excluded), and updater in release builds [A6]. Windows adds an inline plugin `window-frame` [A6]. The app's own Rust API is 22 inlined plugins (`auth`, `cache`, `import`, `jre`, `logs`, `metadata`, `minecraft-skins`, `mr-auth`, `onboarding-checklist`, `install`, `process`, `reports`, `instance` (119 commands), `settings`, `tags`, `shortcuts`, `users`, `utils`, `ads`, `files`, `friends`, `worlds`), each declared in `build.rs` with `DefaultPermissionRule::AllowAllCommands` [A7][A9].

**Windows and webviews.**
- `main`: declared in config, hidden at start (`visible: false`), `decorations: false` on Windows/Linux, overlay title bar with native decorations on macOS [A2][A14]. The frontend calls `show_window` once Vue has mounted [A6].
- `ads-window`: a child webview added to `main` with `window.add_child(WebviewBuilder::new("ads-window", …))`. It gets an initialization script `initialization_script_for_all_frames` built from `ads-consent/*.js`, a Chrome user agent and `on_new_window → Deny`. Its URL is `about:blank` on Windows and `https://modrinth.com/wrapper/app-ads-cookie` on macOS. Linux never creates it: there `init_ads_window` is an empty stub [A27]. This is the only place the app uses an initialization script. The pattern is the same one a patch would need for the main webview.
- `signin`: a `WebviewWindowBuilder` for an external OAuth URL, always on top [A28].

**Custom URI schemes.** No `register_uri_scheme` in app code (searched `apps/app` and `packages/app-lib` for `register_uri_scheme` and `register_asynchronous_uri_scheme`). Only Tauri's built-ins are in use: the app protocol from `custom-protocol` and `asset:` from `protocol-asset` [A1][A2].

**Single instance and deep links.** A second launch forwards `args[1]` to `api::utils::handle_command` and focuses `main` [A6]. The deep-link scheme is `modrinth` [A2]. `.mrpack` is a file association [A2]. On macOS deep links and opened files go through `RunEvent::Opened` and a stored initial payload [A6]. `get_opening_command` reads argv[1] [A24].

**Startup.** `main()` first runs `modrinth_sandbox::helper::run_default()`, which may return early when the process is started as a sandbox helper. It then builds a Tokio runtime and the Tauri context with `generate_context!()` [A6].

## 2. Frontend

**Stack.** Vue `^3.5.46` (lock 3.5.47), vue-router `^5.5.3` (5.6.1), Vite `^8.0.0` (8.0.3), `@vitejs/plugin-vue` 6.1.1, `@tauri-apps/api` 2.10.1, vue-i18n 10, TanStack Vue Query, Tailwind 3 [A10][A11]. The build command is `vue-tsc --noEmit && vite build` [A10].

**Entry points.** `index.html` holds `<div id="app">`, a remote `tally.so` embed script and `/src/main.js` [A12]. `main.js` creates the app, installs Vue Query, the router, i18n and the tooltip directive, and mounts on `#app` [A13].

**Router.** `createWebHistory()`, `linkActiveClass: 'router-link-active'` [A15]. Named routes:

| Path | Name |
|---|---|
| `/` | `Home` |
| `/hosting/manage/`, `/hosting/manage/:id` (+ `play`, ``, `content`, `files`, `backups`, `access`) | `Servers`, `ServerManage`, `ServerManagePlay`, `ServerManageOverview`, `ServerManageContent`, `ServerManageFiles`, `ServerManageBackups`, `ServerManageAccess` |
| `/browse/:projectType` | `Discover content` |
| `/skins`, `/screenshots` | `Skin selector`, `Screenshots` |
| `/user/:user/:projectType?` | `User` |
| `/project/:id` (+ ``, `versions`, `version/:version`, `gallery`) | `Project`, `Description`, `Versions`, `Version`, `Gallery` |
| `/instance/:id` (+ `worlds`, `share`, ``, `projects/:type`, `files`, `screenshots`, `logs`) | `Instance`, `InstanceWorlds`, `InstanceShare`, `InstanceContent`, `InstanceContentFilter`, `InstanceFiles`, `InstanceScreenshots`, `InstanceLogs` |

`/:projectType(mod|plugin|…)/:id/*` redirects to `/project/:id` [A15]. The website-style URLs that modrinth-extras matches on therefore map to `/project/:id/...` inside the app.

**State.** There is no Pinia. App-wide settings sit in a reactive singleton `useAppSettings()` (`composables/use-app-settings.ts`), filled from `settings_get` in `App.vue` [A19][A16]. Server data goes through TanStack Vue Query. DI uses `provide/inject` providers in `src/providers/` [A13].

**Talking to Rust.**
- Commands: `invoke('plugin:<plugin>|<command>', args)` from `@tauri-apps/api/core`. 307 distinct command strings are used in `apps/app-frontend/src` and `packages/ui/src`. Core commands without a plugin prefix: `initialize_state`, `show_window`, `is_dev`, `are_updates_enabled`, `restart_app`, update queue commands [A6][A9].
- App events: a single `tauri::ipc::Channel` that the frontend passes to `initialize_state`. Rust sends postcard-encoded binary `AppEvent`s over it, and the frontend decodes them in `providers/setup/app-event-codec.ts` [A6][A25]. A patch cannot subscribe to this channel without a second `initialize_state` call, which would replace the channel. [guess, based on `RwLock<Channel>` in `EventState`]
- Plain Tauri events: `edit-menu://undo|redo` (macOS menu), `ads-filled`, `ads-placeholder-click`, `game-option-locales-updated` [A16][A26].

**`withGlobalTauri: false`** [A2]. `window.__TAURI__` is absent. The bundled `@tauri-apps/api` talks to Rust through `window.__TAURI_INTERNALS__.invoke`, which Tauri injects into every webview that has IPC. [guess: Tauri 2 internals, not in this repo] An injected script in the `main` webview can therefore call any command the `core` and `plugins` capabilities allow, without importing anything.

**Embedding.** `frontendDist: ../app-frontend/dist` [A2]. `tauri-build` runs with `.codegen(CodegenContext::new())` [A7], and `generate_context!()` compiles the assets into the binary. tauri-codegen depends on `brotli` [A5]. [guess: assets are stored brotli-compressed and keyed by path, as Tauri's default `compression` feature does.] Editing UI text means patching compressed blobs inside the executable, not files on disk.

**Minify and hashing.** `build.minify: !TAURI_ENV_DEBUG` and `sourcemap: !!TAURI_ENV_DEBUG`, so release builds are minified with no source maps. Targets are `chrome105` on Windows and `safari13` elsewhere, which gives **different bundles per platform** [A3]. `rolldownOptions` sets no `output.entryFileNames` or `chunkFileNames`, so Vite's default `assets/[name]-[hash].js` naming applies, and each route is a lazy chunk [A3][A15]. [guess: Vite 8's Oxc minifier mangles local identifiers but keeps string literals and object property keys.]

## 3. Security surface for injected code

**CSP** (`tauri.conf.json:104-113`) [A2]:

| Directive | Value (short) | Effect on injected code |
|---|---|---|
| `default-src` | `'self' customprotocol: asset:` | Fallback for anything unlisted (for example `worker-src` and `object-src`). |
| `script-src` | `'self'`, `js.stripe.com`, `widget.intercom.io`, `js.intercomcdn.com`, `tally.so/widgets/embed.js` | No `'unsafe-inline'`: injected `<script>` text and `on*=` attributes are blocked. No `'unsafe-eval'`: `eval` and `new Function` are blocked. A `<script src>` works only from the app's own origin or those hosts. |
| `style-src` | `'unsafe-inline' 'self'` | Injected `<style>` elements and inline `style=` work. A CSS-only patch is not blocked by the CSP. |
| `connect-src` | `ipc:`, `http://ipc.localhost`, `*.modrinth.com`, `*.nodes.modrinth.com`, Sentry, mclo.gs, Stripe, Intercom, two Tailscale test hosts, papermc, purpurmc, `'self' data: blob:` | `fetch` from page context only to these hosts. Other APIs need the `http` plugin, whose scope is similar [A8]. |
| `img-src` | `https:` … `asset:` `blob:` `data:` | Any HTTPS image loads. |
| `font-src` | `cdn.modrinth.com/fonts/`, `js.intercomcdn.com` | |
| `frame-src` | modrinth.com, staging, `localhost:3000`, YouTube, Discord, tally, Stripe, Intercom, `'self'` | Iframes only to those. |
| `media-src` | `'self' https://*.githubusercontent.com` | |

Tauri hashes every frontend `.js` and `.mjs` asset at build time and adds the hashes to `script-src`. External scripts (`script[src^='http']`) and `<style>` elements get a runtime nonce in `script-src` and `style-src` [A34]. 06 counts 694 script hashes in 0.25.0 [A35]. [guess: Tauri serves the CSP as a response header of the app protocol. A page CSP does not apply to WebView2 `AddScriptToExecuteOnDocumentCreated` scripts, to WebKit user scripts, or to the DevTools console. The `ads-window` initialization script works under this model.] The CSP sits inside the binary's embedded config, so changing it is a binary patch.

**Capabilities** (`apps/app/capabilities/`) [A8]:
- `core` (local, window `main`): `core:default` plus window create, maximize, minimize, show, hide, close, set-decorations, start-dragging, and `core:webview:allow-set-webview-zoom`.
- `plugins` (local, window `main`): dialog open/confirm/save, `opener:default`, os info, deep-link, window-state, `http:default` scoped to Modrinth hosts, mclo.gs, papermc, purpurmc, localhost:8000/8080 and Tailscale hosts. `fs` read-dir, read-file, read-text-file, stat and exists, scoped to `$APPDATA|$APPCONFIG|$CONFIG/profiles/**` (instances dir added at runtime, `main.rs:45`). It also grants `<plugin>:default` for all 22 app plugins, so every app command is open to `main`.
- `ads` (remote, `https://modrinth.com/*` and `http://localhost:3000/*`, webview `ads-window`): `ads:default` only.
- `updater` (local, `main`): `updater:default`. Release builds list it in `tauri-release.conf.json` [A29].
- `signin` has no capability, so no IPC there.

So code running in `main` has the full app API (settings, instances, files, process launch). Code running in `ads-window` has only the `ads` commands, and only while the page origin is modrinth.com.

**Asset protocol scope.** Static: `$APPDATA|$APPCONFIG|$CONFIG/caches/icons/*` and `…/profiles/*/saves/*/icon.png` [A2]. Runtime additions: caches dir, caches/icons and icon dir, all recursive (`main.rs:39-44`) [A6]. Injected code cannot use `asset:` to load a file of its own unless that file sits inside those folders, and the patcher may not write there.

## 4. Settings, flags, theme, developer mode

**Store.** SQLite `app.db` in the settings dir, which is `THESEUS_CONFIG_DIR` or `dirs::data_dir()/ModrinthApp`: `%APPDATA%\ModrinthApp`, `~/Library/Application Support/ModrinthApp`, `~/.local/share/ModrinthApp` [A18][A22]. One-row table `settings`, created in `20240711194701_init.sql` and extended by later migrations [A23]. Read and written only through `plugin:settings|settings_get` / `settings_set` [A9][A19]. The columns map to the `Settings` struct (`settings.rs:11-95`). Theme, locale, app zoom, default page, sidebar options, instance tab toggles, telemetry, `personalized_ads`, `discord_rpc`, `developer_mode` and `feature_flags` (JSON) are all there [A18].

**Webview storage.** `use-theme.ts` keeps the preferred theme in `localStorage`, and so do the update-prompt state, survey display dates, the pride-banner dismiss flag and some library view state [A22b]. [guess: on Windows this sits in the WebView2 user-data folder under `%LOCALAPPDATA%\ModrinthApp\`.]

**Feature flags.** Frontend defaults (`use-app-settings.ts:3-18`): `project_background`, `page_path`, `server_project_qa`, `show_version_environment_column`, `server_ram_as_bytes_always_on`, `always_show_app_controls`, `pride_fundraiser` (on), `i18n_debug`, `localhost_sign_in`, `sandbox_install_ctas`, `app_zoom`, `use_local_youtube_embeds`, `filter_sidebar_redesign` (on), `project_sidebar_redesign` [A19]. The Rust `FeatureFlag` enum differs (`settings.rs:105-124`). It adds `servers_in_app`, `show_sync_instances_update_modal`, `large_ad_slot` and `sidebar_redesign`, and lacks `show_version_environment_column` and `sandbox_install_ctas` [A18]. On read, any unknown key makes the whole map fall back to empty (`settings.rs:229-233`) [A18]. [guess: setting a flag missing from the Rust enum makes `settings_set` fail to deserialize.]

**How to switch flags.** Open Settings and click the Modrinth logo in the modal footer 6 times. That toggles `developer_mode` (`app-settings-modal/index.vue:308-315`) [A20]. A "Feature flags" entry then appears in the account menu (`App.vue:1350-1356`) and opens `feature-flag-settings.vue`. That page lists every key of `DEFAULT_FEATURE_FLAGS` with a toggle and saves through `settings_set` [A16][A21].

**Usefulness for us.** The flags only gate Modrinth's own work-in-progress UI. None removes ads or adds an extras-style feature. `pride_fundraiser` hides a campaign banner. `large_ad_slot` (Rust only) changes ad size, and ads are the ads front's topic. Developer mode is not a hook for us.

**Theme system.** `<html>` gets one class out of `dark-mode`, `light-mode`, `oled-mode` and `retro-mode` (`use-theme.ts:102-106`), and component CSS keys off those classes [A22b]. Themes are fixed in a Rust enum (`settings.rs:469-500`), so a user theme cannot be added through settings [A18].

## 5. Existing extension points

- **Plugins, user scripts, custom CSS:** none. Searched `apps/app`, `apps/app-frontend/src` and `packages/app-lib/src` for plugin loading, user CSS and script loading. Only the `ads-window` initialization script exists, and it is compiled in [A27].
- **Environment variables read at runtime:** `MODRINTH_EXTERNAL_UPDATE_PROVIDER` (turns off in-app updates), `THESEUS_CONFIG_DIR` (moves the settings dir and `app.db`), `THESEUS_DB_BACKUP_DIR`, `RUST_LOG` (only in debug builds; release builds log to files), `JAVA_HOME`/`PATH` (Java detection), `FLATPAK_ID`/`HOST_XDG_DATA_HOME` (import paths) [A6][A22][A24c]. All `MODRINTH_*` URLs (`MODRINTH_API_URL`, `MODRINTH_URL`, `MODRINTH_SOCKET_URL`, …) are `env!()` compile-time values in Rust, and `import.meta.env.MODRINTH_*` values are baked in by Vite at build time. Neither can be changed at runtime [A24c][A3][A30].
- **Command line:** only `argv[1]`, treated as a deep link or a file path [A24]. No flags.
- **Debug build:** `is_dev` returns `cfg!(debug_assertions)`. The installed app is a release build [A6]. Startup tracing (`helpers/startup-debug`) and the Vue render tracker are behind `import.meta.env.DEV` and are stripped in production [A13].
- **Webview-level hooks (not the app's own):** [guess] WebView2 reads `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` and similar variables. On macOS the entitlements allow `DYLD_*` variables and unsigned libraries [A26]. These belong to the injection front and need checking there.

## 6. Stable hooks, ranked

1. **Tauri command names and plugin ids** (`plugin:settings|settings_get`, `plugin:ads|init_ads_window`, `plugin:instance|…`). They are a contract between Rust `build.rs` permissions and the JS, and appear as plain string literals in the bundle [A9]. They change only when Modrinth renames an API.
2. **i18n message ids** (`app.settings.app-version`, `app.ads-consent.title`, `app.settings.developer-mode-button.label`). They come from `defineMessages` and the locale JSON files and are kept as string keys [A16][A20]. Ids are meant to be stable for Crowdin. Text is not, and it differs per locale, so anchor on ids, never on visible text.
3. **Route names and paths** (`Project`, `Versions`, `InstanceContent`, `/project/:id`). These are literals in `routes.js` and readable at runtime from the router [A15]. [guess: Vue 3 sets `__vue_app__` on the mount element `#app` in production too, which gives access to `$router`.]
4. **Vue component names (`__name`).** `<script setup>` components get a `__name` from their file name, so the 0.25.0 production bundle holds 522 unique `__name` values, 377 of them PascalCase; a sample of 30 all match `.vue` file names in the source [A35]. They change when Modrinth renames a file.
5. **Explicit `data-*` attributes** (`data-library-instance-card`, `data-screenshot-card`, `data-library-page-background`, `data-tab`, `data-modal-content`, `data-pyro-server-listing`) and `aria-label`s built from i18n ids. Few exist, but they are written deliberately [A31].
6. **Tailwind utility classes and plain class names in templates** (`router-link-active`, `text-brand`). Literal, but they change with any restyle.
7. **DOM structure, element order, component nesting.** Changes often.
8. **Unstable, do not use:** hashed chunk file names, scoped CSS `data-v-xxxxxxxx` (31 of 195 app SFCs and 107 of 492 UI SFCs use scoped styles; [guess] plugin-vue derives the id from the file path plus source in production, so any edit to the file changes it), minified variable and function names, chunk boundaries, byte offsets [A3][A31].

Only 9 app SFCs and 3 UI SFCs declare an explicit `name` option [A31]; the `__name` values above come from the file names, not from that option [A35].

Practical consequence: a patch that runs at runtime and finds its targets through command names, route names, i18n ids and `data-*` attributes survives updates much better than a byte patch of the minified bundle. A byte patch would need regex anchors on string literals and must re-locate itself in every release, and per platform, because the build targets differ [A3].

## 7. Platform differences in the shell

| Area | Windows | macOS | Linux | Source |
|---|---|---|---|---|
| Webview engine | WebView2 (webview2-com) | WKWebView | WebKitGTK (webkit2gtk) | [A5] |
| Main window | `decorations: false`, custom frame, extra `window-frame` plugin, window state also saves decorations | native decorations, overlay title bar, traffic lights at 15,26, native app menu that emits `edit-menu://*` | `decorations: false`, no window shadow | [A2][A6][A14][A26] |
| Binary name | `Modrinth App` | `Modrinth App` | `ModrinthApp` | [A2][A32] |
| JS build target | `chrome105` | `safari13` | `safari13` | [A3] |
| Deep links | `deep-link://new-url` listener and single-instance argv | stored initial payload plus `RunEvent::Opened` for files | as Windows | [A6][A24] |
| Ads webview | starts at `about:blank`, controlled over WebView2 (`SetIsVisible`, DevTools protocol calls), occlusion check | starts at ad URL, show/hide, occlusion check | never created: `init_ads_window` is an empty stub | [A27][A33] |
| Updater | plugin always linked; `updater` feature in release builds | as Windows | plugin always linked, the extra `optional` entry for Linux changes nothing | [A1] |
| Entitlements | n/a | `disable-library-validation`, `allow-dyld-environment-variables`, camera, mic | n/a | [A26] |
| WebView2 corrupt dialog | yes | no | no | [A6] |

## Open questions

- Is DevTools reachable in the shipped release (F12, Ctrl+Shift+I, right-click Inspect on an image)? Settle by reading `tauri-runtime-wry` at rev `7cc68e74` for the `devtools` default, or by one manual check on the installed app with the owner's go.
- How exactly does Tauri store embedded assets (compression, key format, where in the PE, Mach-O or ELF)? Settle by reading `tauri-codegen` at rev `7cc68e74` (`embedded_assets.rs`), then inspecting a copy of the installed exe.
- Is `window.__TAURI_INTERNALS__` present and writable in `main`, and are there IPC origin checks a foreign initialization script would trip? Settle from Tauri `core/tauri/scripts/` at the pinned rev.
- Does plugin-vue 6.1.1 compute scoped ids from path plus source in production? Settle from that package's source, or by searching the shipped bundle.
- Does `settings_set` reject a flag missing from the Rust enum (`show_version_environment_column`, `sandbox_install_ctas`)? Settle by reading serde's behaviour for `HashMap<enum, _>` keys, or by a dev build.
- The 0.25.0 install was not compared against commit `1fad8eee`. The route list and flags may differ slightly in the shipped version.

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
