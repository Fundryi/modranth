# 04 Injection methods for an installed Tauri v2 app

Front R4. Scope: every practical way to add our own JavaScript, CSS and, where needed, native behaviour to the stock, installed Modrinth App on Windows (WebView2), macOS (WKWebView) and Linux (WebKitGTK), judged by one test: does it keep working after the app updates itself.

## Bottom line

- Do not touch the app's files. Editing embedded assets or the binary breaks the vendor signature on Windows and macOS and is undone by every update [M4][M5][M10].
- The release app is built with Tauri's `devtools` feature, so its webviews are inspectable in release builds on all three OSes [M2][M14][M17][M18][M19]. This is the key fact for every method below.
- Windows: primary is a WebView2 debugging port (per-app registry policy or env var) plus our small agent that injects over the Chrome DevTools Protocol [M21][M30]. No file of the app changes, so updates do not undo it.
- macOS: the signed app carries `disable-library-validation` and `allow-dyld-environment-variables` [M3]. Primary is `DYLD_INSERT_LIBRARIES` with our dylib, started by our launcher. macOS has no scriptable debug channel for WKWebView [M27].
- Linux: primary is `LD_PRELOAD` with our shared library, started by a user-level `.desktop` override or wrapper. Fallback is the WebKitGTK inspector server, which works because developer extras are on [M18][M25].
- One module format works everywhere: every injector loads the same JS bundle (loader + module folders) at document start, and anchors are checked in JS at run time.
- Superseded in part: under the owner's no-resident-process rule, the per-OS recommendation is now in `08-start-hook.md`.
- Main risk: an open debugging port lets any local process drive the app, including its IPC. That needs a decision (see Open questions).

## What the app gives us (verified in source)

| Fact | Where |
|---|---|
| Tauri crate built with features `devtools`, `macos-private-api`, `protocol-asset` | [M2] |
| The `devtools` feature turns devtools on in release builds [M20]; with it, Tauri sets `with_devtools(devtools.unwrap_or(true))` on every webview; the app never sets it to false | [M14], grep of `apps/app/src` found no `.devtools(` call [M7] |
| Devtools on means: WebView2 `AreDevToolsEnabled=true` [M17]; WebKitGTK `enable-developer-extras=true` [M18]; WKWebView `setInspectable(true)` on macOS 13.3+ plus private `developerExtrasEnabled` [M19] | wry |
| `withGlobalTauri: false`; `window.__TAURI__` is absent, but Tauri always defines `window.__TAURI_INTERNALS__` with `invoke` | [M1][M15] |
| No isolation pattern configured | [M1] |
| CSP: `script-src` lists `'self'` and a few hosts, no `'unsafe-inline'`; `style-src 'unsafe-inline' 'self'` | [M1] |
| Main window capabilities include core window/app permissions, all app plugins and `ads:default` | [M9] |
| A second child webview `ads-window` loads `https://modrinth.com/wrapper/app-ads-cookie` (on Windows it starts at `about:blank`) with its own init script | [M6] |
| Single-instance plugin: a second start hands its args to the running instance | [M7] |
| Windows: NSIS, per-user install, Authenticode via DigiCert/jsign, updater runs the installer in `quiet` mode | [M4][M5] |
| macOS: universal build, signed and notarised with Apple credentials | [M5] |
| Linux: AppImage, deb, rpm; Tauri updater only replaces AppImages | [M5] |
| WebView2 user data folder: Tauri forces `app_local_data_dir`, which for identifier `ModrinthApp` is `%LOCALAPPDATA%\ModrinthApp` (inferred from [M15] + [M1]) | |
| Versions in the app lockfile: tauri 2.11.5, wry 0.56.1, webview2-com 0.38.2, webkit2gtk 2.0.2 | [M35] |

Note: Tauri and wry were read at their current `HEAD` (see Sources), which is newer than the versions the app pins [M35]. The code paths cited are long-standing, but line numbers will differ in the pinned versions.

## Methods

### a. Edit the frontend assets embedded in the executable

How it works. At build time `tauri-codegen` walks `frontendDist`, brotli-compresses every file and emits `include_bytes!` statics in a `phf` map of path to `&'static [u8]` [M10][M11]. At run time the asset is brotli-decompressed on request [M11]. There is no checksum or signature check on the asset itself; a broken stream just fails to decode (verified, [M11]).

Larger assets. Each asset is a fixed slice (pointer + length) in the read-only data of the binary. A larger replacement needs free space or a new section and a patched slice length in the `phf` table. Possible, but a binary-patching job per build (inferred).

