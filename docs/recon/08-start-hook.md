# 08 Start hook: getting our code to run on every start, with no resident process

Front R4, follow-up. Upstream `modrinth/code` at `1fad8eee`, Tauri at the pinned rev `7cc68e74`, updater plugin at Modrinth's fork rev `998825c7`. Checked 2026-12-21.

Constraints from the owner: (1) no resident process of ours; code runs inside the app's process, or as a short-lived process at app start or update install; (2) editing the app's own files is allowed if the user can always return to stock. Required: after the app updates itself, the next start notices and re-applies (automatically or after asking) on every start route: shortcut, `modrinth://` link, `.mrpack` file, the updater's relaunch, the single-instance hand-off.

This report replaces the watcher recommendation of `05-updates-platforms.md` and the debug-port recommendation of `04-injection-methods.md`.

## Bottom line

- Every start route ends in the same program file: the exe on Windows [H1][H15], the bundle binary on macOS [H5][H7][H11], the AppImage or `.desktop` entry on Linux [H3][H24]. So the only hooks that cover all five routes live in or next to that file. A launcher or shortcut alone always misses the updater relaunch and, on Windows, the protocol and `.mrpack` keys, which every update rewrites [H1].
- Windows primary: a proxy DLL in the install folder, loaded by the signed stock exe at start. Updates overwrite only their own files and never wipe the folder, so the DLL survives [H1][H3][H12][H13]. Nothing has to be re-applied after an update. The DLL injects our loader in-process.
- macOS primary: a weak load command in the app binary pointing at our dylib outside the bundle, then an ad-hoc re-sign. An update replaces the whole bundle [H3], so our dylib re-patches the new bundle in-process right after the app installs the update at exit, before the process ends [H5]. Cost: loses notarisation and Team ID, and camera/microphone grants need re-approval after each update (inferred).
- Linux primary: a user `.desktop` file and user MIME defaults that start the app with `LD_PRELOAD` of our `.so`. All of these live outside the AppImage and the package, so updates do not touch them [H3][H24].
- Ask-or-auto is shown inside the app's own page by our loader ("App updated to X. Re-enable N patches?"), so no code of ours needs a window before the app has one.
- Biggest risk: Windows antivirus and Smart App Control treat an unsigned DLL beside a signed exe as side-loading [H21]. Signing our DLL is close to required.

## A. What survives an update

### Windows (NSIS, verified at the pinned revs)

- **Installer arguments.** The app sets `installMode: quiet` [H25]. With the user's "Reload" the updater runs the installer as `/S /UPDATE /R /ARGS <current args>`; without it, `/S /UPDATE` only [H3:865-895][H4:41-58][H5:395-445]. It starts the installer with `ShellExecuteW("open")` and then calls `std::process::exit(0)` [H3:825-863].
- **Install folder.** The updater runs the installer silently (`/S`), so its pages and their callbacks do not run (standard NSIS silent mode, inferred). That includes the reinstall page, the only place that could run the per-user uninstaller; in update mode that page would jump to "done" anyway [H1:187,310-321]. The Install section first runs Modrinth's pre-install hook: if an all-users Start Menu shortcut exists, it runs the uninstaller of the old per-machine install [H2:33-58]. That removes the old per-machine install, not the per-user folder. Then the section `File`s the main exe and writes the uninstaller [H1:638-680]. It deletes only an old main binary whose name changed [H1:691-694]. The Install section never runs the per-user `uninstall.exe` and has no `RMDir` and no wildcard delete [H1:638-741]. Foreign files beside the exe survive (verified in source).
- **Shortcuts.** Start Menu and Desktop shortcuts are skipped in update mode [H1:914-977]. Each function first re-targets a shortcut that points at an old main binary name, then returns in update mode before creating anything. Modrinth's post-install hook only re-targets a Desktop shortcut that pointed at an old per-machine install [H2:60-67]. A shortcut we re-pointed survives.
- **Protocol key and `.mrpack`.** Written on every install, update included: `HKCU\Software\Classes\modrinth\shell\open\command = "<exe>" "%1"` and the `.mrpack` association through `APP_ASSOCIATE` [H1:663-676][H11]. Anything we change there is reset by each update.
- **Uninstall key.** Rewritten on every install (DisplayVersion, UninstallString and so on) [H1:686-718].
- **Relaunch.** With `/R` the installer starts `$INSTDIR\Modrinth App.exe` with the saved args through `nsis_tauri_utils::RunAsUser` [H1:745-753]. That is the exe path itself, not a shortcut, so a launcher never sees it. Whether `RunAsUser` passes our environment on is unknown; it runs under the desktop user's token (guess).
- **Full uninstall** deletes known files and the folder only if it is empty [H1:776-822]. A DLL of ours would stay behind, so our own remove step deletes it.

