# 03 - How the Modrinth App shows ads, and where a user-side patch can switch them off

Front R3. Source: `modrinth/code` at commit `1fad8eee` (2026-12-21), read locally. No web sources.

## Bottom line

- The ad is a separate native child webview labelled `ads-window`, added to the main window by the Rust command `init_ads_window`. It loads `https://modrinth.com/wrapper/app-ads-cookie` with a fake Chrome user agent and an injected consent/click script [D1][D2]. It is a native layer, so CSS in the app UI cannot hide it.
- The app UI decides when to create it: `showAd = sidebarVisible && !hasPlus && credentials !== undefined && !offline` [D10]. Modrinth+ users never get the webview, and the app already has a complete "no ads" code path for them.
- Under the ad sits a house ad (Modrinth Hosting picture plus an "Upgrade to Modrinth+" link) in the sidebar, which is also the reserved slot [D12][D13].
- Cleanest patch: make the frontend take the Plus path for ads (force `showAd` and `adConsentAvailable` to false and the sidebar to its 300 px width). The webview is then never created, the slot and paddings collapse, and the consent UI disappears [D10][D11][D14].
- No other app feature depends on the ad webview. Sign-in, links and telemetry do not go through it. No code in the repo notices a hidden or blocked ad and reacts [D1][D16][D18].
- Linux never creates the ad webview (`init_ads_window` is an empty stub there), but still shows the house ad and the wider sidebar [D1].
- Open risk for the plan: the page `/wrapper/app-ads-cookie` is not in this repo, so the third-party scripts that actually run are only known from an older-looking page `promo-frame.html` [D20].
- Self-promotion and upselling beyond the ad (Modrinth+, Hosting, surveys, news) are inventoried in [07-upsell.md](07-upsell.md).

## 1. Rust side

### Registration

- The ads code is a Tauri plugin named `ads`, built in `apps/app/src/api/ads.rs` and registered in `main.rs` with `.plugin(api::ads::init())` [D1][D3].
- `build.rs` declares 16 commands with `AllowAllCommands` [D4]: `init_ads_window`, `hide_ads_window`, `update_ads_window_hold`, `show_ads_consent_ui`, `expand_ads_consent_webview`, `open_ads_consent_preferences`, `finish_ads_consent_flow`, `should_show_ads_consent_popup`, `perform_ads_consent_action`, `record_ads_click`, `open_link`, `get_ads_personalization`, `get_ads_debug_state`, `report_ads_debug_state`, `set_ads_filled`, `open_ads_placeholder`.
- Capability `ads` (`capabilities/ads.json`) gives `ads:default` to remote pages on `https://modrinth.com/*` and `http://localhost:3000/*`, only inside the webview `ads-window` [D5]. So the remote ad page can call the ads commands, and nothing else. The main webview gets `ads:default` through `capabilities/plugins.json` [D5]. `tauri.conf.json` enables the capabilities `ads`, `core`, `plugins` [D5].
- The occlusion modules are compiled only on their platform: `ads_occlusion_macos` for macOS, `ads_occlusion_windows` for Windows [D3].

### State (`AdsState`)

Kept in a `RwLock` managed by the plugin [D1, ads.rs:11-24, 297-310]:
`shown` (starts true), `visibility_holds` (counter), `consent_required`, `consent_notification_enabled`, `consent_overlay_shown`, `occluded`, `last_click`, `malicious_origins`, `pending_debug_state`, `size` (`Small` 300x250 or `Large` 336x280 CSS px), and on non-Linux `size_reload_generation`.

The webview should be visible when `shown && (visibility_holds == 0 || consent_overlay_shown)` [D1, ads.rs:51-53], and additionally not minimized and not occluded (unless the consent overlay is up) [D1, ads.rs:480-491].

### Creation (`init_ads_window`, ads.rs:503-721)