CSP. Tauri hashes every `.js` file and inline script at build time and adds `'sha256-…'` sources to `script-src`, and adds a per-response nonce when the HTML holds a `<style>` or an external `http` script [M10][M12][M13]. Because `script-src` also contains `'self'`, a changed same-origin `.js` file still loads (inferred from CSP rules). A new inline script in `index.html` would be blocked unless its hash is added. The app's `index.html` loads an external `tally.so` script, so the script nonce path is active; `style-src` keeps `'unsafe-inline'` because no `<style>` tag is in `index.html` [M8][M13] (inferred for the built file).

Reach: page JS and `invoke`, same as the app.

Signing. Windows: Authenticode signature becomes invalid; SmartScreen and some AV may treat a modified signed binary as suspect (unverified, needs a VM test). macOS: the code signature breaks; the app must be ad-hoc re-signed, which drops notarisation, changes the Team ID and may lose Keychain access; Gatekeeper prompts. Linux: deb/rpm `--verify` reports the change; AppImage has no enforced signature (inferred, general platform behaviour).

Survives update: no. Every update replaces the binary (NSIS reinstall, macOS bundle swap, AppImage swap) [M4][M16]. Effort: high. AV risk: medium to high. Failure mode: a new build moves every offset; the patcher must re-find assets each time.

Precedent: Spicetify edits Spotify's packaged UI and must be re-applied after each Spotify update [M32]; Vencord renames `app.asar` and writes a loader, which Discord updates remove [M33]. Tauri has no separate asset archive, so this is harder here than for Electron.

### b. Debugging channel started with the app

Windows (WebView2). WebView2 reads `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` and, if absent, the registry value `[{Root}]\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`, `"{AppId}"`. Both are appended to the arguments the app passes [M21]. wry passes `--disable-features=…` [M17]; ours are added. So `--remote-debugging-port=<port>` works with the stock signed exe. Over the port, the Chrome DevTools Protocol offers `Page.addScriptToEvaluateOnNewDocument` (runs before page scripts in every frame), `Page.setBypassCSP`, `Runtime.evaluate` and `Fetch` interception [M30]. Both webviews (`main`, `ads-window`) share one environment and data folder, so both should show as targets (inferred). Our script runs in the page context and can call `window.__TAURI_INTERNALS__.invoke` with the main window's permissions [M9][M15]. Scripts added this way belong to our CDP session, so our agent must stay connected while the app runs (inferred). Survives update: yes, nothing in the install changes; the registry policy is keyed by exe name, which an update keeps (inferred). Signing: none touched. AV risk: low (same mechanism Playwright and tauri-driver use). Security: the port listens on localhost and has no auth; any local process can drive the app. `--remote-debugging-port=0` plus the `DevToolsActivePort` file in the user data folder narrows discovery, not access (inferred).

Linux (WebKitGTK). `WEBKIT_INSPECTOR_SERVER=ip:port` or `WEBKIT_INSPECTOR_HTTP_SERVER=ip:port` start the remote inspector; the app must have `enable-developer-extras`, which it has [M18][M25]. The protocol is WebKit's inspector protocol, not CDP. WebKit offers an "Inspector Bootstrap Script" that runs first in every new global object while the inspector is attached [M26]; whether the remote protocol exposes it as a command we can call was not verified (guess: `Page.setBootstrapScript`). Client effort is higher than CDP. Survives update: yes. A second channel: Tauri honours `TAURI_WEBVIEW_AUTOMATION=true` at run time and then allows WebKit automation (WebDriver) [M14]; that can run scripts after load but not before page scripts.

macOS (WKWebView). The release app sets `isInspectable=true` [M19], so Safari's Develop menu can attach by hand [M27]. Apple ships no public programmatic protocol for it; the inspector controller is private SPI [M27]. No usable automated channel on macOS.

### c. WebView2 user-data-folder and policy options

Extensions need the host to set `AreBrowserExtensionsEnabled=true` before the environment is created; default is false and `AddBrowserExtension` then fails [M22][M23]. wry exposes this, Tauri defaults it to false and the app does not enable it [M14][M17]. A forum report says `--load-extension` plus an undocumented flag works as additional arguments [M24]; unverified, and an undocumented flag can vanish with any WebView2 runtime update. Policies: only the documented WebView2 keys apply (`AdditionalBrowserArguments`, `UserDataFolder`, `BrowserExecutableFolder`, channel keys) [M21]; Edge's extension policies do not apply to WebView2 (inferred). Practical value of this item: the per-app `AdditionalBrowserArguments` key is the carrier for method b. Writing under `HKCU\Software\Policies` usually needs admin rights (guess, Windows ACL default). macOS and Linux: no equivalent; WKWebView and WebKitGTK have no extension model for host apps.