### macOS (verified in the updater fork)

- The `.app.tar.gz` is extracted into a temp folder, the current bundle is renamed to a backup, the old path is removed (`remove_dir_all`) and the new bundle is renamed into place. If that is denied, it runs `rm -rf` and `mv` through an admin AppleScript prompt. Then it runs `touch` on the bundle [H3:1275-1368].
- This happens inside the app process on `RunEvent::Exit`; afterwards the app either calls `app.restart()` or just ends [H5:395-445].
- So nothing inside the bundle survives: no added file, no changed `Info.plist`, no re-signature. Files written by the app itself carry no quarantine attribute (inferred; standard quarantine only tags downloads by quarantine-aware apps). A wrapper or dylib outside the bundle survives.
- `app.restart()` re-reads `CFBundleExecutable` and spawns it with `std::process::Command`, which inherits the environment of the exiting process [H7:74-128].

### Linux (verified in the updater fork)

- **AppImage.** The file at `$APPIMAGE` is renamed to a backup, and the new AppImage is unpacked or written to the same path with the old permissions [H3:1034-1100]. Path unchanged, content fully new.
- **deb/rpm.** The updater would run `pkexec dpkg -i` or `rpm -U` [H3:1100-1175], but the manifest offers no deb or rpm payload, so these builds do not self-update in practice [H25]. The package manager replaces system files. User files under `~/.local/share` and `~/.config` are never touched (inferred, standard package behaviour).
- `app.restart()` re-runs `$APPIMAGE` (or the binary) with the inherited environment [H7].

## B. Start hooks without a resident process

### Windows

**(1) Re-pointed shortcuts, protocol and `.mrpack` commands to a short-lived launcher.**
Shortcuts survive updates [H1]. The protocol and `.mrpack` keys are rewritten by every update [H1]. The updater relaunch and the post-install `RunAsUser` start the exe directly [H1]. The launcher could rewrite the keys at each of its own starts, but after an update the first `modrinth://` link or `.mrpack` open goes to the stock exe. Coverage: shortcut always; protocol and `.mrpack` only until the next update; relaunch never. Privileges: none (HKCU). AV risk: low. Removal: restore the keys and shortcuts. Verdict: does not meet the requirement alone.