- Arguments: `dpr`, `override_shown`, `size`. `override_shown = true` sets `shown = true` [D1, ads.rs:516-518].
- If `ads-window` exists, it only re-syncs position and visibility. A size change schedules a reload of the ad page one second later [D1, ads.rs:520-525, 728-753].
- Otherwise it calls `window.add_child(WebviewBuilder::new("ads-window", url), position, size)` on the main window [D1, ads.rs:558-579]. Builder settings:
  - Initial URL: `about:blank` on Windows, `AD_LINK` = `https://modrinth.com/wrapper/app-ads-cookie` on macOS [D1, ads.rs:43, 552-556]. Linux never gets here (see the stub below).
  - `initialization_script_for_all_frames`: the eight files in `api/ads-consent/` concatenated into one IIFE [D1, ads.rs:538-550][D6].
  - `user_agent(ADS_USER_AGENT)`: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ... Chrome/128.0.0.0 Safari/537.36 ModrinthApp/<version> (Modrinth App)`. The source comment says this is for the ad provider; it also names Aditude [D1, ads.rs:56-62, 561-565]. macOS sends this Windows string too.
  - `zoom_hotkeys_enabled(false)`, `transparent(true)`, every `window.open` / new window is denied [D1, ads.rs:566-570].
- Windows only, after creation [D1, ads.rs:583-649]:
  - Sets the WebView2 profile's tracking prevention to `NONE` (`configure_ads_cookie_settings`, ads.rs:100-134). The profile is shared with the main webview: Tauri keys each web context by the webview's data directory, neither app webview sets one, and on Windows both default to the app's local data folder, so `main` and `ads-window` use the same context and profile [D21].
  - Sends DevTools `Emulation.setUserAgentOverride` with Chrome 128 client hints plus a `Modrinth App` brand, then navigates to `AD_LINK` [D1, ads.rs:70-98, 597-636].
  - Mutes the webview (`ICoreWebView2_8::SetIsMuted(true)`).
- A commented-out loop that polls `document.hidden` is left in the file [D1, ads.rs:660-710].
- On Linux the command is `pub async fn init_ads_window() {}` with the comment `TODO: make ads work on linux` [D1, ads.rs:723-726].

### Size and position

- Normal: bottom-right corner of the main window's outer size, `300x250` or `336x280` times the device pixel ratio [D1, ads.rs:406-425].
- Consent overlay: the full window below a 48 px title bar [D1, ads.rs:44, 427-441].
- Hidden: moved to `(-1000, -1000)`, `hide()`, and `SetIsVisible(false)` on Windows [D1, ads.rs:492-498].
- Show/hide helper: Windows uses the WebView2 controller `SetIsVisible`; macOS uses `webview.show()/hide()`; Linux does nothing [D1, ads.rs:136-161].

### Background tasks started at plugin setup

- Every 5 minutes, if shown, not held, no consent pending and not occluded: navigate `ads-window` to `AD_LINK` again. Source comment: "to mitigate memory leak issues" [D1, ads.rs:312-340].
- On every main-window event: sync visibility. When the main window is minimized it hides **all** webviews of the app, the main UI webview included, and shows them again on restore [D1, ads.rs:235-292, 342-368]. This lives in the ads plugin, so removing the plugin would also remove this minimize handling for the main webview.
- Windows and macOS: every 200 ms, compute occlusion and update visibility [D1, ads.rs:204-233, 370-381].

### Occlusion code

- Purpose (guess from the code, no comment states it): hide the ad while other windows cover it, so it is not shown when the user cannot see it. Threshold: 50 % of the ad area [D1, ads.rs:48-49].
- Windows: walks the z-order from `GetTopWindow` down with `GetWindow(GW_HWNDNEXT)` until it reaches the app's own root window. Windows of the same process are skipped. A window counts if visible, not minimized and not DWM-cloaked; rects come from `DWMWA_EXTENDED_FRAME_BOUNDS` or `GetWindowRect` [D7, ads_occlusion_windows.rs:11-77, 105-119].
- macOS: `CGWindowListCopyWindowInfo` with on-screen-above-window; skips own process, owner `WindowManager`, layers other than 0, and fully transparent windows [D8, ads_occlusion_macos.rs:18-127, 184-186].

### Other commands

- `update_ads_window_hold(acquire, dpr)`: increments or decrements `visibility_holds` (the ad hides while any modal, survey, image viewer or fullscreen element is open) [D1, ads.rs:755-786].
- `hide_ads_window(reset)`: with `reset = true` sets `shown = false`, closes the consent overlay, hides the webview and emits `AdsConsentRequired(false)`. It does not destroy the webview [D1, ads.rs:788-812].
- Consent: `show_ads_consent_ui`, `expand_ads_consent_webview`, `open_ads_consent_preferences`, `finish_ads_consent_flow` (reloads the ad after consent), `should_show_ads_consent_popup`, `perform_ads_consent_action('accept'|'reject'|'manage')` which evals `window.modrinthPrivacy.adsConsentAction(...)` in the ad webview [D1, ads.rs:814-964].
- Clicks: `record_ads_click` stores the time; `open_link(path, origin)` opens the URL in the system browser only if a click was recorded less than 100 ms earlier and the origin is not on the `malicious_origins` list; otherwise logs `Malicious click: {path} origin {origin}` at info level and blocks that origin [D1, ads.rs:966-1002].
- `get_ads_personalization`: returns the `personalized_ads` app setting [D1, ads.rs:1004-1008][D17]. No caller in the repo; the remote page is the only possible caller (guess).
- `get_ads_debug_state` / `report_ads_debug_state`: asks the ad page for the advertiser domain, creative id and click URL, 3 s timeout [D1, ads.rs:1010-1046][D6, debug-state.js:120-160].
- `set_ads_filled(filled)` and `open_ads_placeholder()`: forward to the main window as Tauri events `ads-filled` and `ads-placeholder-click` [D1, ads.rs:1048-1070].
- Logging: only `tracing` warnings/errors about WebView2 setup, hold underflow, and the malicious-click line. Nothing is sent to Modrinth from the Rust side [D1].

### Injected script (`api/ads-consent/*.js`)

Runs in every frame of the ad page [D6]:
- Mutes all `audio`/`video` elements and AudioContext; removes a media element after it unmutes itself more than 5 times (`media.js:52-61`).
- Captures every click: posts `{modrinthAdClick: true}` to the top frame, rewrites link clicks and `window.open` into `{modrinthOpenUrl: url}` posted to `https://modrinth.com` (`bridge.js:1-26`, `index.js:139-169`). The listener for these messages is not in the script; it must be in the remote page (see section 3).
- Consent: hooks the IAB TCF (`__tcfapi`), USP (`__uspapi`) and GPP (`__gpp`) APIs of the InMobi/Quantcast CMP (`qc-cmp2-*` selectors), hides the CMP's own popup and asks the app to show its own notification, or expands the webview into an overlay as fallback (`cmp.js`, `controller.js`, `bridge.js:28-46`, `index.js:26-60`).
- Fill detection: an ad counts as filled when `.tudeserve-wrap`, a `google_ads_iframe_*` iframe or an `aditude-video-ad` player is showing in `#modrinth-rail-1`; reports via `set_ads_filled` (`index.js:12-13, 95-106`).
- Placeholder clicks (no ad filled) go to `open_ads_placeholder` (`index.js:116-159`).
- Exposes `window.modrinthPrivacy.adsConsentAction`, `adsReopenConsentPreferences`, `adsReportDebugState` (`index.js:171-174`).

## 2. Frontend side (`apps/app-frontend`, `packages/ui`)

### Who decides

- `App.vue` [D10]:
  - `hasPlus = credentials.user && (hasMidasBadge(user) || hasActivePride26Midas(...))` (lines 343-348). Midas badge = bit 0 of `user.badges` [D19].
  - `showAd = sidebarVisible && !hasPlus && credentials !== undefined && !offline` (lines 359-361). `offline` follows `navigator.onLine` (lines 351-357).
  - `adConsentAvailable = credentials !== undefined && !hasPlus` (line 362).
  - `sidebarVisible = sidebarToggled || forceSidebar`; the sidebar is forced on `/browse`, `/project`, `/user` routes (lines 254-260).
  - Watcher (lines 1402-1417): when `showAd`, `init_ads_window(true)`; otherwise `hide_ads_window(true)` and, if `adConsentAvailable`, `init_ads_window()` anyway. **So a non-Plus user with the sidebar hidden or offline still gets the ad webview created and the ad page loaded, off-screen**, to keep the consent flow working.
  - Both values are published through `providePageContext({ showAds, adConsentAvailable })` [D10, lines 363-367][D15].
- Signed-out users have `credentials === null` (not `undefined`), so they see ads too (guess from the condition; `undefined` appears to mean "still loading").

### Who calls the Rust commands

- `helpers/ads.js` wraps the commands; `init_ads_window` sends `dpr` and `useSidebarSize().adSize` [D9].
- Holds (ad hidden while something covers it): every modal through `provideModalBehavior({ onShow: take_ads_window_hold, onHide: release_ads_window_hold })` (`App.vue:379-383`), fullscreen (`App.vue:223-240`), the image viewer (`providers/setup/image-viewer-editor.ts:8-18`), the survey popup (`components/ui/SurveyPopup.vue:99-131`) [D10][D11]. The `showAdOnClose` prop on modal wrappers is marked deprecated and unused [D11].
- Consent notification: `handleAdsConsentRequired` adds a non-dismissible popup with Manage / Reject / Accept buttons (`App.vue:658-701`), driven by the `ads_consent_required` app event and `should_show_ads_consent_popup` on mount (`App.vue:308, 529`) [D10][D18].
- Settings: Privacy shows "manage ad consent" only if `adConsentAvailable` and calls `open_ads_consent_preferences` (`privacy-settings.vue:19, 78, 124`); Troubleshooting has "copy ad details" via `get_ads_debug_state` (`troubleshooting-settings.vue:35, 187-215`); that section is always shown, and its button is only disabled when `!adConsentAvailable` (`troubleshooting-settings.vue:287`) [D11].

### Layout slot and the house ad

- `app/shell/sidebar/index.vue` renders `<Promotion v-if="showAd">` at the bottom of the right sidebar (line 160). When `showAd` it also adds bottom padding to the teleport target and the news list and shows a bottom fade sized to the upgrade link (lines 40-45, 115, 145, 155-156) [D12].
- `app/shell/sidebar/promotion.vue` [D13]:
  - An "Upgrade to Modrinth+" link to `https://modrinth.plus?app`, placed above the slot.
  - The slot `div.ad-parent` holding a router-link to `/hosting/manage` with `https://cdn.modrinth.com/hosting-oct-26-{light,dark}.webp`, aspect 6/5, width `--right-bar-width`. This is the house ad the transparent webview sits on; it becomes `invisible` when `ads-filled` is true.
  - Calls `init_ads_window()` on mount, window resize, DPI change and ad size change, so the native webview follows the layout.
  - Listens to `ads-placeholder-click` and routes to `/hosting/manage`.
- `app/shell/sidebar/sidebar-size.ts` [D14]: sidebar width is 300 px, or 336 px when the window is at least 1136 px wide **and** the user has no Plus; ad size `large` follows. The wider sidebar exists only to fit the large ad.
- `download-manager-panel.vue:111` subtracts 250 px from the panel's max height when `showAds` [D11].
- Account menu entry "Upgrade to Modrinth+" (`id: 'plus'`, see `07-upsell.md`) is shown when `!hasPlus` (`App.vue:1335-1343`) [D10].
- `packages/ui` only consumes `--right-bar-width` and the page context; no ad logic of its own [D15].

## 3. Remote side

- The app loads exactly one URL: `https://modrinth.com/wrapper/app-ads-cookie` [D1, ads.rs:43]. Hosts reached after that come from that page.
- **Not found**: the `/wrapper/app-ads-cookie` route is not in `apps/frontend` (searched `src/pages`, `src/public`, `nuxt.config.ts` route rules, and the whole repo for `app-ads`). It is served from somewhere outside this repo (guess).
- The closest page in the repo is `apps/frontend/src/public/promo-frame.html`, title "Modrinth App Ad" [D20]. It loads `/inmobi.js` (InMobi CMP), `https://cadmus.script.ac/.../script.js`, `https://dn0qt3r0xannq.cloudfront.net/modrinth-.../prebid-load.js` (Aditude "tude" Prebid wrapper) and preloads `https://www.googletagservices.com/tag/js/gpt.js`. It fills `#modrinth-rail-1` with slot `pb-slot-square-2` or `pb-slot-square-large` (window ≥ 336 px), targeting `location: app`. Its message listener that would call `record_ads_click` / `open_link` is commented out, and it calls a command `scroll_ads_window` that no longer exists. So it is probably an older version of the live wrapper (guess). The element id `#modrinth-rail-1` matches what the injected script expects [D6][D20].
- Consent: TCF/USP/GPP through the InMobi/Quantcast CMP, restyled and driven from the app as described above [D6]. The USP check matches the CMP's location against its jurisdictions (`cmp.js:268-290`).
- Link to other functions: the ad webview gets only the `ads` command set [D5]. It sends the app version in its user agent [D1]. No link to app telemetry, analytics or auth was found: the sign-in flow uses its own `signin` window (`api/auth.rs:100`), and no app-frontend analytics call mentions ads [D16]. Cookies: the page name says "cookie" and Windows turns tracking prevention off for the profile; what cookies it sets is not visible in the repo.

## 4. Dependencies

- Nothing outside the ads code needs `ads-window` to exist. Every ads command checks `app.webviews().get("ads-window")` and returns `Ok` when it is missing [D1, ads.rs:469-471, 821, 848, 871, 896, 959, 1016]. The occlusion and refresh loops do nothing without it [D1, ads.rs:169, 331].
- `EventState::get_main_window` uses `get_window("main")` because the ads child makes the main window multi-webview [D18, event/mod.rs:93-99]. That lookup also works with a single webview, so nothing breaks without the ad.
- What changes without the webview: no consent notification, "manage ad consent" does nothing, "copy ad details" shows "no ad loaded", the house ad stays visible (never `invisible`) and is clickable directly, because nothing covers it [D10][D11][D13].
- Keep the ads **plugin** loaded: its window-event handler also hides and restores the main webview on minimize [D1, ads.rs:286-291]. Removing the plugin or its permission would also break the main window's calls to the ads commands (errors on every modal open; guess, from the frontend calling them unconditionally).
- Detection of hidden or blocked ads: none found in the repo. Occlusion only hides the webview and reports nothing; the malicious-click list only blocks opening links; `ads-filled = false` only shows the house ad [D1][D6]. The remote page could report fill rates on its own; not visible here.

## 5. Intervention points, cleanest first

Note for every frontend option: in the installed app the frontend is bundled into the executable (Tauri embeds `frontendDist`; how it is stored and how a patch reaches it is another front's question). Names below are source names; in the shipped minified bundle they are mangled, so anchors must use the string literals listed.

**1. Take the Plus path in the frontend.** Force `showAd` and `adConsentAvailable` to false, and pass `true` as `hasPlus` to `useSidebarSize` (`App.vue:343-362`, `sidebar-size.ts:13`) [D10][D14].
- Effect: webview never created, `<Promotion>` not rendered, paddings and fade gone, sidebar 300 px, consent popup and the Privacy consent entry hidden, the Troubleshooting "Copy ad details" section still shown with its button disabled, download panel uses full height. The vendor's own tested no-ads state.
- Do **not** force `hasPlus` itself to true globally: it also hides the "Upgrade to Modrinth+" account menu entry (fine) but is a broader lie than needed; forcing the two computeds is enough. Forcing `hasPlus` is acceptable if a single toggle is wanted, since all its uses are ad/upsell UI [D10].
- Layer: frontend JS. Stability: medium. The conditions moved between files before (guess from the shell refactor into `app/shell/`). Anchor: the watcher that calls `plugin:ads|init_ads_window` and `plugin:ads|hide_ads_window`. The media query is not a safe literal anchor: the source builds it from the constant `LARGE_SIDEBAR_MIN_WINDOW_WIDTH` in a template literal (`sidebar-size.ts:7,12`) [D14], and the 0.25.0 bundle keeps it that way (a minified constant `1136` plus `` `(min-width: ${…}px` ``), so the string `(min-width: 1136px)` does not appear.
- Detect moved anchor: the bundle no longer contains `plugin:ads|init_ads_window`, or the `!hasPlus` pattern next to `navigator.onLine` is not found once.

**2. Make the frontend command wrappers no-ops plus layout cleanup.** Replace `init_ads_window` in `helpers/ads.js` with an immediate return [D9], hide `.ad-parent` and the upgrade link, drop the paddings, and pin the sidebar at 300 px [D12][D13][D14].
- Effect: same as 1 for the ad; the cleanup has to be done by CSS overrides (`.ad-parent`, the `a[href^="https://modrinth.plus?app"]` inside the sidebar, the inline `padding-bottom` styles, `--right-bar-width`).
- Layer: frontend JS + CSS. Stability: high for the command string (it is also the Rust ACL name [D4]), medium for the CSS selectors (Tailwind classes, inline styles).
- Detect: string `plugin:ads|init_ads_window` missing; `.ad-parent` missing.

**3. Intercept the IPC call in the main webview.** `window.__TAURI_INTERNALS__.invoke` cannot be wrapped by a script that runs after Tauri's init scripts: it is defined non-writable and non-configurable [D22]. The interception point is the `fetch` layer: Tauri's IPC sends each command through the global `fetch`, so a document-start `fetch` wrapper can answer `plugin:ads|init_ads_window` with a response carrying the header `Tauri-Response: ok` and a JSON body. A rejected `fetch` makes Tauri replay the call over `window.ipc.postMessage` (the ad webview is then still created) and send all later IPC that way; a response without that header rejects the `invoke` promise [D22]. Needs the same layout cleanup as 2.
- Layer: runtime script injection into the main webview (mechanism is another front's question). Stability: high; depends on Tauri's IPC protocol (custom-protocol `fetch`, the `Tauri-Response` header) and the command name.
- Side effect: Tauri's IPC protocol is not a public API and can change with a Tauri version.

**4. Rust binary: neutralise the ad URL or the command.** Overwrite the bytes of `https://modrinth.com/wrapper/app-ads-cookie` (43 bytes) with a same-length `about:blank#...` string, or patch `init_ads_window` to return early [D1, ads.rs:43, 505].
- Effect of the URL patch: the webview still exists, transparent and empty, on top of the house ad; clicks on the house ad would be swallowed (guess: the injected click forwarder may not run on `about:blank`). Needs the layout cleanup too, and the webview still covers part of the sidebar.
- Layer: Rust binary. Stability: string patch is easy to anchor (search the literal), function patch is not. Breaks the Windows Authenticode signature and the macOS code signature; macOS will refuse a modified signed app unless re-signed (guess, standard platform behaviour).
- Detect: the literal is not found exactly once.

**5. Block the ad hosts at network level** (hosts file, DNS filter): the third-party hosts from [D20]. `modrinth.com` itself cannot be blocked: the app uses it for API and site traffic (`tauri.conf.json` CSP `connect-src` lists `https://modrinth.com`) [D5].
- Effect: the wrapper page loads with nothing filled; the house ad shows; the webview, consent flow and 5-minute reloads keep running. Host list is uncertain because the live wrapper is not in the repo, and it affects every browser on the machine.
- Layer: OS network. Dirtiest: system-wide, incomplete, no layout cleanup.

Not an option: CSS alone in the app UI. The ad is a native child webview drawn above the DOM, so hiding `.ad-parent` only hides the house ad under it [D1][D13].

## 6. Per platform

| Platform | Ad webview | Differences |
|---|---|---|
| Windows | Yes (WebView2) | Starts at `about:blank`, then DevTools UA + client-hints override, then navigates; tracking prevention off; muted natively; occlusion by Win32 z-order walk [D1][D7] |
| macOS | Yes (WKWebView) | Loads `AD_LINK` directly with the Windows Chrome UA string; muting only by script; show/hide via `webview.show/hide`; occlusion via CGWindowList [D1][D8] |
| Linux | No | `init_ads_window` is an empty stub; the house ad, upgrade link, 336 px sidebar and paddings are still shown because the frontend logic is the same [D1][D10][D13] |

For Linux the only useful patch is the layout part of option 1 or 2.

## Open questions

- What does the live `https://modrinth.com/wrapper/app-ads-cookie` load, and does it report fill or block state back to Modrinth? Settles by fetching the page once (another front, with the web rules) and diffing against `promo-frame.html`.
- How is the frontend bundle stored in the installed 0.25.0 executable, and can a script be injected at runtime instead of rewriting it? Decides whether options 1-3 are practical. Settles by the install-analysis front.
- Does the injected script run on `about:blank` (relevant only for option 4)? Settles by reading wry's `initialization_script_for_all_frames` handling.

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
