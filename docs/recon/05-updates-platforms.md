# 05 Updates, packaging and install locations

Recon front R5. Upstream `modrinth/code` at `1fad8eee` (2026-12-21). Checked 2026-12-21.

## Bottom line

- Official builds: Windows x64 and arm64 (NSIS per-user exe), macOS universal (dmg with a signed `.app`), Linux x64 and arm64 (AppImage, deb, rpm). All official builds have the built-in updater compiled in [U8][U12][U13].
- The updater checks at start and every 5 minutes, downloads in the background, and installs when the app exits. It restarts the app only if the user clicked "Reload" [U6][U14][U15]. On Windows it runs the NSIS installer silently [U8][U27].
- The updater is off in the Flatpak (environment variable `MODRINTH_EXTERNAL_UPDATE_PROVIDER`) and in dev builds (noop updater). AUR and Nix are community builds [U3][U23][U24][U25].
- A new version ships about weekly: median 6.0 days over the last 15 releases, with same-day hotfixes [U20].
- The frontend is compiled into the executable, so every update replaces what we patch. Re-apply runs on every update [U31].
- Recommendation: Windows and macOS: a per-user background watcher (logon task / launchd `WatchPaths`) that re-patches when the executable's version changes. Linux: a user-owned patched copy plus user-level `.desktop`, `modrinth://` and `.mrpack` registrations. A launcher shim alone is bypassed by deep links, file opens and the updater's relaunch.
- Risk: patching breaks the Windows Authenticode signature and the macOS code seal. The macOS seal is the harder problem; R4's method choice decides it.
- Superseded in part: the owner ruled out any resident process, so the watcher recommendation below no longer applies. The start hook is in `08-start-hook.md`.

## 1. Platforms, formats, builders, updater state

### Official (built by Modrinth in GitHub Actions, `theseus-build.yml` + `theseus-release.yml`)

| OS | Arch | Formats | Updater |
|---|---|---|---|
| Windows | x86_64, aarch64 | NSIS `*-setup.exe` (only NSIS is built: `--bundles "nsis,updater"`). No MSI. Update payload `*-setup.nsis.zip` | On [U12][U13] |
| macOS | universal (`--target universal-apple-darwin`) | `*_universal.dmg` holding `Modrinth App.app`. Update payload `Modrinth App.app.tar.gz` (same for both arch keys) | On [U12][U13] |
| Linux | x86_64, aarch64 | AppImage, deb, rpm. Update payload `*.AppImage.tar.gz` only | On in all three, see below [U12][U13][U19] |

Facts behind this:

- Release builds use `--config tauri-release.conf.json` on all three OSes. That file sets `build.features = ["updater"]`, adds the `updater` capability, the minisign public key and the endpoint [U8][U12].
- The `updater` Cargo feature only switches code paths. `tauri-plugin-updater` is always linked [U11].
- `are_updates_enabled()` returns true only when the feature is on AND `MODRINTH_EXTERNAL_UPDATE_PROVIDER` is unset [U3]. Upstream re-added this variable on purpose for external providers [U29].
- The noop updater (`updater_impl_noop.rs`) is compiled when the feature is off. Every update command then returns "updates are disabled in this build" [U2][U11]. Non-release CI builds use `tauri-dev.conf.json`, which does not add the feature [U12]. Guess: the noop path exists for dev builds and for distro builds from source. Note: `tauri-dev.conf.json` is referenced by the workflow but is not in the repo at this commit; the workflow may create it [U12].
- When updates are disabled on Linux (non-dev), the UI fetches `updates.json` every 5 minutes and only shows "Use your package manager to update" [U14].
- Signing: Windows binaries are Authenticode-signed (DigiCert via `jsign`). macOS is signed and notarized with Apple credentials. Update payloads are minisign-signed with the Tauri key [U8][U12].
- The modrinth.com/app page offers Windows and Mac downloads and sends Linux users to Flathub [U21]. GitHub releases carry all nine files [U20].

Open point: deb and rpm builds have the updater on, but the manifest only offers an AppImage payload for Linux [U13][U19]. Plugin source seen through search snippets picks the installer by a bundle-type marker the bundler writes into the binary. It rejects a non-deb payload on a deb build with `InvalidUpdaterFormat`. If the marker is missing it falls back to AppImage install [U28]. What happens on a deb/rpm install is unsettled (see Open questions).

### Community and store packages