**(2) DLL in the app folder, loaded by search order.**
- Facts. The exe has 35 or 36 static imports (see 06, which counts 36 [H15]), no delay imports, no `WebView2Loader.dll` [H12]. It imports `LoadLibrary*` but not `SetDefaultDllDirectories`, `AddDllDirectory` or `SetDllDirectory`. Those names do not appear anywhere in the file [H12][H14]. Load-config `DependentLoadFlags` is 0. The manifest only declares Common Controls v6 [H12]. So for statically imported DLLs that are not KnownDLLs and not API sets, the application folder is searched first [H22].
- Candidates. Static imports of the exe that may be outside KnownDLLs: `powrprof.dll`, `psapi.dll`, `userenv.dll`, `pdh.dll`, `dwmapi.dll`, `iphlpapi.dll`, `bcrypt.dll`, `crypt32.dll` [H12]. The registry key is not the whole list; the kernel's `\KnownDlls` object directory is. On Windows 11 25H2 that directory holds `psapi.dll` (also listed in the registry key) and `crypt32.dll` (not in the registry key, added as a dependency of listed DLLs), so neither is ever taken from the application folder; the other six are absent from it and load from the application folder [H13][H27]. Excluded: the `api-ms-win-*` API sets (resolved by the API set schema); `ntdll`; `bcryptprimitives` (already loaded by the system before the exe's imports, inferred); `comctl32` (redirected to WinSxS by the manifest); and the KnownDLLs `kernel32`, `user32`, `gdi32`, `advapi32`, `shell32`, `shlwapi`, `ole32`, `oleaut32`, `combase`, `imm32`, `ws2_32`. The static WebView2 loader also carries the string `version.dll` [H14], a likely dynamic load (inferred). The Windows 10 KnownDLLs list was not measured.
- Survives update: yes [H1]. Coverage: all five routes, because every route starts this exe. The second instance of a single-instance hand-off also loads the DLL, but it creates no webview, so our injection never fires there (inferred). The sandbox helper is the same exe started as `Modrinth App.exe --modrinth-sandbox-helper`, handled at the very start of `main` [H5:125-133], so it loads the DLL too. Any work in `DllMain` or at process start (environment variables, a CDP thread, hooks) must check the command line and do nothing in the helper and in the hand-off instance. Privileges: none, the folder is per-user. Signing: the exe's signature stays valid. Our DLL is unsigned unless we sign it. Smart App Control blocks unsigned DLLs when it is on [H21], and Defender heuristics know DLL side-loading (inferred). Removal: delete one file. Failure mode: if Modrinth adds `SetDefaultDllDirectories` or a delay-load change, the DLL is simply not loaded and the app runs stock. That is fail-closed.
- Inside the process, two ways to add a document-start script:
  - (a) Before the webview exists, set `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=0` for our own process. The runtime appends env args to the app's [H17]. Then a CDP client thread inside the app attaches and calls `Page.addScriptToEvaluateOnNewDocument`. Simple, but a localhost port is open while the app runs. `WEBVIEW2_WAIT_FOR_SCRIPT_DEBUGGER` exists [H17] and may close the race before the first page loads (untested).
  - (b) No port: hook the WebView2 environment creation and call `ICoreWebView2::AddScriptToExecuteOnDocumentCreated`, which runs before any page script [H18]. The loader is static inside the exe, so the entry point has to be caught where the loader resolves the runtime DLL (a `GetProcAddress` hook in our own process; the internal export name is undocumented). Effort high, but no port and deterministic.

**(3) Per-app WebView2 `AdditionalBrowserArguments` policy value.**
Real and per-exe [H17], but arguments alone inject nothing. `--remote-debugging-port` needs a client process. Extensions need the host to set `AreBrowserExtensionsEnabled`, and the app does not [H19][H26]. `--load-extension` is undocumented for WebView2, and Chromium-branded builds dropped it from version 137 [H20]. Writing under `Software\Policies` usually needs admin (guess). Not usable.

**(4) Exe with our loader in its embedded assets.**
Prepending our loader to the entry module `index-*.js` (a fixed slot; a larger asset needs relocation, and every pointer has a base relocation) works with the CSP, because `script-src` keeps `'self'` (inferred, see 04) [H26]. It breaks the EV Authenticode signature. There is no self-check in the app [H15]. A locally modified file has no Mark-of-the-Web, so SmartScreen should not prompt (unverified, needs a VM test). Smart App Control would (inferred from [H21]). Every update replaces the exe [H1]. So this needs a re-patch trigger at start, and only (2) covers all routes. A patched running exe can be renamed and replaced on disk, and the change takes effect at the next start (inferred, standard Windows behaviour).

**(5) App Paths and IFEO.** App Paths only affects starts by bare name from the Run box or ShellExecute, not shortcuts, protocol or file opens: useless. IFEO `Debugger` or `VerifierDlls` cover every route, but they sit in HKLM (admin), and the `Debugger` value is a known malware persistence pattern that antivirus flags. Rejected.

### macOS

