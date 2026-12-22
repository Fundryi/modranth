# Plan

Eight phases, P0 to P7, in this order. Each phase starts only when the previous one is done, except where its entry condition says otherwise.
P0 proves the Windows hook in a VM with dummy artefacts. P1 to P3 build and release Windows v1 (promotion removal). P4 adds Linux, P5 the extras ports, P6 macOS, P7 the features that need third-party hosts.
Test numbers T1 to T24 are defined in [DESIGN.md](DESIGN.md#tests), with their results. Scope is in [SCOPE.md](SCOPE.md).
No dates and no estimates.

## P0 Windows prototype in a VM

**Status:** met: the proxy DLL `pdh.dll` loads with the stock app on every start route tried (Start menu, desktop shortcut, `modrinth://` link, `.mrpack`, second start), its script runs before the app's entry module in the main webview, also after a real update, and the second start injects nothing; the ads prototype ran in the VM with both strategies; T1 to T18 have a recorded result in DESIGN. Open: Smart App Control (T6, deferred); Windows 10 (no test image); the checks that need an account (game launch, signed-in states); the "Reload" relaunch path of the updater.

**Goal:** prove that a proxy DLL loads with the stock app on every start route, survives an update, and adds a script that runs at document start in the main webview only.

**Entry condition:** owner's go (OW2). No real install is touched.

**Settles:** T1, T2, T3, T4 (T5 only if T4 fails), T6, T7, T8, T9, T10, T11, T12, T13, T14, T15, T16, T17, T18.

### VM setup

1. VM A: Windows 11, current release, fresh install with Smart App Control **off**, Defender default, no other antivirus. Checkpoint "clean".
2. VM B: Windows 11, fresh install with Smart App Control **on** (it can only be turned on during setup). Checkpoint "clean". Used for T6 only.
3. VM C: Windows 10 22H2. Used for T1's KnownDLLs read and one load check.
4. In VM A: install the official Modrinth App of the **previous** release (per-user NSIS installer from the GitHub release) so that a real update is available. Do not start it yet. Checkpoint "app-old".
5. Install in VM A: WebView2 Evergreen runtime (normally present), Process Explorer or an equivalent module viewer. No developer tools are needed in the VM; artefacts are built on the host and copied in.
6. Accounts: one throwaway Modrinth account with no Plus and no server, used only in the VM, plus runs signed out. Hosting-related checks (T15) use the same account with no server; a server-owner check is skipped unless a test server exists.

### Dummy artefacts (built on the host)

- `proto-dll`: Rust cdylib, x64. Forwards every export of the chosen system DLL to the real one in the system folder. On load it appends one line to `%LOCALAPPDATA%\modranth-proto\log.txt`: time, pid, parent pid, full command line, and "skipped" when the command line has `--modrinth-sandbox-helper` or the process is the single-instance forwarder. One build per candidate DLL name (T1).
- `proto-dll-script`: the same plus the WebView2 hook that calls `AddScriptToExecuteOnDocumentCreated` with the contents of `%LOCALAPPDATA%\modranth-proto\probe.js`, wrapped with the facts object.
- `probe.js`: logs to the console with a fixed prefix: `performance.now()`, `location.origin`, `window === window.top`, the facts; records the first time it sees an IPC `fetch`, the `__VUE_I18N_SYMBOL__` setter firing, the `pageContext` setter firing, the first `init_ads_window` request; sets `localStorage['modranth:probe']`. A second variant adds the `ads` pin and IPC answers from DESIGN, so T10 can be observed end to end.
- `proto-dll-cdp` (only if T4 fails): the debug-port variant for T5.
- Optional, for T6: the same DLL signed with a test certificate, if OW1 provides one.

### Steps and observations

| Step | Action | Record |
|---|---|---|
| 1 | VM C and VM A: export the KnownDLLs registry key | Which candidates are absent on both (T1) |
| 2 | VM A from "app-old": copy one `proto-dll` candidate into the install folder, start from the Start menu | Log line present; module viewer shows the DLL loaded from the install folder; list of modules that load it (T1) |
| 3 | Repeat step 2 per candidate | Pick the candidate with fewest exports that loads cleanly |
| 4 | Start by desktop shortcut, a `modrinth://` link from the Run box, a `.mrpack` double-click, a second start while running, and a game launch | One line per route; helper and forwarder lines say "skipped" (T2) |
| 5 | Swap in `proto-dll-script`, start, open devtools | Probe output: timestamp before the entry module, origin `http://tauri.localhost`, top frame; probe also fires and exits in `ads-window` (T4, T8 origin) |
| 6 | Reload the page from devtools | Probe runs again (T4) |
| 7 | Run report 09 checks 2 to 13 in the console | One result per check (T9, T11, T12, T13, T14, T15, T16, T17) |
| 8 | Wait for Tally, run check 15 | `window.Tally` descriptor (T18) |
| 9 | Swap in the probe variant with the `ads` pin, start signed in and signed out | Order of setter firing vs first `init_ads_window`; ad, slot, consent UI present or absent; app log free of ads errors (T10) |
| 10 | Let the app download the update, close it with "Reload" | DLL still in the folder; relaunched process loads it; environment of the relaunched process; `modranth:probe` still set (T3, T8) |
| 11 | Restore "app-old" with the DLL, update without "Reload", start normally | Same records (T3) |
| 12 | Full Defender scan with the DLL in place; note any SmartScreen prompt | Detections and prompts (T7) |
| 13 | VM B: install the app, add the unsigned DLL, start | Refused or not; event log entry (T6) |
| 14 | VM C: one start with the chosen candidate | Loads or not (T1) |
| 15 | Write the results into the T table of DESIGN and update the design where a test failed | Changed rows |

### Work items

- [x] `crates/hook-windows` prototype: export forwarding generator, load log (`proto-dll`).
- [x] WebView2 hook in Rust (`proto-dll-script`).
- [x] `web/proto/probe.js` and its pin variant `web/proto/probe-ads.js`.
- [ ] Run steps 1 to 15 and record observations in DESIGN's T table (done except the open points in the status line).

**Done when:** a dummy DLL in the install folder makes a probe script run before the app's entry module in the main webview, on all five routes, after a real update, and does nothing in helper and forwarder processes; every listed T has a recorded result.

**Leaves out:** the real loader, any module, the CLI, signing, arm64, Linux, macOS.

## P1 Loader, module contract and `ads`

**Goal:** the real loader with its shared services and the `ads` module removes the ad completely in the VM.

**Status:** done; accepted in the VM on 0.25.0, signed out (DESIGN "Tests"). Open: the signed-in states and the download panel with a download in progress.

**Entry condition:** P0 done; T4 passed.

**Settles:** confirms T10, T11, T12, T17 with the real code.

- [x] Release hook from the P0 prototype in `crates/hook-core` and `crates/hook-windows` (proxy `pdh.dll` as the default build name, forwarders, import-table and COM hook, safe start, log, facts): our folder `%LOCALAPPDATA%\modranth\` instead of `modranth-proto`, bundle `modranth.js` instead of `probe.js`, log `hook.log`. The test harnesses `crates/proto-host` and `crates/proto-webview` stay out of the release.
- [x] Web build: `web/package.json`, `web/tsconfig.json`, `web/build.ts` producing `web/dist/modranth.js`.
- [x] Loader core: `web/loader/src/main.ts` (start sequence steps 1 to 14), `api.ts` (types from DESIGN), `facts.ts`, `settings.ts`.
- [x] IPC and HTTP filter: `web/loader/src/fetch-filter.ts`, `ipc-health.ts` (console.warn watch, request seen check).
- [x] Vue access: `web/loader/src/vue-capture.ts` (i18n setter, mount wrap, onProvide), `pin.ts`.
- [x] Shims and DOM: `media.ts`, `observer.ts`, `styles.ts`, `hidden.ts`.
- [x] Anchors and strategies: `anchors.ts` (all kinds, bundle text fetch, cache), `strategies.ts` (choice, provisional disposal, report).
- [x] Notice: `notice.ts` (Shadow DOM).
- [x] Module `ads`: `web/modules/ads/manifest.json`, `index.ts`, `pin.css`, `ipc-css.css`, from the prototype `web/proto/probe-ads.js` and its layout rules, with a layout anchor per leftover.
- [x] Anchor test: one test file for anchor matching against a fixture of bundle strings, `web/loader/test/anchors.test.ts`.

**Done when:** in the VM on the current app version, signed in (free) and signed out: no ad webview, no slot, no leftover padding or forced fade, no consent popup, sidebar 300 px, full-height download panel, and nothing that shows first and vanishes; screenshots at window widths below and above 1136 px show the sidebar and download panel laid out as if the ad never existed; the report object `window.__modranth.snapshot()` names strategy `pin` and no notice appears. With the `pin` anchors broken on purpose (a test build with a wrong provide key) the screenshots are the same and the report object names `ipc-css`; with an `ipc-css` layout anchor also broken, the module is off, the app shows its stock layout after one reload, and the notice says so.

**Leaves out:** other modules, settings panel, ask mode, CLI.

## P2 Other promotion modules, settings panel, update prompt

**Goal:** all v1 modules, the settings panel and update handling work in the VM.

**Status:** built; the VM acceptance run is in progress, signed out. Items that need an account are not seen live yet.

**Entry condition:** P1 done.

**Settles:** T15, T16, T18, T19.

- [x] `web/modules/plus-upsell/` (manifest, index, css; option `badgeLink`).
- [x] `web/modules/hosting-promo/` (root class from account state and server count, router guard, empty-state hide; options `newServerButton`, `medalUpgrade`).
- [x] `web/modules/nags/` (surveys answer, Tally accessor, banner rule; option `intercom`).
- [x] `web/modules/news/` (default off).
- [x] Settings panel and left-nav entry: `web/loader/src/ui/panel.ts`, `ui/nav.ts`, `status.ts`.
- [x] Update check and ask prompt: `web/loader/src/update.ts`.
- [x] Crash-loop guard and run-stock-once in `main.ts` (built and passed in P1).
- [x] Safe start in `hook-core` (env var and marker; built and passed in P1).
- [x] Notice placed under the app's title bar; it never covers the window buttons.
- [x] First check moved off the first-paint path: the bundle text is read only after the app's first paint; timings are in the report object.
- [ ] First-start timing measured again in the VM against stock.
- [x] `hosting-promo` nav button: hidden before first paint, shown once the app's own server list holds a server, or in doubt (list request failed, no list after 10 seconds, a server page opened); one remembered value shows it to owners from the first paint. `plus-upsell`: a divider in the avatar menu left doubled or dangling by the hidden upgrade entry is hidden with it.
- [ ] Live check of the items that need an account (avatar menu, a user with and without servers, when the Hosting button appears for an owner on the first and on later starts, server list options, server survey, Medal trial, Intercom). They are built from the shipped bundle and source and wait for a test account.

**Done when:** in the VM every item of SCOPE's promotion tables behaves as its default says, each option works, the panel shows every module with its strategy; after a real app update in auto mode the modules run and in ask mode the page stays stock until "Re-apply", then reloads with modules; a module that throws on purpose trips the crash-loop guard after two starts; safe start runs the app stock.

**Leaves out:** installer, release, other OSes.

## P3 Windows installer and first release

**Goal:** a user can install, check, and remove modranth on Windows with one command each.

**Status:** built; run against a stand-in app folder only; VM acceptance pending. No release is made.

**Entry condition:** P2 done; OW1 answered.

**Settles:** T6 and T7 again with the release build.

- [x] `crates/cli/`: `install`, `status`, `uninstall`, `uninstall --forget-settings`, `safe-start on|off`; install discovery; running-app check by image path; Smart App Control check; `install.json`.
- [ ] arm64 build of the DLL and the CLI.
- [ ] Signing step if OW1 gave a certificate.
- [x] Version marker in the hook DLL, so the CLI recognises it without `install.json`.
- [x] Release packaging into `release/` (untracked), x64: `scripts/package-windows.ps1` (CLI, DLL, `modranth.js`, README, licence, third-party notices; `NOTICE` once the file exists).
- [x] User docs in the release folder: `crates/cli/release-readme-windows.txt` (install, update, safe start, removal, the Smart App Control limit).
- [ ] The same in `README.md`, when there is something to download.
- [ ] VM acceptance of the release folder with the real app: every command, a real app update, both removal ways, a foreign `pdh.dll`, the refusals.
- [ ] Clean VM run from download to uninstall; then the first run on a real install after the owner's go (OW2).
- [ ] The release itself: archive and upload.

**Done when:** on a clean VM, `install` then a start shows the patched app; `status` reports correctly; an app update keeps it working; `uninstall` leaves the install folder exactly as the official installer left it.

**Leaves out:** Linux, macOS, extras.

## P4 Linux hook

**Goal:** the same bundle runs on Linux AppImage and deb/rpm installs.

**Entry condition:** P3 done.

**Settles:** T20, T13 on Linux.

- [ ] `crates/hook-linux/` (LD_PRELOAD library, WebKitGTK user script, child-process check, version source).
- [ ] CLI Linux paths: desktop-file shadow, MIME defaults with recorded previous values, optional alias, uninstall.
- [ ] Release archives for x64 and arm64.

**Done when:** on AppImage and deb VMs, every route of T20 shows the patched app, an AppImage update keeps it, Java processes do not load our library, and `uninstall` restores the previous MIME defaults.

**Leaves out:** Flatpak, Nix, terminal starts (documented limit).

## P5 Extras ports

**Goal:** port the `modrinth-extras` features marked P5 in SCOPE, first five first.

**Entry condition:** P3 done (P4 may run in parallel); OW3b answered.

**Settles:** the open points of report 01 for each feature (theme variable coverage, Translator API on WebView2) by real runs.

- [ ] `NOTICE` with the derived-file list.
- [ ] One module folder per feature, in this order: `themes` with `accent-color`, `gallery-background`, `dependencies`, `quick-search`, `notifications`; then `quick-actions`, `collection-instance`, the sidebar cards (`tools-card`, `modpacks-card`, `monetization-badge`), `activity`, `decompilers`, `sidebar-layout`, `translation`, `snow`.
- [ ] Each module uses the app's own API client and session, never cookies, and anchors on i18n ids, component names and routes.

**Done when:** each ported module works in the VM on the current app version, reports its anchors, and switches itself off cleanly when an anchor is broken on purpose.

**Leaves out:** every feature that needs a third-party host.

## P6 macOS

**Goal:** the load-command hook with exit re-patch on macOS, or the wrapper app if the owner rejects that trade-off.

**Entry condition:** P3 done; a test Mac available; OW3a answered.

**Settles:** T21, T22, T23, T24, T13 on macOS.

- [ ] `crates/hook-macos/` (dylib, WKUserScript, exit re-patch with staged binary and atomic rename, stock backup).
- [ ] CLI macOS paths: patch, back up, re-sign, restore with signature check.
- [ ] Universal build of the dylib and CLI.

**Done when:** on the test Mac, every route starts the patched app, a self-update keeps it patched from the next start, and `uninstall` restores a bundle that passes `codesign --verify` with Modrinth's signature.

**Leaves out:** notarising our own code.

## P7 Native HTTP bridge and third-party features

**Goal:** features that call third-party hosts work through the hook, limited to an allowlist.

**Entry condition:** P5 done; at least the Windows hook in release.

- [ ] Native HTTP bridge in `hook-core` with a fixed host allowlist, GET only, no cookies, response size limit; a page-side channel defined in DESIGN before code is written.
- [ ] Modules `repository`, `reviews`, `platforms`, `discord-card`, `modgrade-card`.
- [ ] Hosts of `moddex-js`, `spiget-js`, `hangarmc-js` read and added to the allowlist.

**Done when:** each feature shows data from its host in the VM, and a request to a host outside the allowlist is refused and reported.

**Leaves out:** any write to a third-party service; any auto-update of our own files.

## Risks

| Risk | Bites in | How we notice | Fallback |
|---|---|---|---|
| No proxy candidate loads, or Modrinth adds DLL directory restrictions | P0, any later app update | T1; `status` shows no hook log line after a start | Exe-asset patch from report 08 (signature lost), needs a new design round |
| COM hook point not reachable from the static WebView2 loader | P0 | T4 | In-process CDP (T5) with owner decision on the port, or the exe-asset patch |
| Smart App Control or antivirus blocks the unsigned DLL | P0, P3 | T6, T7, user reports | Signing (OW1); the CLI refuses on Smart App Control machines |
| Vue or vue-i18n internals change in an app update | any update | `pin` strategy reports skipped | `ipc-css` strategy keeps `ads` complete |
| Tauri changes its IPC protocol, or the app switches to the postMessage path | any update | Notice "Requests of the app cannot be filtered right now.", IPC anchors fail | Modules without IPC keep running; `ads` needs a new strategy |
| Anchors renamed in a minor release (about every two to four weeks) | any update | Skipped modules in the notice | User runs the installer again for a newer bundle |
| macOS re-patch refused or races the relaunch | P6 | T21, T23 | Wrapper app design of report 08 |
| Linux desktops that ignore `mimeapps.list` | P4 | T20 | Documented limit, alias option |
| Origin or storage location changes (for example an HTTPS scheme) | any update | Settings appear reset | Defaults apply; fail safe |