| Package | Builder | Version seen | Updater |
|---|---|---|---|
| Flathub `com.modrinth.ModrinthApp` | Flathub repo `flathub/com.modrinth.ModrinthApp`. App ID verified via modrinth.com, publisher "Rinth, Inc". x86_64 + aarch64 [U22] | 0.23.1 (lags official 0.25.0) [U22] | Off: manifest sets `MODRINTH_EXTERNAL_UPDATE_PROVIDER=1` and `MODRINTH_APP_SOURCE=flatpak` [U23] |
| AUR `modrinth-app-bin` | Community maintainer; repackages upstream binary | 0.25.0-1, 2026-12-19 [U24] | Guess: on unless the PKGBUILD sets the variable. Not checked |
| AUR `modrinth-app-git` | Community, from source | 0.15.0 (2026-06, stale) [U24] | Guess: off if built without the feature |
| nixpkgs `modrinth-app` | Nix maintainers, from source (`modrinth-app-unwrapped` + wrapper) | 0.21.6, marked outdated [U25] | Guess: off (built without the release config). Not checked |
| winget `Modrinth.ModrinthApp` | winget-pkgs manifest pointing at the official NSIS exe | n/a [U26] | On (it is the official installer) |
| Homebrew cask `modrinth` | homebrew-cask, points at the official dmg | n/a [U26] | On. The cask notes that the app updates itself [U26] |
| Scoop | None found. One third-party page says "may be available" [U26] | — | — |

## 2. Install locations

The app identifier is `ModrinthApp` and the product name is `Modrinth App`. The main binary is `Modrinth App` (Windows, macOS) and `ModrinthApp` (Linux) [U7][U9].

| Item | Windows | macOS | Linux |
|---|---|---|---|
| Program | `%LOCALAPPDATA%\Modrinth App\Modrinth App.exe` + `uninstall.exe`. Per-user, no admin [U7][U30] | `/Applications/Modrinth App.app` (user drags from dmg) | AppImage: anywhere the user put it. deb/rpm: system paths, guess `/usr/bin/ModrinthApp` + `/usr/share/applications/`. Flatpak: `/var/lib/flatpak/app/...` or `~/.local/share/flatpak/app/...`. Nix: `/nix/store/...` |
| App data (DB, profiles, meta, settings) | `%APPDATA%\ModrinthApp\` [U16][U30] | `~/Library/Application Support/ModrinthApp/` [U16] | `~/.local/share/ModrinthApp/` (`$XDG_DATA_HOME`) [U16]. Flatpak guess: `~/.var/app/com.modrinth.ModrinthApp/data/ModrinthApp/` |
| Override | `THESEUS_CONFIG_DIR` env var replaces the data root [U16] | same | same |
| Launcher logs | `<data>\launcher_logs\session_*.log`, kept 14 days [U16][U17] | same | same |
| Caches | `<data>\caches\` (the user may move the config dir) [U16] | same | same |
| WebView data | `%LOCALAPPDATA%\ModrinthApp\` (WebView2 `EBWebView`). The folder exists on the test install [U30] | Guess: `~/Library/WebKit/ModrinthApp/`, `~/Library/Caches/ModrinthApp/` | Guess: under `~/.local/share/ModrinthApp/` and `~/.cache/ModrinthApp/` |

The patcher never writes to the data rows above (AGENTS.md rule). Only the program row matters for patching.

Privileges to write the program files:

- **Windows:** none, the install is per-user [U7]. Older per-machine installs (`Program Files`, Start menu shortcut for all users) are removed and migrated by the installer hook [U10].
- **macOS:** the user owns `/Applications/Modrinth App.app` when an admin user dragged it in. Writing into a notarized bundle breaks its code seal. Guess (grade S, not checked here): since macOS 13, "App Management" privacy permission is needed for another app to modify it.
- **Linux deb/rpm:** root.
- **Linux AppImage:** user-writable file, but its content is a read-only squashfs. Patching means extracting and rebuilding, or running a patched extracted copy.

Read-only by design: AppImage contents, Flatpak (ostree), Nix store, the macOS bundle (sealed by signature, not by file mode).

## 3. Update flow

**1. Check.** `checkUpdates()` runs once when the main UI mounts, then every 5 minutes. It calls `plugin:updater|check` [U14].

**2. Endpoint and request.** The endpoint is `https://launcher-files.modrinth.com/updates.json`, with the launcher user agent [U4][U8].
  - The manifest is a Tauri static JSON: `version`, `notes`, `pub_date`, `platforms.{linux,darwin,windows}-{x86_64,aarch64}.{url,signature}`, plus a Modrinth-only `install_urls` list [U13][U19].
  - Live on 2026-12-21: version 0.25.0, pub_date 2026-12-18T19:17:52Z, six platform keys [U19].

