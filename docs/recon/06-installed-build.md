# Static analysis of the installed Modrinth App 0.25.0 (Windows)

Measured on a stock Windows install of version 0.25.0. Paths are written with environment variables.

Working copy: a copy of `%LOCALAPPDATA%\Modrinth App\Modrinth App.exe` (57,597,024 bytes). The app and the copy were never run. No data file was opened.

## Bottom line

- The frontend sits inside the exe as 899 brotli-compressed assets in one table of (path, pointer, length) entries in `.rdata`. All 899 decode [L3].
- File names are Vite content-hashed. Each asset has a fixed stored size. A larger edited asset must be relocated to a new section; every table pointer has a base relocation, so repointing works [L3, L4].
- The bundle is minified and mangled, but i18n ids (3943), Vue component `__name`s (377 PascalCase), route paths, plugin command names (380) and most CSS class names survive as plain strings. A 40-id and 30-component sample all still exist in the newer upstream source [L5, L6].
- Tauri `devtools` is compiled into this release build, and Tauri enables devtools by default when it is [L7, L12].
- No exe change needed: WebView2 reads `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (for example `--remote-debugging-port`), so a launcher can attach over CDP and inject code into the running UI [L9, L13].
- A modified exe loses the Authenticode signature (Rinth, Inc., EV). Nothing in the exe checks its own integrity; the updater checks only downloaded updates (minisign), and an update overwrites the exe [L1, L10].

## 1. PE facts [L1]

Method: our measurement script (not published) parses the PE header, sections, imports, resources and overlay with pefile; plus `Get-AuthenticodeSignature`.

- x64 (`0x8664`), GUI subsystem, image base `0x140000000`. Link timestamp 2026-12-18 19:13:52 UTC.
- DllCharacteristics `0x8160`: ASLR, high-entropy VA, NX, terminal-server aware. No FORCE_INTEGRITY, no CFG.
- Sections (raw size): `.text` 28.2 MB, `.rdata` 28.6 MB, `.data` 87 KB, `.pdata` 468 KB, `.tls` 1 KB, `_RDATA` 512 B, `.rsrc` 55 KB, `.reloc` 121 KB.
- Overlay: 10,336 bytes after the last section, and it is exactly the Authenticode certificate table (security directory at `0x36EB400`, size 10336). No other appended data.
- PE checksum is set and correct (`0x36FD910`).
- Signature: Valid. Signer `CN="Rinth, Inc.", O="Rinth, Inc.", L=Chandler, S=Arizona, C=US` with the EV "Private Organization" attributes. Issuer DigiCert Trusted G4 Code Signing RSA4096 SHA384 2021 CA1, cert valid to 2027-06-26. Timestamp by Sectigo. `uninstall.exe` has the same signer, status Valid.
- Version resource: CompanyName `ModrinthApp`, FileDescription and ProductName `Modrinth App`, FileVersion and ProductVersion `0.25.0`. Resources: 6 icons, 1 group icon, version, manifest.
- Imports: 36 DLLs, all system (kernel32, user32, gdi32, ole32, combase, advapi32, crypt32, ws2_32, userenv, api-ms-win-crt-*, and so on). No `WebView2Loader.dll` import and no delay imports. The WebView2 loader is linked statically: its UTF-16 strings (`EBWebView\x64\EmbeddedBrowserWebView.dll`, `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`, `WEBVIEW2_USER_DATA_FOLDER`, `WEBVIEW2_RELEASE_CHANNEL_PREFERENCE`, `WEBVIEW2_USE_EDGE_VIEW`, `WEBVIEW2_RELEASE_CHANNELS`, `WEBVIEW2_CHANNEL_SEARCH_KIND`) sit at file offset `0x3606DC0`-`0x360D920` [L9].
- No `wintrust.dll` import, so no `WinVerifyTrust` call on itself.

## 2. Embedded frontend assets [L3, L4]

Method: our measurement script (not published) locates the asset table, walks its records, brotli-decodes every asset and writes the table and the files out.

How the table is found: find `/index.html` in `.rdata`, find a 16-byte `(VA, 11)` pair pointing to it, walk neighbouring 32-byte records `(key_ptr, key_len, value_ptr, value_len)` while the key is a printable path. This is the `phf::Map<&str, &[u8]>` that Tauri codegen emits [L11]. First approach worked.

- Table: file offset `0x3455E60` (VA `0x143456A60`), 899 entries, ends at `0x345CEC0`.
- Compression: brotli for all 899 (13 are stored at or above their raw size, such as webp/webm). Stored total 22,839,924 bytes; decompressed total 46,698,693 bytes.
- Blobs are packed back to back in `.rdata` from `0x1E871E6` to `0x3455E60`, gaps 11-52 bytes. So each asset has a fixed slot. A re-compressed edit that is not larger fits in place (update the length field). A larger one must go into a new section and its pointer repointed.
- All 1798 pointer slots in the table have base relocation entries (`.reloc`), so a repointed pointer is still fixed up under ASLR. Measured with an inline pefile check.
- Keys are a perfect-hash map. Replacing the content of an existing key is simple; adding a new path would need the phf displacement table rebuilt (not measured, follows from [L11]).
- Files: 1 `/index.html` and 898 under `/assets/`: 694 `.js`, 56 `.css`, 66 `.json`, 65 `.png`, 14 `.webp`, 2 `.gltf`, 1 `.webm`. 750 of the JS/CSS names carry an 8-char Vite content hash (`index-BGAN2ROx.js`, `index-CQCI0818.css`). Largest: `server-play-demo-*.webm` 5.8 MB, `worker-xquery-*.js` 1.59 MB, `index-BGAN2ROx.js` 1.57 MB.
- `index.html` (10,824 bytes): one entry module `/assets/index-BGAN2ROx.js`, ~100 `modulepreload` links, 23 stylesheets, no inline scripts or styles, no `integrity=` attributes. One external script: `<script src="https://tally.so/widgets/embed.js" async nonce="__TAURI_SCRIPT_NONCE__">`; Tauri swaps the placeholder for a runtime nonce.
- CSP: stored as separate plain strings in `.rdata` around `0x3520BBD` (`'self' customprotocol: asset:`, the `connect-src`, `script-src ... https://tally.so/widgets/embed.js 'self'`, and so on). It matches `apps/app/tauri.conf.json` [L8].
- Script hashes: 694 `sha256-...` strings right after the asset table (from `0x345CEC1`). Each is the SHA-256 of one JS asset; all 694 match the extracted files byte for byte. Tauri adds these to `script-src`. Since `script-src` also has `'self'`, an edited same-origin JS file should still load without updating its hash (reasoning, not tested: CSP hash sources do not revoke `'self'` for external scripts).
- Not frontend assets but also embedded uncompressed in `.rdata`: the ads-consent init scripts (`state.js`, `styles.js`, `bridge.js`, `cmp.js`, `media.js`, `controller.js`, `debug-state.js`, `index.js`, from `apps/app/src/api/ads-consent/`, near `0x1E1B000`) that Rust injects into the ads webview, and the "Sign In - Modrinth App" HTML page (near `0x1E52000`) [L2].