### d. Native library loading

Windows. Placing a DLL the exe loads by name (proxy of a system DLL not in KnownDLLs) next to `Modrinth App.exe` in the per-user install folder. In update mode the installer runs silently and never runs the uninstaller; its Install section has no `RMDir` and no wildcard delete, and deletes only an old main binary whose name changed [M36]. So an extra DLL survives updates (verified in source). From inside, the DLL can set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` for its own process, or hook the `ICoreWebView2` vtable and call `AddScriptToExecuteOnDocumentCreated` (inferred). Which DLL names the exe imports was not checked; that needs the import table of the installed exe (another front's job). Signing: the exe stays signed, but an unsigned DLL beside a signed exe is the classic DLL side-loading pattern; AV false positives are likely. Effort: high.

macOS. The hardened runtime normally strips `DYLD_*` variables and blocks libraries from other teams. The app is signed with `com.apple.security.cs.allow-dyld-environment-variables` and `com.apple.security.cs.disable-library-validation` [M3][M28][M29], so `DYLD_INSERT_LIBRARIES` works with the stock, notarised app. Our dylib still needs at least an ad-hoc signature on Apple Silicon and must not carry quarantine (inferred). From inside it can swizzle `-[WKWebView initWithFrame:configuration:]` and add a `WKUserScript` at document start to the configuration's `userContentController` (inferred; the same mechanism wry uses for init scripts). Variables only reach the app when our launcher execs `Contents/MacOS/<binary>` directly; Dock, Finder and deep links start it without them. Survives update: yes while the dylib lives outside the bundle and Modrinth keeps those entitlements. Failure mode: if a release drops either entitlement, dyld ignores the variable and the app starts clean.

Linux. `LD_PRELOAD` with our `.so`. No signing model blocks it. From inside it can interpose WebKitGTK calls and add a `WebKitUserScript` at document start through `webkit_user_content_manager_add_script` (inferred). AppImage passes the environment to its payload (inferred). Survives update: yes, the `.so` lives outside the package.

### e. Local override of asset protocol or dev URL

Not available. The release build uses `custom-protocol`, so `devUrl` is never consulted [M1][M2]. A grep of Tauri's runtime crates for environment variables found only `TAURI_WEBVIEW_AUTOMATION`, `APPIMAGE`/`APPDIR`, `GST_PLUGIN_PATH` and `WEBKIT_GST_ALLOWED_URI_PROTOCOLS`; `TAURI_CONFIG` is build-time only [M14]. The `asset:` protocol scope only covers icon caches and world icons, which the UI shows as images [M1]; writing there would also touch user data, which the project forbids.

### f. Network-level control

Hosts file, local DNS or a proxy can block third-party ad and tracker hosts. They cannot block the ad wrapper page itself, because it is on `modrinth.com`, the same host the app needs [M6]. They add no UI features. Windows hosts file needs admin; macOS and Linux need root; a proxy can also be set per webview only through WebView2 args (`--proxy-server`, [M17]). Survives update: yes. Use only as an optional companion to the ad module.

### g. Fork build (baseline)

Building the app from `modrinth/code` with our patches gives full reach and no runtime tricks. It conflicts with the project goal: it is a different app with our signature (or none), it cannot use Modrinth's updater key and endpoint [M4], so the user stops receiving stock updates, and macOS notarisation and Windows signing become our cost. Kept as the reference for what a module could do, not as a delivery method.

### h. Other methods seen

- Launch-path redirection. Windows Image File Execution Options `Debugger` key can force every start of the exe through our launcher; needs admin and is a known malware pattern (high AV risk). In update mode the installer does not recreate Start Menu or Desktop shortcuts, so a re-pointed shortcut survives; the `modrinth://` protocol key and the `.mrpack` association are rewritten on every update [M36].
- Linux `.desktop` override in `~/.local/share/applications` with the same file name shadows the packaged entry and can add `env LD_PRELOAD=…`; user files survive package updates (inferred, XDG lookup order).
- Precedent for Tauri: Injectra (arXiv, 2026-11) injects into installed Electron and Tauri apps with "runtime integration and pre-launch bootstrap" and reports success on 38 macOS apps [M31]; the paper's exact Tauri channel was not read. Dorion and Ventauri inject into Discord's web app from their own Tauri shells (method g style, not patchers) [M34].

## Comparison