**3. Signature check.** The plugin verifies the downloaded payload against the minisign public key compiled in from `tauri-release.conf.json`. This cannot be disabled [U8][U27]. Nothing checks the files already installed.

**4. Download.**
  - On an unmetered network the download starts automatically. On a metered network the app asks first [U14].
  - The payload bytes are kept in memory (`PendingUpdateData`) until exit, not on disk [U1].
  - Guess from plugin source snippets: at install time on Windows the plugin writes the installer to a temp file [U28].

**5. Install trigger.** The update installs on `RunEvent::Exit`, i.e. on every exit while an update is pending [U6]. "Reload" in the UI sets `RestartAfterPendingUpdate=true` and closes the app [U15]. Without Reload, the update installs at the next normal exit and the app does not relaunch (`restart_after_install(false)`) [U6].

**6. Per-OS install.**
  - **Windows:** `installMode: "quiet"` [U8]. The plugin runs the NSIS installer with quiet args plus `/UPDATE`; only when `restart_after_install` is true (the user clicked Reload) it adds `/R` and `/ARGS` with the current args [U33]. Then it exits the app with `std::process::exit(0)` [U27][U28]. The installer relaunches the app when `restart_after_install` is true [U28]. Quiet mode cannot raise admin rights, which is fine for the per-user install [U27].
  - **macOS:** the `.app.tar.gz` is unpacked and replaces the whole `Modrinth App.app` bundle. Then `app.restart()` runs if requested [U6]. The bundle swap is from Tauri's documented design, not read in source here (grade S, guess).
  - **Linux AppImage:** the file at `$APPIMAGE` is replaced by the new AppImage [U28]. Guess for deb/rpm: the plugin runs `dpkg -i`/`rpm` through `pkexec`, but there is no deb/rpm payload in the manifest [U28][U19].

**7. On failure.** An "Update error" dialog shows and the changelog toast is cleared [U6].

**NSIS hooks** [U10]:
  - `NSIS_HOOK_PREINSTALL`: if a per-machine Start menu shortcut exists, it runs the old uninstaller elevated (`runas`). On failure it aborts with "Failed to uninstall old global installation". This is a one-time migration from the old all-users install.
  - `NSIS_HOOK_POSTINSTALL`: re-targets the desktop shortcut to `$INSTDIR\Modrinth App.exe` only if it points at the old per-machine install dir.
  - No uninstall hook exists, so uninstall is Tauri's stock NSIS uninstaller.

**What survives an update:**
  - Windows: the installer overwrites its own files in `%LOCALAPPDATA%\Modrinth App\`. In update mode the installer never runs the uninstaller, and its Install section has no `RMDir` and no wildcard delete, so extra files beside the exe survive an update [U33]. On uninstall, stock Tauri removes its files and only removes the folder if it is empty.
  - macOS: nothing inside the bundle survives (whole-bundle swap).
  - AppImage: the single file is replaced.
  - App data survives on every platform.

## 4. Release cadence

The last 15 app releases (GitHub `modrinth/code`, tags `v*`, none prerelease) [U20]:

| Tag | Published (UTC) |
|---|---|
| v0.25.0 | 2026-12-18 |
| v0.24.2 | 2026-12-11 |
| v0.24.1 | 2026-12-09 |
| v0.24.0 | 2026-12-02 |
| v0.23.6 | 2026-11-30 |
| v0.23.5 | 2026-11-24 |
| v0.23.4 | 2026-11-18 |
| v0.23.3 | 2026-11-12 19:44 |
| v0.23.2 | 2026-11-12 10:21 |
| v0.23.1 | 2026-11-05 |
| v0.23.0 | 2026-11-03 |
| v0.22.1 | 2026-10-29 |
| v0.22.0 | 2026-10-21 |
| v0.21.10 | 2026-10-16 |
| v0.21.9 | 2026-10-07 |

Intervals (days): 7.0, 2.0, 7.2, 1.8, 6.0, 6.1, 6.1, 0.3, 6.8, 1.7, 5.3, 7.7, 5.1, 9.0. **Median 6.0 days, mean 5.1**, 15 releases over 71 days [U20].

Re-apply runs about once a week, sometimes twice in a day. Minor bumps (0.x.0) happen about every 2–4 weeks and are the likely points where anchors break. The Flathub build lags several versions behind [U22].

## 5. Identifying the version without running the app

- **Windows:**
  - The PE version resource of `Modrinth App.exe` (Tauri fills it from `version`, guess grade A by convention, not read here).
  - `DisplayVersion` under the per-user uninstall key `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Modrinth App` (key name guessed from the `UNINSTKEY` use in [U10]).
  - A SHA-256 of the exe as the exact build id.
- **macOS:** `Contents/Info.plist` `CFBundleShortVersionString` / `CFBundleVersion`, plus a SHA-256 of `Contents/MacOS/Modrinth App`.
- **Linux:**
  - deb: `dpkg-query -W` on the package. rpm: `rpm -q`.
  - AppImage: the file name carries the version (`Modrinth App_<ver>_amd64.AppImage`) but users rename files, so hash the file.
  - Flatpak: `flatpak info com.modrinth.ModrinthApp`. Nix: the store path name.
- **All:** the version is also embedded in the frontend bundle. R6 covers what the static extraction shows [U31].
- **Rule:** key the patch state on (version string, SHA-256 of the main binary). The version is for humans; the hash is for anchor checks.

## 6. Re-apply trigger designs

Entry points that start the app [U5][U7][U18]:

- shortcuts (Start menu, desktop; the desktop one is re-targeted by the installer hook [U10])
- the `modrinth://` deep link (macOS also registers `modrinthscheme`)
- `.mrpack` file association
- the single-instance plugin, which forwards a second start's argument to the running instance
- the updater's relaunch: the NSIS installer on Windows, `app.restart()` on macOS/Linux [U6][U28]