- **Wrapper `.app` outside the bundle** that execs `Contents/MacOS/Modrinth App` with `DYLD_INSERT_LIBRARIES`. The real app allows this through `allow-dyld-environment-variables` plus `disable-library-validation` [H11][H23]. The real app stays notarised and untouched. Routes: the wrapper's own Dock icon or Spotlight entry. `modrinth://` and `.mrpack` only if the user makes the wrapper the default handler; LaunchServices keeps one default per scheme or type. Newer macOS may ask the user to confirm the change (guess). The real app also claims `modrinth` and `modrinthscheme` in its `Info.plist` [H11]. After an update it is re-registered because of the `touch` [H3]. A stored user default should stay (inferred). The updater relaunch inherits the env [H7], so it is covered when the session started through the wrapper. Gap: any start of the real app by Dock, Finder or Spotlight runs stock, and nothing of ours notices. Privileges: none.
- **Changes inside the bundle** (a weak `LC_LOAD_WEAK_DYLIB` to our dylib at an absolute path outside the bundle, or `LSEnvironment` in `Info.plist`). Covers every route, because LaunchServices starts the binary for all of them. Costs of the ad-hoc re-sign with the entitlements kept:
  - Notarisation and Team ID are gone. Gatekeeper only assesses quarantined apps, and our edit adds no quarantine, so no prompt (inferred).
  - TCC grants keyed to the old designated requirement (camera and microphone, used by Minecraft mods [H11]) need re-approval after each re-sign (inferred).
  - Keychain: no keychain crate in the app's Cargo files, so none expected (checked Cargo.toml only).
  - The updater verifies only the downloaded payload's minisign signature [H3][H25], so it still works.
  - Open risk: macOS 13+ App Management may refuse or prompt when an app without the vendor's Team ID replaces `/Applications/Modrinth App.app` (unverified).
  - Because the update wipes the bundle [H3], this needs the in-process re-patch in D.
- **DYLD and child processes.** The app starts Java and its own sandbox helper (`--modrinth-sandbox-helper` [H5]). They inherit `DYLD_INSERT_LIBRARIES`. A hardened-runtime Java without the DYLD entitlement ignores it (inferred). The helper is the app binary, so our dylib must check its arguments and do nothing there.

### Linux