| Method | Win | mac | Linux | Survives update | Reach | Signing impact | Effort | Risk |
|---|---|---|---|---|---|---|---|---|
| a. Edit embedded assets | yes | yes, re-sign | yes | no | page + invoke | breaks Authenticode / notarisation / pkg verify | high | high AV, breaks per build |
| b. Debug channel | CDP, good | manual only | WebKit inspector | yes | page + invoke (+ network on Win) | none | low Win, high Linux | open local port |
| c. WebView2 extensions/policy | needs host opt-in; policy key = carrier for b | n/a | n/a | yes | content scripts | none | medium | undocumented flags |
| d. Native library | DLL side-load | DYLD, allowed by entitlements | LD_PRELOAD | yes | page + invoke + native | Win: AV; mac/Linux: none | high | AV (Win), entitlement drop (mac) |
| e. Asset/dev URL override | no | no | no | n/a | n/a | n/a | n/a | not available |
| f. Network block | yes | yes | yes | yes | network only | none | low | admin/root needed |
| g. Fork build | yes | yes | yes | no stock updates | everything | our signature | very high | conflicts with goal |

## Recommendation

| OS | Primary | Fallback |
|---|---|---|
| Windows | b: debug port via per-app `AdditionalBrowserArguments` policy (one-time admin) or env var from our launcher; our agent attaches over CDP and adds the bundle with `Page.addScriptToEvaluateOnNewDocument` | d: in-process DLL calling `AddScriptToExecuteOnDocumentCreated`, only if the open port is not acceptable |
| macOS | d: our launcher execs the app binary with `DYLD_INSERT_LIBRARIES`; dylib adds a document-start `WKUserScript` | none automated; if Modrinth drops the entitlements, the patcher reports "unsupported" and the app runs stock |
| Linux | d: `LD_PRELOAD` `.so` adding a document-start user script, started by a user `.desktop` override or wrapper | b: `WEBKIT_INSPECTOR_SERVER` client |

All three keep the stock, signed app untouched, so the app's own updater keeps working and the patch needs no re-apply. What does need care after an update: the app must be started through our path again (Windows NSIS restarts the app via `RunAsUser` only when the user clicked Reload, which passes `/R /ARGS` [M16][M36], which likely does not carry our env var, guess; the registry policy avoids that), and modules must re-check anchors.

## One module format on all three OSes

- A module is a folder: `manifest.json` (id, version, app version range, anchors, default on/off), `script.js`, `style.css`.
- A shared builder (same code on every OS) reads enabled module folders and makes one bundle: a small loader plus each module wrapped in its own `try` scope, with its CSS as a string.
- The injector differs per OS but only delivers that one string at document start: CDP `addScriptToEvaluateOnNewDocument` (Windows), `WKUserScript` (macOS), `WebKitUserScript` (Linux). The page cannot read our folders itself; the app's `fs` scope only allows instance profiles [M9].
- The loader checks each module's anchors in the page (DOM selectors, route names, app version through `invoke`), skips a module whose anchor is missing and logs why. Styles go in as `<style>` elements, allowed by `style-src 'unsafe-inline'` [M1]; if a future build adds a style nonce, the loader falls back to constructed stylesheets (`adoptedStyleSheets`, guess that CSP allows them) or CDP `setBypassCSP` on Windows.
- `invoke` is reachable as `window.__TAURI_INTERNALS__.invoke` even with `withGlobalTauri: false` [M15]; modules get it through the loader, limited to the main window's capabilities [M9].

## Open questions

- Is a localhost debugging port acceptable on Windows? Settle by owner decision; alternative is the DLL fallback with its AV cost.
- Does `HKCU\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments` work for a per-user app, and does it need admin to write? Settle with one test on a VM.
- Does the env var survive the updater's relaunch on Windows and macOS? Settle by observing one update on a test machine.
- Does CDP `Fetch` interception see `http://tauri.localhost` requests that WebView2 serves through `WebResourceRequested`? Not needed for the plan; test if a module wants asset rewrites.
- WebKitGTK remote protocol: is a bootstrap-script command exposed to remote clients? Settle by reading WebKit's `Source/JavaScriptCore/inspector/protocol/Page.json`.
- Which DLL names does the installed Windows exe import, and does webview2-com link the WebView2 loader statically? Settle with a static import-table read of the copy in `.local/`.
- Is the ads child webview a separate CDP target on Windows, and does a document-start script reach it on macOS/Linux too? Settle in the first prototype.
- Will Modrinth keep the two macOS entitlements? They look added for the game launcher (Java); not settled, only watchable per release.

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