No autostart: the app links no autostart plugin [U11].

### (a) Launcher shim

The user starts our launcher. It checks the version/hash, patches if needed, then starts the app.

- **Bypasses:**
  - The `modrinth://` and `.mrpack` registrations point at the real exe. Guess: the NSIS installer rewrites them on every update.
  - The installer's or `app.restart()`'s relaunch goes straight to the real exe.
  - The desktop shortcut gets re-targeted by the postinstall hook only if it points at an old per-machine install [U10].
  - In update mode the installer does not recreate Start menu or desktop shortcuts; it only re-targets one that points at an old main binary name [U33].
- **To cover each bypass:** re-register the scheme and association to the shim after every update. That needs the same "notice an update" trigger as (b), so the shim does not remove the need for (b).
- **Pros:** patching always happens before start; no resident process.
- **Cons:** fights the installer on every update; on macOS a shim app needs its own signing.

### (b) Watcher or scheduled agent reacting to the executable changing

- **Windows:** a per-user logon task (Task Scheduler, no admin) runs a small resident watcher on `%LOCALAPPDATA%\Modrinth App\`. On change it waits until no installer and no app process from that path runs, compares (version, hash) with its state, and re-patches. A logon-time check covers changes made while it was not running.
- **macOS:** a launchd user agent with `WatchPaths` on `/Applications/Modrinth App.app/Contents/Info.plist` (native, no resident code). It re-patches and re-signs ad hoc.
- **Linux:** a systemd user `.path` unit (`PathChanged=`) on the AppImage file, or on the patched-copy source.
- **Gap:** after "Reload", the installer relaunches the app at once [U6][U28]. That session runs stock until the next start, unless the watcher waits and restarts the app. Guess: a patched UI could call `set_restart_after_pending_update(false)` so the app does not relaunch, and the watcher starts it after patching [U6][U15].
- **Pros:** covers every entry point, since the real exe itself is patched.
- **Cons:** a background component; a short stock window after updates.

### (c) Hooking the updater's install step

- The install step lives in the app binary (Rust, `RunEvent::Exit`) and in the signed NSIS installer from Modrinth's server [U6][U8].
- Changing the installer is impossible because of the minisign check [U27].
- Changing the Rust exit path means patching native code, which every update replaces.
- The only practical hook is the "lite" variant in (b): steering the restart flag from the patched frontend.
- **Verdict:** not a standalone trigger.

### (d) Patch that lives outside the replaced files

- It would need a load path the app reads from user-owned locations: environment variables, WebView runtime options, a data-folder file the frontend executes.
- Frontend assets are compiled into the exe [U31], and the CSP allows scripts only from `'self'` plus listed hosts [U7], so nothing obvious exists.
- If R4 finds one (for example a WebView2 option from the environment on Windows), no re-apply is needed. Only an anchor check on start would remain.
- **Verdict:** the best option if it exists. This front cannot settle it; R4 owns it.

### Recommendation per OS (pending R4)

- **Windows:** (b) per-user logon watcher plus (c-lite) restart steering. Patch the exe in place only when no process from the install path runs.
- **macOS:** (b) launchd `WatchPaths` agent, re-patch plus ad hoc re-sign of the bundle. Confirm Gatekeeper and App Management behavior on a test Mac before committing to file patching. If that fails, (d) or a patched copy outside `/Applications` is the fallback.
- **Linux AppImage:** a patched copy in a user folder (rebuilt from the official AppImage), plus a systemd user path unit on the original, plus user-level `.desktop`, `x-scheme-handler/modrinth` and `.mrpack` MIME registrations pointing at the copy (user entries override system ones without root).
  - The copy's own updater would replace the copy itself. Guess: that is fine if the path unit watches the copy.
- **Linux deb/rpm:** the same user-copy approach (system files need root).
- **Flatpak and Nix:** out of scope for v1 (read-only; Flatpak updates are distribution-managed).

## 7. Safety

- **Backup:** before the first patch of a given (version, hash), copy the original main binary (Windows exe, macOS whole bundle or `Contents/MacOS` binary + resources, Linux AppImage) into the patcher's own folder, keyed by version and SHA-256.
  - Never write the backup into the app's install or data folder.
  - Keep the last two versions; delete older ones.
- **Restore:** copy the backup back after checking its hash. Another way back to stock on every OS: reinstall the official installer for that version (GitHub release assets [U20]), or let the next official update overwrite everything.
  - Uninstalling the patcher must restore first, then remove its watcher, task, agent and registrations.
- **App running:**
  - Never patch while any process from the install path runs. On Windows a running exe cannot be overwritten.
  - Never patch while the NSIS installer from the update runs.
  - Detect processes by image path, not name.
  - If the app is running, defer and retry. Do not kill it unasked.
  - The single-instance plugin [U5] means a second start only forwards arguments, so a start during patching would hit a half-written file. Write to a temp file and rename atomically.
- **Updater meeting a modified file:**
  - The Tauri updater verifies only the downloaded payload, not installed files [U27].
  - Windows: guess, by NSIS design: the silent installer overwrites the patched exe without complaint.
  - macOS: the bundle swap discards the modified bundle.
  - AppImage: the file is replaced.
  - So an update always returns the user to stock for that version. That is also why re-apply is needed.
- **Signatures:**
  - Windows: patching invalidates the DigiCert Authenticode signature [U8]. A locally written file carries no Mark-of-the-Web, so SmartScreen should not prompt (unverified, needs a VM test).
  - macOS: patching breaks the notarized seal. This needs an ad hoc re-sign and may trigger Gatekeeper or App Management prompts (guess, see Open questions).
- **Fail closed:** if (version, hash) is unknown or an anchor is missing, skip that module, leave the original in place and report it. This matches the AGENTS.md rule.

## Open questions

1. **Deb/rpm self-update:** what do official deb/rpm installs do when they find an update? The manifest has no deb/rpm payload. Settle by reading `tauri-plugin-updater` 2.10.1 (the locked version [U32]) `src/updater.rs` (`install_inner`, platform key lookup) and checking whether the deb binary carries the bundle-type marker.
2. **Windows installer details:** the exact NSIS args for `quiet` and the relaunch mechanism, and whether the installer rewrites `modrinth://`, `.mrpack` and the Start menu shortcut in `/UPDATE` mode. Also whether extra files in the install dir survive update and uninstall. Settle by reading Tauri's NSIS template (`tauri-bundler` `installer.nsi`) and the plugin's Windows install code.
3. **macOS install details:** the exact bundle-swap steps (temp location, rollback, behavior on a non-writable `/Applications`). Also whether an ad-hoc re-signed modified bundle launches without prompts on current macOS, and whether App Management permission is required. Settle with a plugin source read and a test Mac.
4. **Community builds:** PKGBUILD of `modrinth-app-bin` and nixpkgs `package.nix`, to see whether they set `MODRINTH_EXTERNAL_UPDATE_PROVIDER` or build without the feature.
5. **`tauri-dev.conf.json`:** where it comes from in CI. It is not in the repo at the pinned commit.
6. **WebView data paths on macOS and Linux:** unverified. Settle on a test machine.
7. **Per-user uninstall key:** the exact name and `DisplayVersion` value. Settle by reading the registry on a test install (owner's go needed on this PC).

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