## 3. What survives minification [L5, L6]

Method: our measurement scripts (not published) count identifiers, strings and selectors in the extracted bundle, then look up samples of them in the `modrinth/code` source.

- Minified: 18.1 M chars in 26,686 lines (avg 679 chars per line). Mangled: 56,800 of 56,994 declared identifiers (99.7%) are 1-2 chars. One `sourceMappingURL` string, no source maps shipped.
- Tauri plugin command strings `plugin:<plugin>|<cmd>`: 380 unique. Examples `files|file_rename`, `files|file_read`, `window|get_all_windows`, `window|set_effects`, `ads|init_ads_window`. Ads commands in the bundle: `get_ads_debug_state`, `hide_ads_window`, `init_ads_window`, `open_ads_consent_preferences`, `perform_ads_consent_action`, `should_show_ads_consent_popup`, `update_ads_window_hold`. The source frontend also defines wrappers for `record_ads_click` and `open_link` (`apps/app-frontend/src/helpers/ads.js:52-58`), but nothing in `apps/app-frontend/src` or `packages/ui/src` calls them, so the build drops them; their absence from 0.25.0 is not a version difference [L17].
- Route paths `path:"/..."`: 31 unique. Examples `/`, `/hosting/manage`, `/browse/modpack`, `/browse/server`, `/project/${e.project.id}`. Route names: 24, such as `Home`, `Servers`, `ServerManage`, `ServerManagePlay`, `ServerManageOverview`. All literal paths also appear as `path: '<p>'` in the newer source.
- i18n message ids: 3,943 unique, such as `app.instance.admonitions.shared-instance.publish-button`, `servers.access-role.owner`, `servers.access-role.editor`, `servers.access-role.viewer`, `servers.setup.onboarding.invite.title`. `defaultMessage` English strings also survive (3,757 unique). Random sample of 40 ids: 0 missing from the newer source.
- Vue component names (`__name`): 522 unique, 377 PascalCase, such as `AccessTable`, `Accordion`, `AccountProfileSettings`, `AccountSocialSettings`, `AddServerModal`. Random sample of 30: all have a same-named `.vue` file in the newer source.
- CSS: 1,536 unique class selectors, readable, such as `modrinth-date-picker`, `universal-card`, `universal-modal`, `markdown-body`, `flatpickr-day`. Tailwind utility classes present (660 unique, such as `m-0`, `m-auto`, `px-4`). 92 `--color-*` custom properties. Vue scoped styles use hashed `data-v-xxxxxxxx` attributes (106 unique scope ids, such as `data-v-f4df4241`); these change per build.
- Other data attributes: 107 unique, such as `data-button`, `data-popper-placement`, `data-overlayscrollbars-viewport`, `data-packs`, `data-tauri-drag-region`.
- Takeaway for anchors: i18n ids, component names, route paths, command names and readable classes are good anchors. Vite file hashes, `data-v-*` ids and mangled identifiers are not.

