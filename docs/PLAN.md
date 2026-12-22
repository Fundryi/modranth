# Plan

Eight phases. P0 to P3 are Windows, P4 is Linux, P5 the features ported from `modrinth-extras`, P6 macOS, P7 the features that need third-party hosts. P4 and P5 run in parallel.
Test numbers T1 to T24 are defined in [DESIGN.md](DESIGN.md#tests), with their results. Scope is in [SCOPE.md](SCOPE.md).
No dates and no estimates.

| Phase | Status |
|---|---|
| P0 Windows prototype | done, three points open |
| P1 Loader and `ads` | done, signed out |
| P2 Default modules, panel, update prompt | accepted signed out |
| P3 Windows installer and first release | installer accepted; no release yet |
| P4 Linux | accepted signed out; no release yet |
| P5 Feature modules | twelve built and tested signed out |
| P6 macOS | not started |
| P7 Third-party hosts | not started |

## P0 Windows prototype in a VM

**Result:** the proxy DLL `pdh.dll` loads with the stock app on every start route tried, its script runs before the app's entry module in the main webview, also after an update, and a second start injects nothing.

**Settled:** T1 to T18, results in DESIGN. T5 was not needed.

**Open:** Smart App Control (T6), Windows 10 (T1), a game launch (T2, needs an account).

## P1 Loader, module contract and `ads`

**Result:** no ad webview, slot, leftover space or consent popup; the sidebar is 300 px wide; nothing shows first and vanishes. With `pin` broken on purpose `ipc-css` gives the same picture; with both broken the app shows its stock layout after one reload and the notice says so.

**Open:** the signed-in states, and the download panel with a download in progress.

## P2 Other promotion modules, settings panel, update prompt

**Goal:** all default modules, the settings panel and update handling work in the VM.

Accepted on 0.25.0 and 0.25.1, signed out:

- [x] Every promotion item that shows without an account behaves as its default says.
- [x] The panel lists every module with its state; switches, options and the update mode are kept over a restart. A click beside it closes it and returns the focus to the left-nav entry.
- [x] After an app update the modules run again by themselves; in ask mode the page stays stock until "Re-apply" (T19).
- [x] Modules with broken anchors stay off, the app is stock for them, and the notice stays clear of the window buttons.
- [x] Two starts that do not finish turn the modules off; "Turn modules on again", run once without modranth, and safe start work.
- [x] The app's own stored keys are untouched.
- [x] A normal start takes as long as in the stock app [K72].

Open:

- [ ] Time of the first start after an install; the measurements scatter too much [K72].
- [ ] Items that need an account: avatar menu, badge link, a user with and without servers, server list options, server survey, Medal trial, support chat (T15, T16).

## P3 Windows installer and first release

**Goal:** a user can install, check, and remove modranth on Windows with one command each.

Accepted with the real app in a test VM:

- [x] `install`, then a start from the Start menu shows the patched app.
- [x] `status` is right in every state; `--dry-run` changes nothing.
- [x] The app updates itself and stays patched without a new `install`.
- [x] `install` and `uninstall` refuse while the app runs, and keep a foreign `pdh.dll`.
- [x] `uninstall` leaves the install folder as the official installer left it; `--forget-settings` removes our keys and no others.
- [x] The package with all seventeen modules: install, app update, `news` on and off, a theme from the first frame, quick search, uninstall [K73].

Open:

- [x] `uninstall` after the app folder was moved or renamed, or the app was removed (DESIGN, "Back to stock"); update from an older modranth [K76].
- [ ] The refusals for Smart App Control and a wrong architecture on a real system (T6).
- [ ] arm64 build of the DLL and the CLI.
- [ ] Signing, if OW1 gives a certificate.
- [ ] First run on a real install after the owner's go (OW2).
- [ ] The release itself: archive and upload.

## P4 Linux

**Goal:** the same bundle runs on the AppImage and the deb.

**Status:** accepted with the real app in a test VM, deb and AppImage, signed out (T20). No release is made.

- [x] `crates/hook-linux/`: library, user script, version from the program.
- [x] CLI for Linux: finding the app, two menu entries, default programs, undo.
- [x] `scripts/package-linux.sh`, x64.
- [x] Menu start, install, `status` and uninstall with both packages; the AppImage stays patched after its own update and restart.
- [x] Links and `.mrpack` files with both packages; safe start and foreign menu entries with the deb.
- [x] All twelve feature modules together, with both packages [K74].
- [ ] A running game (needs an account), rpm, arm64.
- [ ] The release itself.

**Done when:** in the VMs every start route of T20 shows the patched app, the AppImage is still patched after its own update and restart, the library does nothing in any other process (on the deb it is not in them at all), and `uninstall` leaves the user's menu entries and default programs as they were.

**Leaves out:** Flatpak, Nix, starts from a terminal (documented limit).

## P5 Feature modules

**Goal:** port the `modrinth-extras` features that need no third-party host.

**Status:** twelve modules built, all off by default, tested in the real app on Windows and Linux, signed out [K73][K74].

- [x] `themes`, `gallery-background`, `dependencies`, `quick-search`, `notifications`, `project-cards`, `activity`, `version-links`, `quick-actions`, `sidebar-layout`, `translation`, `snow`.
- [x] `NOTICE` with the list of derived files.
- [x] Anchors checked against 0.25.0 and 0.25.1.
- [x] Windows: each module alone and all together; switched off, no trace is left.
- [x] All twelve on: no measurable difference in start time [K75].
- [x] Each module with its anchors broken on purpose, at the start and later on a page: off or named in the notice, the page as stock [K76]. The later case of `notifications` and `quick-actions` needs an account.
- [ ] Dragging the window by its title bar while `snow` runs.
- [ ] `notifications` and `quick-actions` with an account.
- [ ] A real translation, on a machine where the web view offers one.
- [ ] `collection-instance`: open (OW4).

**Done when:** each module works in the VM on the current app version, switches itself off cleanly when an anchor is broken on purpose, and leaves no trace after it is switched off.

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
| Modrinth adds DLL directory restrictions | any update | T1; the last run in `status` is older than the last start | Exe-asset patch from report 08 (signature lost), needs a new design round |
| An app update moves the WebView2 hook point | any update | T4 | In-process CDP (T5) with owner decision on the port, or the exe-asset patch |
| Smart App Control or antivirus blocks the unsigned DLL | P3 | T6, T7, user reports | Signing (OW1); the CLI refuses on Smart App Control machines |
| Vue or vue-i18n internals change in an app update | any update | `pin` strategy reports skipped | `ipc-css` strategy keeps `ads` complete |
| Tauri changes its IPC protocol, or the app switches to the postMessage path | any update | Notice "Requests of the app cannot be filtered right now.", IPC anchors fail | Modules without IPC keep running; `ads` needs a new strategy |
| Anchors renamed in a minor release (about every two to four weeks) | any update | Skipped modules in the notice | User runs the installer again for a newer bundle |
| macOS re-patch refused or races the relaunch | P6 | T21, T23 | Wrapper app design of report 08 |
| Linux desktops that ignore `mimeapps.list` | P4 | T20 | Documented limit |
| Origin or storage location changes (for example an HTTPS scheme) | any update | Settings appear reset | Defaults apply; fail safe |