- **User `.desktop` file** with the same desktop-file ID in `~/.local/share/applications`. It shadows the system or AppImage entry, because user data dirs come first [H24]. `Exec=env LD_PRELOAD=<our .so> <app> %u`, so no launcher process is needed. Defaults for `x-scheme-handler/modrinth` and `application/x-modrinth-modpack+zip` (the app's MIME type [H11]) go in `~/.config/mimeapps.list`, pointing at our entry [H24]. All of this survives AppImage replacement and package upgrades (inferred). The updater relaunch inherits `LD_PRELOAD` [H7]. Gap: starting the binary from a terminal, or a desktop that ignores `mimeapps.list`. Privileges: none. Signing: none enforced. Removal: delete our `.desktop` file and the two MIME lines. Our `.so` must do nothing in child processes such as Java (check `/proc/self/exe`).
- **AppImage placement.** The updater writes to `$APPIMAGE` [H3]. Pointing our entry at the user's AppImage path keeps working after updates. A patched, repacked AppImage of ours would be overwritten by the updater, which writes to whatever `$APPIMAGE` names.
- **Flatpak.** The env var must reach the sandbox (`flatpak run --env=…`) and the `.so` must be visible inside it. Not studied; updates are off there anyway [H25].

## C. Detection at start

Our state lives in our own folder (never the app's data folder): app path, size, mtime, version (Windows version resource; macOS `CFBundleShortVersionString` + `CFBundleVersion`; Linux file size and mtime of the AppImage or package version), SHA-256 of the stock file, SHA-256 of our patched file if we patched one, our patcher version, and per module the build it was last verified on.

Order of checks, cheapest first:

1. Stat the app file (size, mtime). If they equal the recorded patched values, the app is patched and current. No hashing.
2. Otherwise read the version. A new version means the app updated.
3. Only when size or mtime differ but the version does not, hash. Then look for our marker string inside the patched asset (for example `modranth:<patcher version>:<build hash>`).

| Case | How it is recognised | Action |
|---|---|---|
| Never patched | no state file, no marker | first-install flow |
| Patched and current | stat equals recorded patched values | run modules |
| Updated (stock again) | new version, no marker | auto: re-apply; ask: prompt |
| Patched by older patcher | marker with an older patcher version | re-apply with the current patcher, keep settings |
| Partially patched | marker present but hash matches neither stock nor expected patched file | restore from our stock backup, then re-apply |
| Build no anchor matches | version known or new, anchors fail | leave the app stock (or run only modules whose anchors match), show "N patches skipped for version X" |

With the in-process designs (Windows DLL, Linux `LD_PRELOAD`, macOS load command), "patched" means our loader runs. Steps 1 to 3 run in-process in a few milliseconds. The per-module anchor check runs in the page. Where the prompt appears:

- In-process designs: in the main page, after the app UI is up. This is the uniform choice.
- Windows exe-patch fallback: the DLL could show a native `TaskDialog` before the webview exists. Better: run stock for that session, prompt in the page through the run-time injector, and apply on the next start.
- macOS exit-time re-patch: no window exists then, so the auto/ask choice is applied at the next start, in the page.

## D. Hooking the update itself

What our page script can see (verified in source):

- Tauri's IPC calls the global `fetch` at call time [H8: ipc-protocol.js:37]. A wrapper of ours on `window.fetch` sees every command, including `plugin:updater|check`, `enqueue_update_for_installation` (resolves when the download is complete) and `set_restart_after_pending_update` (the user clicked Reload) [H6][H9].
- That holds only while `fetch` works. If an IPC `fetch` rejects for any reason, Tauri retries that same call through `window.ipc.postMessage` and sends every later IPC call of the document through `postMessage`, past `fetch` [H8: ipc-protocol.js:17,25-28,59-68,70-85].
- A response counts as success only with the header `Tauri-Response: ok`. Any other response goes to the error callback and rejects the `invoke` promise [H8: ipc-protocol.js:42-44].
- The frontend also writes `localStorage['modrinth-app-update-prompt-state']` with stage `downloaded` [H9].
- `window.__TAURI_INTERNALS__.invoke` cannot be wrapped by a script that runs after Tauri's init scripts: it is defined with `Object.defineProperty` and no `writable` or `configurable` flag [H8: core.js:81]. `window.__TAURI_INTERNALS__` itself and its `postMessage` are defined the same way [H8: webview.rs:173, ipc-protocol.js:88-90]. A script that runs before Tauri's init scripts is not bound by this; whether a native document-start script can be registered ahead of Tauri's is untested.
- The install itself runs only on `RunEvent::Exit`, in Rust [H5].

Commands that could start a program:

- `plugin:utils|open_path` is granted by `utils:default` with `AllowAllCommands` [H10]. It calls the opener from Rust with an arbitrary path, so the JS-side opener scope does not apply [H10]. On Windows, opening an `.exe` this way runs it (ShellExecute "open").
- `opener:default` URL opening (scope not read).

Using `open_path` to start our re-patcher misuses a "show this folder" command. It runs any path with no check, and it depends on how each OS opens executables (Linux `xdg-open` usually does not run them). Fragile and unsafe as a design; listed only for completeness.

Per OS:

- **Windows.** The installer runs after the app has exited [H3]. A re-patcher would have to be started before exit and wait for the installer, which makes it a companion process. With `/R` the installer relaunches the stock exe at once [H1], so the session after an update races the re-patcher. Not worth it: the DLL survives, so there is nothing to re-patch.
- **macOS.** The install happens inside the app process; afterwards the process exits or calls `restart()` [H5][H7]. A dylib of ours already in the process can register an `atexit` handler, see that the bundle on disk now has a new `CFBundleVersion`, re-insert the load command and re-sign. This is code in the app's own process, so it is allowed. With Reload, `restart()` spawns the new binary before `exit` runs our handler. If our dylib exported `DYLD_INSERT_LIBRARIES` into its own process environment at load, that child inherits it and is injected anyway [H7]. If the re-patch fails, for example on the admin-prompt path or an App Management refusal, the next start is stock and nothing of ours runs. The wrapper fallback catches that only when the user starts through it. Known problems of this design: (1) with Reload, `restart()` spawns the new binary first and only then calls `exit(0)` [H7:117-125], so the `atexit` re-patch edits and re-signs the bundle while the relaunched app is already starting from it; (2) an exported `DYLD_INSERT_LIBRARIES` reaches every child process the app starts for the rest of the session (Java, the sandbox helper), not only the relaunched app.
- **Linux.** Nothing is needed: the hook is outside the AppImage.

Comparison: re-patch right after the update is only clean where the install runs inside the app (macOS, Linux). Detect at next start needs a hook that survives the update, which exists on Windows (DLL) and Linux (`.desktop`), not on macOS. Hence the macOS design uses the update hook, and the others use start detection.

## E. Run-time injection with a process that exits

- **Debug port plus a one-shot `Runtime.evaluate` after load.** The app is a single-page app, so the code stays until the main document reloads. Reload paths exist: `window.location.reload()` after an account switch [H9: App.vue:1287] and in the error modal [H9: ErrorModal.vue:134,141]. Our code is then gone for the rest of the session. Scripts added with `Page.addScriptToEvaluateOnNewDocument` belong to the CDP session and end when our client disconnects (inferred). So any after-load script needs a client that stays connected, which is a companion process.
- **Ordering.** The ads child webview is created when the frontend calls `plugin:ads|init_ads_window`. That happens from an immediate watcher once `stateInitialized` turns true, and again from the sidebar promotion component on mount and resize [H9: App.vue:1400-1418, promotion.vue:44-77][H6]. A document-start `fetch` wrapper sees the first call. What it can return: a rejection makes Tauri replay the call over `postMessage`, so the ad webview is still created, and moves all later IPC to `postMessage` [H8]; a response without `Tauri-Response: ok` rejects the `invoke` promise, and neither caller catches it (the watcher awaits without `try`, the promotion component does not await) [H9]; a promise that never settles leaves two callback entries behind per call; only a response with `Tauri-Response: ok` and a JSON body resolves the call cleanly [H8]. A late one-shot script misses the first call: the ad webview already exists, so it can only call `hide_ads_window` afterwards. Tauri's own init scripts run first and freeze `invoke`, so a page script that runs after them sees IPC only through `fetch`, and only until the first IPC `fetch` rejection [H8].
- **In-process library.** No second process. A script added through `AddScriptToExecuteOnDocumentCreated` (WebView2) [H18], a `WKUserScript` (macOS) or a `WebKitUserScript` (Linux) stays for the webview's life and runs again after every reload (inferred from the API semantics). This is the reason the primaries are in-process.

## F. Recommendation

| OS | Primary | Fallback |
|---|---|---|
| Windows | Proxy DLL (for example `dwmapi.dll` or `userenv.dll`) in the install folder. It injects our loader in-process: COM `AddScriptToExecuteOnDocumentCreated`, or CDP over an in-process thread if the COM hook proves too brittle. | Same DLL as a start trigger only, plus our loader prepended to the embedded entry JS. The DLL detects a stock exe, swaps in a patched copy and applies it on the next start (or restarts the app). Use this only if run-time injection fails. Signature lost. |
| macOS | Weak load command plus ad-hoc re-sign. Dylib outside the bundle; in-process re-patch after the update at exit; env inheritance covers the relaunch. | Wrapper `.app` with `DYLD_INSERT_LIBRARIES`, set as default handler for `modrinth://` and `.mrpack`. Real app untouched; starts of the real app itself run stock. |
| Linux | User `.desktop` shadow with `LD_PRELOAD` in `Exec` and user MIME defaults. | The same entry starting a short-lived launcher that keeps a repacked, asset-patched AppImage in sync. Use only if `LD_PRELOAD` interposition fails. |

| Design | Shortcut | `modrinth://` | `.mrpack` | Updater relaunch | Hand-off | Survives update | Resident | Touches app files | Signing impact | AV risk | Effort |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Win DLL | yes | yes | yes | yes | yes | yes | no | adds a file, exe untouched | none on exe; our DLL needs signing | medium (high unsigned) | high |
| Win DLL + exe patch | yes | yes | yes | yes, from the next start | yes | DLL yes, patch re-applied | no | exe edited | EV signature lost | medium-high | high |
| Win launcher + keys | yes | until next update | until next update | no | yes | partly | no | no | none | low | low |
| mac load command | yes | yes | yes | yes (env) | yes | via exit re-patch | no | bundle edited | notarisation lost, TCC re-prompts | low | high |
| mac wrapper | wrapper icon only | if default handler | if default handler | yes (env) | yes | yes | no | no | none | low | medium |
| Linux `.desktop` + `LD_PRELOAD` | yes | yes | yes | yes (env) | yes | yes | no | no | none | low | medium |

### User flow

1. **First install.** The user runs our installer once. It copies our loader files to our own folder and stores the setting auto or ask. It writes one hook per OS: the DLL into the app folder (Windows); the load command plus re-sign, keeping a backup of the untouched bundle (macOS); the `.desktop` file and MIME defaults (Linux). It records the app's version and hashes, then starts the app.
2. **Normal start, any route.** The hook loads our loader inside the app. The loader checks the version against the state file (stat only), runs each module whose anchors match, and reports skipped modules in a small notice.
3. **First start after an update, auto mode.** Windows and Linux: the hook is still there, the loader sees the new version, checks anchors and enables matching modules without asking. macOS: the re-patch already ran at the exit that installed the update, so the same as Windows.
4. **Same, ask mode.** The loader shows one in-page prompt: "Modrinth App updated to X. Re-apply N patches?" Yes enables them and stores the answer for this version. No runs stock for this version and asks again after the next update.
5. **Update that breaks an anchor.** That module stays off, and the notice says "Feature Y skipped: app version X changed it". All other modules run.
6. **Full removal.** Our uninstaller deletes the DLL (Windows), or restores the backed-up original bundle (macOS; deleting the bundle and reinstalling from the dmg works too), or deletes our `.desktop` file and MIME lines (Linux). Then it deletes our own folder. The app's data is never touched.

### What is verified and what still needs one test

Verified in source: everything in A, the import table, hardening flags, the KnownDLLs list on the test machine, the IPC and `fetch` path, the `invoke` freeze, the `open_path` grant, the restart env inheritance, the ads call timing, the reload paths.

Inferred, each settled by one VM test:

1. The DLL survives a real update: install 0.25.0 with a dummy proxy DLL, let the app update, check that the DLL is still there and is loaded (Process Explorer).
2. The proxy DLL loads on all five routes: start through each route with a DLL that writes a line to its own log.
3. Smart App Control: enable it, start with the unsigned dummy DLL, then with a signed one.
4. Windows 10 KnownDLLs: read the registry key on a Windows 10 VM.
5. COM injection: prototype `AddScriptToExecuteOnDocumentCreated` from the DLL and confirm the script runs before the app bundle (a timestamp in the console).
6. `WEBVIEW2_WAIT_FOR_SCRIPT_DEBUGGER` closes the CDP race: start with it set and attach from in-process.
7. macOS App Management: ad-hoc patch the app on macOS 14 or later, then let it self-update; watch for a prompt or failure.
8. macOS TCC: grant microphone to the patched app, re-patch after an update, check whether the grant holds.
9. macOS exit re-patch: dylib `atexit` re-patches after an update with Reload and without; check that the next Dock start loads the dylib.
10. Linux shadowing: install the deb, add the user `.desktop` file with the same ID, start from the menu, a `modrinth://` link and a `.mrpack` double-click; check `/proc/<pid>/maps` for our `.so`.
11. CDP script lifetime: add a document-start script over CDP, disconnect, reload the page, check whether it still runs.

## Open questions

- Is an in-process debug port (Windows design 2a) acceptable if the COM hook (2b) proves too brittle? Owner decision.
- Does `nsis_tauri_utils::RunAsUser` start the relaunched exe with the user's default environment or the installer's? Only matters for env-based ideas; the DLL does not care. Settle by logging the env in the dummy DLL after a `/R` relaunch.
- What is the exact desktop-file ID of the deb, rpm and AppImage entries? Needed for shadowing. Settle by listing the package contents.
- Which DLL to proxy: once the proxy is loaded, every later load of that DLL name in the process (the WebView2 runtime, system components) gets the proxy too (inferred, standard loader behaviour), so it must forward every export of the real DLL, not only the functions the exe imports (for example 3 for `dwmapi.dll`). Prefer one with few exports. Settle in the prototype by checking which modules load it.
- Does arm64 Windows need a separate DLL build? Yes (inferred); the app ships both architectures [H25].

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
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