## 4. Runtime switches in the binary [L2, L7]

Method: our measurement script (not published) runs regex scans for ASCII and UTF-16 strings over the exe.

- Env vars the app code reads: `THESEUS_CONFIG_DIR` (data dir override), `THESEUS_DB_BACKUP_DIR`, `MODRINTH_EXTERNAL_UPDATE_PROVIDER` (if set, `are_updates_enabled` returns false, `apps/app/src/main.rs:86-89`), `RUST_LOG`, `RUST_BACKTRACE`, `RUST_LIB_BACKTRACE`, `RUST_MIN_STACK`. Tauri: `TAURI_WEBVIEW_AUTOMATION` (only affects the WebKit context, not WebView2). WebView2 loader: see section 1. `MODRINTH_ORIGIN` and `MODRINTH_ACCESS_TOKEN` are not env vars (a JS const in the ads-consent script and a log redaction placeholder).
- `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` is not in the exe; the WebView2 runtime reads it itself. The Tauri repo's own e2e tests pass `--remote-debugging-port` to a Tauri app this way [L13].
- Browser args wry passes: `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required` (offset `0x3518BB8`), plus proxy forms.
- Command-line: the app reads `argv[1]` (deep link or `.mrpack` path, `apps/app/src/api/utils.rs:236,253`). Internal flag `--modrinth-sandbox-helper` (`packages/modrinth-sandbox/src/helper.rs:24`).
- Devtools: the `internal_toggle_devtools` command string is present (`0x352330F`), the app's Cargo.toml enables Tauri feature `devtools` (`apps/app/Cargo.toml:54`), and tauri-runtime-wry then calls `with_devtools(devtools.unwrap_or(true))`. The app never sets `devtools(false)`. So devtools are on in this release build (source-based; the reference clone is newer than the pinned Tauri rev `7cc68e74`). Whether F12 opens them was not tested.
- Updater: endpoint `https://launcher-files.modrinth.com/updates.json`, minisign key: the public key in `tauri-release.conf.json` (key id `20339BA43AB8DA39`), Windows install mode `quiet`, at `0x3520FBD` [L10].
- Ads: one URL, `https://modrinth.com/wrapper/app-ads-cookie` (`0x3515F00`). No third-party ad host strings in the exe or the bundle; the ad page and its ad network load at runtime from modrinth.com.
- User agent override for the ads webview: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 ModrinthApp/0.25.0 (Modrinth App)` with client hints brands Chromium/Google Chrome 128, Modrinth App 0.25.0 (`0x347CCB0`, `apps/app/src/api/ads.rs:56-80`).
- External script hosts allowed by CSP and seen in the bundle: `tally.so` widget; CSP also allows Stripe and Intercom.

## 5. Install layout [L14, L15, L16]

Method: folder listings, read-only registry reads, and read-only shortcut target lookups.

- Program folder `%LOCALAPPDATA%\Modrinth App\`: only `Modrinth App.exe` (57,597,024) and `uninstall.exe` (98,728). No DLLs, no WebView2 fixed runtime, no resources folder.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Modrinth App`: DisplayName `Modrinth App`, DisplayVersion `0.25.0`, Publisher `ModrinthApp`, InstallLocation and DisplayIcon point at the program folder, UninstallString `"...\uninstall.exe"`, MainBinaryName `Modrinth App.exe`, NoModify/NoRepair 1, EstimatedSize 56343 KB. Per-user NSIS install.
- Protocol: `HKCU\Software\Classes\modrinth` with `URL Protocol`, command `"...\Modrinth App.exe" "%1"`.
- File association: `HKCU\Software\Classes\.mrpack` default `mrpack` (plus an AppX progid in OpenWithProgids); `HKCU\Software\Classes\mrpack\shell\open\command` = `...\Modrinth App.exe "%1"` (unquoted path), verb text "Open with Modrinth App".
- Autostart: no Run key entry, no Startup folder entry.
- Shortcuts: Start Menu and Desktop `Modrinth App.lnk`, both target the exe directly with no arguments.
- The app does not re-register the protocol at runtime (no deep-link `register` call in `apps/app/src`); the installer writes these keys.
- App data `%APPDATA%\ModrinthApp\` (names only): `caches`, `launcher_logs`, `meta`, `profiles`, `store`, `synced-options`, `app-window-state.json`, `app.db`, `app.db-shm`, `app.db-wal`, `store.lock`.
- WebView2 user data folder: `%LOCALAPPDATA%\ModrinthApp\EBWebView\` (Tauri default `%LOCALAPPDATA%\<identifier>\EBWebView`). Also `.cookies` beside it. Database backups by name in `%LOCALAPPDATA%\Modrinth\Backups\`.
- WebView2 runtime: system Evergreen, `Microsoft Edge WebView2 Runtime` (HKLM EdgeUpdate client). No WebView2 policy keys set.

## 6. What needs a modified exe

Without touching the exe:

- Code injection into the UI via CDP: a launcher sets `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` and starts the app, then attaches and adds scripts/CSS [L9, L13]. Risk: the debug port is open to every local process while the app runs, and the webview holds the user's Modrinth session. Needs a mitigation (random port, close after attach) or a different route. Not tested; whether the env var replaces or adds to wry's own `--disable-features`/`--autoplay-policy` args is open.
- The launcher can sit in front via the shortcuts and the `modrinth` / `mrpack` registry commands (they call the exe directly), but the installer rewrites them on each update.
- Devtools for manual debugging are already on (source-based).
- `MODRINTH_EXTERNAL_UPDATE_PROVIDER` turns off the in-app update gate, if ever wanted.
- Ad blocking by DNS alone is not clean: the ad wrapper lives on `modrinth.com`, which the app needs.

Needs a modified exe:

- Changing any embedded asset (JS, CSS, HTML), the CSP strings, the ads-consent init scripts, capabilities, or Rust command behaviour.
- Cost: the Authenticode signature (Rinth, Inc., EV) is gone or invalid. Windows SmartScreen / Smart App Control may then warn or block (not tested). The PE checksum must be recomputed (not enforced for user-mode exes).
- No self-integrity check found: no wintrust import, no `WinVerifyTrust` or self-hash in `apps/app/src` or `packages/app-lib/src` (searched with rg). The updater verifies the downloaded installer with the minisign key [L10]; it never checks the running exe. Each update replaces the exe, so a patch must be re-applied after every update.

## Open questions

- Does `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` add to or replace the arguments wry passes in code? Settles with one real run with the owner's go, or Microsoft's WebView2 environment-options docs (no network allowed for this front).
- Does an edited same-origin JS asset load despite the per-file hash list? Reasoning says yes because of `'self'`; settles with one real run of a patched copy (owner's go needed).
- Does F12 open devtools in this build? Settles with a real run.
- Does Smart App Control or SmartScreen block an unsigned patched exe on a typical Windows 11 install? Settles with a VM test.
- The Tauri reference clone is newer than the pinned rev `7cc68e74`; the devtools-default and asset-format claims should be re-read at that rev.

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
