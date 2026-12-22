# Design

Two layers. Windows and Linux are built and tested in VMs, signed out; macOS is a design. A native hook per OS gets loaded with the app and adds one document-start script to the main webview. That script is the loader, plus every module, built into one JavaScript file that is identical on all OSes.
The hook knows nothing about features. The loader owns the shared services; modules only declare anchors and use the loader's API.
Points that rest on a run are listed in "Tests" with the test that settles each (T1 to T24) and its result so far. Points waiting on the owner are in the last section.
Source ids like `[H1]` point to rows in [recon/SOURCES.md](recon/SOURCES.md).

## Architecture

```text
 start route (shortcut, modrinth:// link, .mrpack, updater relaunch, hand-off)
        |
        v
 Modrinth App process (stock program, unchanged on Windows and Linux)
   +-- native hook (one per OS)                        [our folder: bundle file, safe-start marker]
   |     - skips helper processes and children
   |     - reads modranth.js from our folder
   |     - adds it as a document-start script, wrapped with the facts object
   |
   +-- webview "main" (origin tauri.localhost / tauri://localhost)
   |     our script and Tauri's init scripts -> app bundle
   |     loader
   |       - origin and frame check, facts, settings (localStorage "modranth:*")
   |       - update check: auto or ask
   |       - shared services: fetch filter, matchMedia shim, Vue capture,
   |         one MutationObserver, one <style>, notice, settings panel
   |       - anchor check, strategy choice, report
   |     modules: five that hide, twelve that add
   |
   +-- webviews "ads-window", "signin": our script fires here too, exits at once
```

What each part owns:

| Part | Owns | Never does |
|---|---|---|
| Hook | Getting loaded on every start route; skipping helper and child processes; reading the bundle file; adding one document-start script; passing hook version, app version and OS; safe start | Feature logic, network calls (until P7), writes to the app's files or data, any window of its own |
| Loader | Settings, update detection, ask prompt, crash-loop counter, anchor checks, strategy choice, shared services, settings panel, notice | Anything in another webview; writes to the app's keys; rejecting an IPC call |
| Module | Its manifest (anchors, strategies, default), its hooks and stylesheet | Calling another module, touching another module's state, network writes |
| CLI | Install, status, uninstall, safe start; finding the install; Smart App Control check | Running while the app runs; touching app data |

Why two layers: the native part differs per OS and is hard to update safely, so it does as little as possible. Everything that changes when Modrinth ships a new UI lives in the JavaScript file, which the user replaces by running our installer again.

## The hook

Common to all OSes:

- It acts only in the main app process. It does nothing when the command line holds `--modrinth-sandbox-helper` (the same program started as a sandbox helper [H5]), in the second instance that only forwards its arguments to the running one, and in child processes (Java and others).
- It adds the script to every webview it can reach and leaves the filtering to the loader, because a native document-start script fires in every webview of the process, including `signin` (external OAuth pages) and `ads-window` (modrinth.com) [A6][A7][K52].
- It reads `modranth.js` from our folder at start. It wraps it as `(<file contents>)(<facts JSON>)`, so the facts reach the loader without a global. Facts: `{ hookVersion, appVersion, os }`; `hookVersion` is the workspace version (`0.1.1`); `appVersion` is `null` when the version resource cannot be read, and the loader then uses `unknown`.
- Fail closed: every native step is guarded. On any error (bundle missing, hook target not found, unexpected interface) it stops and the app starts stock. Steps and errors go to `hook.log` in our folder, kept small (last 64 KB). The start line holds the time, process and parent id, the image path, whether arguments are present (`args=present|none`) and whether it is a helper (`helper=yes|no`), never the command line itself, so no `modrinth://` link or file path is logged [H28].
- Safe start: when the environment variable `MODRANTH_SAFE_START` is `1`, or the file `safe-start` exists in our folder, the hook injects nothing. The CLI command `safe-start` creates or removes that file.
- Our folder: `%LOCALAPPDATA%\modranth\` on Windows, `~/.local/share/modranth/` on Linux, `~/Library/Application Support/modranth/` on macOS. It holds `modranth.js`, `hook.log`, `install.json` (what the CLI did, for `status` and `uninstall`), the optional `safe-start` marker, and on macOS the stock backup and the dylib.

### Windows

- **Form:** a proxy DLL placed in the app's install folder (`%LOCALAPPDATA%\Modrinth App\`). The signed exe is not changed.
- **How it gets loaded:** the exe imports system DLLs statically, sets no DLL directory restrictions, and its `DependentLoadFlags` is 0, so for a statically imported DLL that is not a KnownDLL the application folder is searched first [H12][H22].
- **Name:** the proxy is `pdh.dll`. It is not in the kernel's `\KnownDlls` object directory, no other component in the process loads it, and it is not a cryptography library, so our file never sits in the path of the app's crypto calls [H27]. `powrprof.dll` and `bcrypt.dll` passed the same tests and are the alternatives; `userenv.dll`, `dwmapi.dll` and `iphlpapi.dll` also load from the app folder [H13]. `psapi.dll` and `crypt32.dll` are not usable: both are in `\KnownDlls` (`crypt32.dll` only as a dependency of listed DLLs, not through the registry key), so a copy in the app folder is ignored [H13][H27].
- **Forwarding:** once our proxy is loaded under that name, every later load of that name in the process gets it too, so it forwards **all** exports of the real system DLL, named and ordinal-only, not only those the exe imports. The forwarders are generated at build time from the real DLL's export table as linker forwarders to the real file by its full system path (`\\?\GLOBALROOT\SystemRoot\System32\pdh.<export>`), so the proxy cannot resolve to itself; the real DLL is mapped as a second module.
- **Build:** self-contained, with the C runtime linked statically: the DLL imports only `kernel32.dll`, `ntdll.dll` and one core API set, and needs no VC runtime, which a clean machine may not have. Built for x64 and arm64 [U12].
- **Start routes:** every route starts the same exe, so all five load the DLL: shortcut, `modrinth://` link, `.mrpack` file, the installer's relaunch after an update (`$INSTDIR\Modrinth App.exe` through `RunAsUser`), and the single-instance hand-off [H1][L15].
- **Load-time work:** the DLL has no `DllMain` of its own; a static initializer runs at process attach, under the loader lock, before the exe's entry point. It is limited to reading the command line, the environment and the `safe-start` marker, one log line, and patching one import-table slot. It loads no library, starts no thread, and calls nothing in COM or user32.
- **What it does:** it patches the exe's import-table slot for `kernel32.dll!GetProcAddress`. The WebView2 loader is linked statically into the exe and resolves the runtime's undocumented environment-creation export `CreateWebViewEnvironmentWithOptionsInternal` through that slot [H14][L9]. For that name, from a module whose path ends in `EmbeddedBrowserWebView.dll`, the hook returns its own function, which passes every argument through and wraps the environment completion handler. That handler patches two interface slots of the environment: `CreateCoreWebView2Controller` (slot 3) and `ICoreWebView2Environment10::CreateCoreWebView2ControllerWithOptions` (slot 21, the one wry calls). Both wrap the controller completion handler. In it, before the app's own handler runs, the hook takes the webview and calls `ICoreWebView2::AddScriptToExecuteOnDocumentCreated` with our wrapped script [H27]. The bundle file is read once, at the first environment creation, outside the loader lock; the app version is read from the exe's version resource at the same time [L1]. The script runs before any page script and again after every reload [H18][H27]. It is added before wry adds Tauri's init scripts, so it runs before them (measured) [H27]. No hook pumps messages or blocks, and every wrapped handler always forwards to the app's handler.
- **Fail-closed checks:**
  - `--modrinth-sandbox-helper` on the command line, or safe start set: no slot is patched.
  - The exe's headers (MZ, PE, optional-header magic) do not validate, no by-name `GetProcAddress` import of `kernel32.dll` exists, or `VirtualProtect` fails: no hook.
  - Ordinal lookups pass through; the original `GetProcAddress` is always called first.
  - The export comes from a module not named `EmbeddedBrowserWebView.dll`, or a second, different address shows up: pass through.
  - Bundle file missing or empty, or no completion handler: the call passes through unwrapped.
  - Failed environment or controller creation, a null object, or no `Environment10`: forward without patching.
  - A slot already holding our hook is skipped; a slot holding an original other than the saved one is not overwritten.
  - `get_CoreWebView2` or `AddScriptToExecuteOnDocumentCreated` fails: logged, the app's handler still runs.
  - No panic crosses the boundary: built with `panic = "abort"` and without unchecked indexing.
- **Second instance:** the single-instance hand-off instance loads the DLL and patches the slot, creates no webview, and so injects nothing [H27]. There is no early skip: its only sign at load time is the plugin's mutex already existing, and the app's "Reload" starts the new process before the old one releases that mutex, so an early skip would leave the relaunched main instance stock.
- **No debugging port:** the in-process route passed T4, so the remote-debugging fallback was not needed.
- **Release and test build:** one crate, one switch. The release build uses `%LOCALAPPDATA%\modranth\`, `modranth.js`, `hook.log` and `safe-start`. The cargo feature `proto` builds the test variant with `%LOCALAPPDATA%\modranth-proto\`, `probe.js`, `log.txt`, and the full command line in the log; it is never shipped. `MODRANTH_PROXY=powrprof|bcrypt` builds the alternative names. The release build passed safe start (marker file and environment variable) and the update in the test VM [H28].
- **Version marker:** the DLL holds the text `modranth-hook-version=<version>;` as constant data. It is not an export, so the export table stays equal to the system DLL's, and nothing extra runs at load. The CLI finds it by scanning the file; that is how it recognises our DLL and reads its version [H29].
- **What it does not do:** no network, no registry writes, no file writes outside our folder, no change to the exe or the app's other files.
- **Survives an update:** yes. The updater runs the NSIS installer silently with `/UPDATE`; it overwrites its own files, never runs the uninstaller, and has no `RMDir` or wildcard delete, so foreign files beside the exe stay [H1][H3]. Nothing is re-applied after an update. Shortcuts survive too; the protocol and `.mrpack` keys are rewritten by each update, which does not matter because they point at the same exe [H1][L15].
- **Privileges:** none. The install folder is per-user.
- **Signing and antivirus:** the exe keeps its valid EV signature [L1]. Our DLL is unsigned unless the owner buys a certificate (OW1). Smart App Control refuses an unsigned DLL at process start, which means the app would not start at all [H21]; a test VM could not be brought to enforce it (T6), so the CLI keeps the conservative rule and refuses to place an unsigned DLL while Smart App Control is on or in evaluation mode. Antivirus heuristics know "unsigned DLL beside a signed exe" as side-loading; Defender with current definitions reported nothing on scan or start and showed no prompt (T7) [H27].
- **Limits:** if Modrinth adds `SetDefaultDllDirectories` or changes how the DLL is imported, our DLL is no longer loaded and the app runs stock (fail closed). The full NSIS uninstall leaves our DLL behind, because it removes only its own files and the folder only when empty [H1]; our `uninstall` deletes it as long as `install.json` still names the folder.
- **Removal:** delete one file. The app is stock at the next start.

### Linux

Built for x64, tested with the deb and the AppImage in a test VM [H31].

- **Form:** a shared library, `libmodranth.so`, in our folder beside `modranth.js`, loaded through `LD_PRELOAD`. It needs glibc 2.34 or newer. arm64 is not built.
- **How it gets loaded:** by two user menu entries in `~/.local/share/applications/`, whose `Exec` line is `/usr/bin/env LD_PRELOAD=<library> <app> %u` (or `%f`), so no launcher process is needed:
  - `Modrinth App.desktop`, the visible entry, for menu starts and `modrinth://` links. It has the name of the app's own entry and shadows it [H24].
  - `modranth-mrpack.desktop`, hidden, only for `.mrpack` files, so the app always gets a plain path.
- **When it is active:** only when the running program is `/usr/bin/ModrinthApp`, or `usr/bin/ModrinthApp` inside the mounted AppImage, and it was not started as a sandbox helper. In every other process it does nothing and logs nothing.
- **What it does:** it stands in front of WebKitGTK's `webkit_web_view_load_uri` and `webkit_web_view_load_request`. Before the first load of exactly `tauri://localhost` it adds our script to that view as a user script for the top frame at document start, then calls the original. Other views, such as the sign-in window, are left alone. Here our script runs after Tauri's init scripts and still before the page's first script; the IPC filter works because Tauri looks up `fetch` at call time.
- **App version:** read from the program's memory; when it is not found, the loader gets `unknown`.
- **Preload in child processes:**
  - **deb:** the hook takes itself out of `LD_PRELOAD` at start, so child processes are clean.
  - **AppImage:** it stays, because the app restarts itself after its own update and would come back stock without it. The app's helper that checks a Java install (JavaInfo), WebKit's processes and a browser opened from the app therefore inherit it, inactive. The game does not: the app starts it with a filtered environment (from source, not run).
- **Survives an update:** the AppImage updater replaces the file and keeps its path [H3]; the app's restart after the update is patched [H31]. The deb's own update button fails in the stock app too; package upgrades leave our user-level files alone.
- **Limits:** a start from a terminal or a double-click on the AppImage runs the app stock. When the deb app restarts itself after a change of its data folder, it is stock until the next normal start (from source). The entries replace an `LD_PRELOAD` of the session, for example MangoHud's. The rpm is assumed to use the deb's path; not tested.
- **Removal:** `uninstall` (see "Installer CLI"). The app's own files are never changed.

### macOS

- **Form:** a weak load command (`LC_LOAD_WEAK_DYLIB`) in the bundle's main binary pointing at `libmodranth.dylib` in our folder (an absolute path outside the bundle), then an ad-hoc re-sign with the app's entitlements kept. The app allows foreign libraries (`disable-library-validation`) [M3][A26].
- **How it gets loaded:** LaunchServices starts the bundle binary for every route (Dock, Finder, Spotlight, `modrinth://`, `.mrpack`), so all routes load the dylib.
- **What it does:** adds a document-start `WKUserScript` to the main webview's user content controller (inferred, T24). Reads the app version from `Contents/Info.plist` (`CFBundleShortVersionString`, `CFBundleVersion`).
- **Re-apply after an update:** an update replaces the whole bundle inside the app process at exit, so nothing inside the bundle survives [H3][H5]. Our dylib, already loaded, re-patches the new bundle in-process at exit:
  1. Register an exit handler at load.
  2. At exit, if the bundle on disk has a new `CFBundleVersion`, copy the new stock binary and its `Contents/_CodeSignature/` into our folder as the stock backup (replacing the previous version's backup).
  3. Write a patched copy of the binary to a temp path inside our folder, add the load command, ad-hoc re-sign the bundle with that binary staged.
  4. Replace the binary by an atomic rename. Never edit the binary in place: with "Reload", `restart()` spawns the new binary before exit handlers run, so an in-place edit races the starting app [H7].
  5. If any step fails, leave the new stock bundle as it is and write the failure to `hook.log`.
- **Never** export `DYLD_INSERT_LIBRARIES`: it would reach Java and the sandbox helper for the rest of the session.
- **Stated limits:** the session that "Reload" starts may run stock, because it can start before step 4 (T23); the next start is patched. When the re-patch did not run (crash, force quit, an update that needed the admin prompt, a manual dmg update), the app is stock and the user runs our installer again. These are documented as the macOS limit, not hidden.
- **Signing cost:** notarisation and the Team ID are gone after the ad-hoc re-sign. Gatekeeper only checks quarantined apps and our edit adds no quarantine (inferred). Camera and microphone grants keyed to the old signature may need re-approval after each re-patch (T22). macOS App Management may refuse or prompt when a non-vendor process replaces the bundle (T21). The owner accepts or rejects this trade-off (OW3a).
- **Removal:** restore the stock binary and `_CodeSignature/` from our backup (same version), delete our folder. Reinstalling from the official dmg, or the next official update, also returns to stock.

## The loader

The loader is the first part of `modranth.js`. It has no framework.

### Start sequence

1. **Frame and origin check.** Continue only when `window === window.top` and `location.origin` is the app's own: `http://tauri.localhost` on Windows, `tauri://localhost` on macOS and Linux [K52][K43]. Otherwise return at once: this is `signin`, `ads-window` or an iframe.
2. **Facts.** Take `{ hookVersion, appVersion, os }` from the wrapper argument. A missing or empty value becomes `unknown`.
3. **Settings.** Read every `modranth:` key once. Unknown or malformed values fall back to defaults. The store refuses any key without the `modranth:` prefix. Define the report object `window.__modranth` (see "Diagnostics") and start the one MutationObserver. The next three steps can stop the run: then no filter, shim, style or module is installed, and once the app has mounted the loader adds only the left-nav entry and the notice or prompt.
4. **Run stock once.** If `modranth:runStockOnce` is set, clear it, show the notice "Running without modranth for this start." and stop.
5. **Crash-loop guard.** If `modranth:safeMode` is set or `modranth:pendingStarts` is 2 or more, set `modranth:safeMode`, run no module, show the notice "Modules are off because the app did not finish starting twice." with the button "Turn modules on again", and stop. Otherwise write `pendingStarts + 1`.
6. **Update check** (below). The result is either "run modules" or "ask" (run nothing).
7. **Shared services.** Install, in this order: the `fetch` wrapper with its filter registry; the `console.warn` watch for the IPC fallback; the `matchMedia` wrapper; the Vue capture; the `<style>` service. The capture arms the one-shot `Object.prototype.__VUE_I18N_SYMBOL__` setter, which gets the Vue app object before mount [K1][K2], only when the registration plan of an enabled module (step 8) holds a strategy marked `needsAppBeforeMount`; today that is `ads`/`pin` alone. Otherwise the loader takes the app after mount (step 11). All are installed before the app's first page script runs, because our script runs before any page script: on Windows also before Tauri's init scripts [K62], on Linux after them [H31]. On Windows `__TAURI_INTERNALS__` does not exist yet at the loader's first line; `fetch`, `matchMedia`, `console` and `localStorage` do. Tauri's objects become non-writable only after its init scripts ran.
8. **Anchor cache.** If `modranth:anchors` holds results for this app version and this bundle version, only the first strategy of each module not known to fail registers. Otherwise this start is a "first check": every strategy of every enabled module registers provisionally.
9. **`documentStart`.** For each enabled module, add the stylesheet and call the `documentStart` hook of each strategy in the plan, in strategy order. A strategy whose hook throws is disposed and reported.
10. **App captured** (only when the setter is armed). When vue-i18n assigns `__VUE_I18N_SYMBOL__` on the app object, the setter receives the app, removes itself, writes the value back as an own property, wraps `app.mount`, and turns pending `onProvide` registrations into setters on `app._context.provides` [K1][K2].
11. **Mounted.** After the wrapped `app.mount` returns, the loader has the root instance (`#app._vnode.component`), the router (`$router`), i18n (`$t`, `$i18n`) and the query client (`VUE_QUERY_CLIENT`) [K1][K7][K8]. Pending `onProvide` registrations fire from the root's provides if the setter missed them. If the setter was not armed or never fired, the MutationObserver waits for `#app.__vue_app__` and the loader continues from here with the post-mount paths only. The left-nav entry is added now, before the modules are checked.
12. **IPC health and anchor check.** After one macrotask:
    1. Bundle text needed? Only when a strategy not known to fail has an `ipc`, `component`, `text` or `selector` anchor for this OS that is not in the cache. Then wait for the app's first contentful paint (at most 1 second) and for an idle slot (at most 1 second), so that a first check does not compete with the app's first paint. A cached start skips this wait and reads no bundle text.
    2. IPC health: if the fetch wrapper has seen no IPC request yet, wait up to 2 seconds for the first one. If none came, or the `console.warn` watch fired, every strategy marked `usesIpc` fails this check (see "The IPC filter"). This runs before the choice, because a fallback strategy cannot be switched to once its provisional registrations are disposed.
    3. Fetch the bundle text once, if needed, with the lazy files that the unread anchors name.
    4. For each enabled module, check each strategy's anchors in order (below); a strategy known to fail from the cache is not checked again. The first strategy whose anchors all pass becomes active, if it registered at document start. The other strategies' registrations are disposed (IPC and HTTP answers, media replacements, styles, data marks, provide callbacks). A module with no passing strategy is off and its registrations are all disposed.
    5. Results go to `modranth:anchors`.
    6. If a module registered provisionally and ended with nothing active, or a passing strategy was not registered (a cached start where the first strategy failed live), the loader sets `pendingStarts` to 0 and reloads (see "Rules" in the module contract). Each module can cause one automatic reload per app version and bundle version; a second one for the same module is skipped and reported.
13. **`ready`.** Call `ready` of each active strategy. A throw is caught; that module is turned off for this document and reported.
14. **Ready.** Write `modranth:pendingStarts = 0`, show the notice if there is anything to say, and write the summary line (see "Diagnostics"). A fallback warning that arrives after this point turns every active strategy marked `usesIpc` off for this document and shows the notice again.

**Timing.** With a cached result the loader is ready before the app's first paint. On a first check the ad pin is in place before first paint, the bundle text is read after it, and the loader is ready 0.1 to 0.2 s after it [K64][K69]. A normal start takes as long as in the stock app: median 2.11 s against 2.06 s. The very first start after an install is not settled: 4.0 to 10.9 s against 3.2 to 6.1 s in three runs each, and the hook itself accounts for at most 0.4 s of it [K72]. Switching on all twelve feature modules makes no measurable difference [K75].

### Update detection

The hook passes the app version. The loader compares it with `modranth:approvedAppVersion`.

- **Same version:** run modules (step 7 onward).
- **First start ever** (no approved version): store the version and run modules. The user ran our installer, which is consent for the installed version.
- **Different version, auto mode** (`modranth:mode` is `auto`, the default):
  1. Store the new version in `modranth:approvedAppVersion`.
  2. Run the anchor check for every enabled module as usual (no cache exists for the new version).
  3. Enable modules whose anchors match; a module whose anchors do not match stays off and the notice names it. On 0.24.2, which has no wide-sidebar query, that is `ads` on Windows; the other default modules run there [K64][H30].
- **Different version, ask mode** (`modranth:mode` is `ask`):
  1. Run nothing for this document: no filter, shim, early capture or module; only the observer that waits for the app to mount. The page is stock, so nothing can race the app's first `init_ads_window` call [K1][H9].
  2. After the app has mounted, write `modranth:pendingStarts = 0`, add the left-nav entry, and show the prompt as a card at the notice's place: "Modrinth App updated to X. Re-apply N modules?" with "Re-apply" and "Not now", and the line "You can switch to automatic in modranth settings." N is the number of modules switched on.
  3. "Re-apply" stores X in `modranth:approvedAppVersion`, clears `safeMode`, `pendingStarts` and the dismissed notices, and calls `location.reload()`. The reloaded document runs the normal sequence. The settings panel offers the same as "Re-apply modules". The app has its own reload paths (account switch, error dialog), so a reload is a supported state of the app [H9]; T19 confirms it.
  4. "Not now" or closing the card leaves this document stock. The prompt shows again at the next start until the user re-applies or switches to auto.

### Crash-loop protection

- `modranth:pendingStarts` goes up at step 5 and back to 0 at step 14 (and before the one automatic reload). Every document counts as a start, reloads included.
- At 2, the next start runs no module and shows the notice. The button "Turn modules on again", in the notice and in the panel, clears `modranth:safeMode`, `pendingStarts` and the dismissed notices and reloads.
- This catches a module that breaks the page before `ready`. It does not catch a broken hook: that is what safe start is for.

### The notice

- **When it appears:** only when something needs the user: a module that is switched on is off or reported a problem, requests of the app cannot be filtered, or the run was stopped (steps 4 and 5). A normal start shows nothing. A module that is "not available here" shows nothing. A problem found later on a page opens the card at that moment. An outage (no connection, a server error, a rate limit) is not a problem of the module and opens nothing. An app version newer than every `verifiedOn` never opens the card by itself; when the card is open for another reason it adds the line "The Modrinth App is newer than this modranth version. Look for a newer modranth."
- **What it says:** "<module title> is off for this app version.", "<module title> reported a problem.", "Requests of the app cannot be filtered right now.", or the stop notice. At most three lines, then "And N more.". "Open settings" opens the panel, which has the details.
- **Where:** a small card in a closed Shadow DOM root on `document.body`, on the right, 12 px under the app's title bar (`.app-title-bar`), so it never covers the window buttons. It is 276 px wide and 12 px from the window's edge, inside the app's right sidebar column, and its `z-index` is 100: above the page and our snow, below quick search (129), the dependency graph and the app's own dialogs (from 119). It waits for the title bar for at most 15 seconds; without one it sits 56 px from the top. It uses the app's CSS variables, each with a fallback.
- Closing it is remembered in `modranth:noticeDismissed` for this app version, bundle version and each line it showed; it opens again only for a new line. The run-without-modranth notice always shows.
- It is hidden while the settings panel is open and never shown in other webviews.

### The settings panel

- **Left-nav entry.** One button inserted in the left nav (`.app-grid-navbar`) directly above the app's settings button, with that button's classes and the tooltip "modranth". Inserting is safe because Vue never removes foreign siblings [K1][K20]; the observer puts the button back if it disappears. An orange dot appears on it when a module that is switched on was skipped, stopped after an error or reported a problem, or when the IPC filter is inactive; never for "not available here". The app's settings tabs are a static array in a closure and are not extended [K37].
- **Panel.** A dialog in its own closed Shadow DOM root, below the title bar. Escape, the close button or a click beside it closes it; Tab stays inside. From top to bottom:
  1. Header with the bundle and hook versions, and one status line, for example "Modrinth App X · all modules running", the numbers of modules that were skipped, reported a problem or are not available, or the reason the run stopped. On an app version newer than every `verifiedOn` it adds "Checked up to app version X. This is Y", and "everything that is switched on is working" when that is so.
  2. Two groups: "Hide from the app" (the promotion modules and `news`) and "Add to the app" (the twelve feature modules). Each module has title, description, switch, state and options; the options are hidden while the module is off and keep their stored values. An option is a checkbox, a choice list or a colour; a module can bring its own option view (`themes` does). States: "Active", "Active (fallback)" when it is not the first strategy, "Active, reported a problem", "Not available here: <reason>", "Checking", "Off", "Not running" (run stopped), "Skipped: ...". "Details" lists the raw skip and problem lines and the account requests the module may make.
  3. "After the app updates": "Re-apply automatically" or "Ask first".
  4. Footer: "Run without modranth once" (not while the run is stopped by it or by the crash-loop guard), and one main button when it applies: "Reload to apply" after a change, "Turn modules on again" or "Re-apply modules" when the run was stopped.
- **Switch states.** On and running is green. On but skipped or stopped keeps the "on" position in a neutral colour with an orange outline, and a screen reader also hears why. Off is off. Active, checking and off add no text; the others are:

  | State of a switched-on module | Text |
  |---|---|
  | Skipped, an anchor is missing on this app version | "on, not running on this app version" |
  | Skipped for another reason (stopped after an error, requests cannot be filtered) | "on, not running" |
  | Run without modranth once | "on, paused until the next start" |
  | Crash-loop guard | "on, paused: modules are turned off" |
  | Ask mode, not answered yet | "on, waiting for your answer" |

- Changes are saved at once and take effect after a reload, which the panel offers and never does by itself. Options marked `live` in the manifest (theme, accent colour) apply at once. When `localStorage` cannot be used, the panel says that the defaults are shown.

### Diagnostics

- `window.__modranth` is defined non-enumerable on the app document: `{ version, snapshot }`. `snapshot()` returns the bundle version, facts, `stopped` (null or the reason), `firstCheck`, the times `startedAt`, `mountedAt` (with `mountedVia`), `firstPaintAt` and `readyAt`, `preMountSetterArmed`, the settings as read, the update state, the state of our UI (nav entry, dot, panel, notice, prompt), per module `enabled`, `active`, `off`, `registered` and per strategy `pass` or the failed anchor, IPC counts (`seen`, `answered`, `passedThrough`, `fallbackWarningSeen`, `inactive`), the HTTP answers per URL, the notice lines, reported lines, named steps with time and reason, and errors. Each module may add its own section through the strategy's `snapshot` hook (measured checks and `clean`; `hosting-promo` gives the account state, whether the server list is known, its length and why the button shows, never the list itself).
- One line per document goes to the console: `[modranth]` followed by JSON `{ bundle, app, stopped, modules }`, where each module is its active strategy, `off` or `disabled`; the document that triggers the automatic reload writes one more with `reload: true`. The app forwards the webview console to its own log file, so nothing else is logged. A document that stops early writes its line before the app has connected the console to that file, so it shows only in devtools.

## The IPC filter

The app talks to its Rust side through Tauri's IPC. Each `invoke` sends a `fetch` to the IPC scheme, looking up the global `fetch` at call time [K50]. Tauri's init scripts define `invoke`, `postMessage` and `ipc` on `__TAURI_INTERNALS__` non-writable, so `fetch` is the only place to filter [K50][H8][K62].

**Recognising a request.** On Windows the URL is `http://ipc.localhost/<command>`; on macOS and Linux `ipc://localhost/<command>` [K51][K52]. The command is `decodeURIComponent(new URL(url).pathname.slice(1))`, for example `plugin:ads|init_ads_window`. Object payloads are JSON with `Content-Type: application/json` [K53]. The request carries a per-run secret header `Tauri-Invoke-Key`; the loader never logs request headers.

**The synthetic answer.** `new Response('null', { status: 200, headers: { 'Tauri-Response': 'ok', 'Content-Type': 'application/json' } })`. Tauri treats `Tauri-Response: ok` as success and parses by content type, so `invoke` resolves with `null` (or another JSON value the filter chooses, for example `false`) [K50]. An answer function returns `{ value }` or `undefined` (not claimed); the first registered answer for a command that returns a value wins, and the value is sent as JSON (`undefined` becomes `null`). The URL is read from a string, a `URL` or a `Request`, in both URL forms. All callers of the ads commands in 0.25.0 accept `null` [K1].

**Never reject.** A rejected IPC `fetch` makes Tauri set a flag, replay that call over `window.ipc.postMessage`, and use postMessage for the rest of the document [K50]. A response without `Tauri-Response: ok` rejects the app's `invoke` promise, and the callers of `init_ads_window` have no catch, so that becomes an unhandled rejection [K1][H9]. Therefore:

- The wrapper never rejects and never throws into the page.
- A filter that throws is caught, removed from the registry for this document, reported, and the real `fetch` is called for that request.
- Requests no filter claims go to the real `fetch` untouched, with the original arguments and `this`; the wrapper counts answered and passed-through IPC commands for the report. The critical-announcement request is never in any filter [K1].

**HTTP rewrites.** The same wrapper answers plain page `fetch` calls by exact URL, with `Content-Type: application/json` and no Tauri header: `https://api.modrinth.com/v2/surveys` and `https://modrinth.com/news/feed/articles.json` [K1][K6]. Requests the app makes through the Rust HTTP plugin (`plugin:http|fetch`) are not rewritten by any v1 module [K11].

**The postMessage fallback.** wry defines `window.ipc` frozen and non-configurable; it cannot be replaced from the page [K57]. On Windows WebView2 the underlying `chrome.webview.postMessage` is an own, writable, configurable property of `chrome.webview` (measured, T13) [K62], so it can be shadowed there; v1 does not use that. Whether `webkit.messageHandlers.ipc.postMessage` on macOS and Linux can be shadowed is unknown (T13). Detection: Tauri calls `console.warn('IPC custom protocol failed, Tauri will now use the postMessage interface instead', ...)` before switching [K50]; the loader wraps `console.warn` (passing every call through) and watches for that text. A second check in step 12: the wrapper must have seen at least one IPC request, waiting up to 2 seconds for the first. When either fires before the choice in step 12:

1. Every strategy marked `usesIpc` fails its check for this document.
2. Modules take their next strategy that does not use IPC, if its anchors pass; otherwise they are off for this document.
3. The notice says "Requests of the app cannot be filtered right now."
4. Modules that never needed IPC keep running.

A fallback warning after ready turns every active strategy marked `usesIpc` off for that document, with the same notice; there is no switch to another strategy then, because the others were already disposed.

## The module contract

### Folder layout

```text
web/modules/<id>/
  manifest.json        id, title, description, default, verifiedOn, options, account calls, strategies with anchors
  index.ts             default export: the strategy hooks, keyed by strategy id
  *.css                stylesheets: one per strategy named in the manifest, others added by code for an option or an OS
web/modules/shared/    helper functions used by several modules
```

`web/modules/shared/` holds functions without state of their own: report checks (`checks.ts`) and the bottom-fade calculation (`sidebar-fade.ts`). Each caller registers through its own API object, so modules stay independent.

### Rules

- A module declares one or more strategies, in order of preference. Each strategy has its own anchors and must give the complete result on its own. The loader runs the first strategy whose anchors all match and reports which one is active. The module is off only when no strategy matches. No module is ever half applied.
- "Complete result" includes the layout. Removing an item also removes the space it took: no empty slot, gap, placeholder, leftover padding, divider or fade, and every element that was sized or offset around it (sidebar width, panel heights, floating bars) takes the value it has when the item does not exist. Where the app has its own layout for that state, that layout is the target: for `ads` it is what a Modrinth+ account sees. Nothing may show first and vanish after: an item is suppressed before its first paint, or the strategy is not complete. Each module's check in the VM is a screenshot of every affected page at two window widths (below and above 1136 px), compared with the stock page.
- A strategy built on framework internals (Vue computed fields, the vue-i18n install hook, the `Object.prototype` setter) is allowed only when a strategy built on stable surfaces (IPC filter, `matchMedia`, CSS, DOM found by i18n text) exists behind it. Reading what the app provides changes nothing and needs no second strategy: `hosting-promo` and most feature modules have one strategy, and a missing anchor switches them off. `hosting-promo`, for example, reads only the account state and, for one query, the length of its list and whether it failed.
- A strategy that must act on the Vue app before it mounts sets `needsAppBeforeMount`. The `Object.prototype` setter is armed only then. The flag is narrower than `usesInternals`, which also covers strategies that read app objects after mount.
- Options are declared in the manifest (`id`, `title`, `default`, kind `toggle`, `choice` or `colour`), stored as `modranth:module:<id>:<option>`, shown in the panel, and read with `api.option(id)` or `api.value(id)`.
- Each strategy's `documentStart` registrations must be harmless alone and compatible with the other strategies' registrations, because on a first check they all run provisionally before the anchors can be checked.
- On the first start after an update, an IPC or HTTP answer registered provisionally may already have answered before the anchor check fails, which would leave a half-applied module (for `ads`: no ad, but its slot). The loader does not leave that on screen: it writes the result to the cache, sets `modranth:pendingStarts` to 0 and reloads the document. The reloaded document does not register that module, so it shows the stock layout, and the notice names the skipped module. The cache lists the modules that caused a reload: at most one per module, app version and bundle version, so one module cannot use up the reload of another (measured for `ads`: one reload during the splash screen, about 0.2 s) [K64].
- An anchor is declared for every control point whose absence would leave a partial or wrong result. A pure hide rule whose target is gone has nothing left to hide and needs no anchor; this keeps dormant items (an expired campaign banner) from switching a whole module off.
- A module may not: remove a DOM element Vue owns (Vue later inserts with `insertBefore` on it and throws) [K1]; write any key outside `modranth:`; send an IPC command itself; call another module; touch another webview; fake account state. Everything else goes through the API below.

### What a module may reach

| Reach | Rule |
|---|---|
| The app's session | Never. The API refuses the app's client and auth objects. `user()` gives only id, name and avatar |
| Requests with the user's login | `callClient` runs a named method of the app's own client, `requestClient` one request without a body. Both throw unless the module's manifest lists the exact call (`clientCalls`, `clientRequests`). The app's client adds the login itself. The panel shows the list |
| Public data | `publicApi`, one reader for all modules: `GET` on `https://api.modrinth.com/v2` and `/v3`, without login. Answers are shared for 5 minutes, so two modules asking for the same thing send one request |
| Modrinth asks to wait (429) | One pause for all modules and both ways above: as long as the answer says, else 60 seconds, at most 5 minutes. During it calls fail without being sent |
| Other hosts | No requests. Links open in the system browser through the app, `https` only |
| The user's server list | Never requested: the answer carries the SFTP user name and password of every server [K65]. The app's cached copy holds the same fields, so a module only learns how many entries it has and whether the app's request failed |
| Storage | Own keys below `modranth:module:<id>:` |

Only two modules act on the account. `notifications` reads the inbox and marks entries as read. `quick-actions` reads and edits collections and follows projects. Both write only on a click.

**Clean-up.** Everything a module registers through the API belongs to it and is removed in reverse order when its strategy ends: elements, styles, listeners, shortcuts, timers, answers, attributes. A strategy ends when another one is chosen, when `ready` throws, or when the IPC filter fails. A module the user switches off is not registered at all after the reload, so the page is stock for that feature. Its stored values stay for the next time.

**Elements in the page.** `island` keeps one element of ours at a place the module names, `islands` one at each of many places. They are put back when Vue drops them and removed when the place is gone. A place that stays missing for 10 seconds is reported once. The time starts again after the computer slept, and runs only while the window is visible and the page of the app is settled: not while one of its page data commands (`plugin:cache|get_project` and the like) is running, and not when the last one failed for this page. If the loader cannot see those commands, the time runs always.

**Not available here.** When the machine lacks something a module needs, such as the translator of the web view, the module calls `unavailable(reason)`. The panel shows the reason; there is no notice and no dot, because nothing is broken.

### Reporting a missing anchor

It is reported as `<module>: strategy <id> skipped, anchor <kind> <value> not found`, shown in the report object and in the settings panel under "Details"; the notice only names the module.

### Anchor kinds and how each is checked

Three optional fields: `os` limits an anchor to one OS. `chunk` names a file the app loads later, by its name before the hash (`Index`, `Version`); the anchor is searched only there. `bundleOnly: true` marks a string that only the app's build produces, for example ``to:`/hosting/manage` ``; the loader ignores the mark, and the upstream check looks for it only in an extracted bundle.

| Kind | Checked how | When |
|---|---|---|
| `ipc` | The command string occurs in the bundle text | Step 12, cached |
| `i18n` | The id is an own key of the en-US messages (`$i18n.getLocaleMessage('en-US')`), else the dotted path exists in them, else `$t(id)` returns a non-empty text other than the id. `$te(id, 'en-US')` is not used: it returns false for the app's flat dotted ids although `$t(id)` resolves them (measured on 0.24.2 and 0.25.0), because vue-i18n's `te` only follows the dotted path while `t` falls back to a flat key lookup, and the app stores its messages under flat keys [K62]. | Step 12 |
| `route` | `$router.getRoutes()` has the path or name; paths are compared without a trailing slash, because the router registers some with one (`/hosting/manage/`) [K62] | Step 12 |
| `component` | `__name:` followed by the name in double quotes, single quotes or backticks occurs in the bundle text (0.25.0 writes ``__name:`promotion` ``); the live tree is not used, because a successful module removes the component | Step 12, cached |
| `selector` | `document.querySelector` finds it, or every class of the selector occurs in the bundle's CSS text | Step 12, cached |
| `text` | The literal occurs in the bundle's JavaScript text | Step 12, cached |
| `provide` | The root provides a value under `Symbol.for(key)`, where `key` is the full registered-symbol string (`modrinth:pageContext`), and the value has the listed fields | Step 12, from the value the step 10 setter or the root provides hold |
| `media` | The media query, compared without whitespace and case, was requested through the `matchMedia` wrapper | Step 12 |

"Bundle text" is the entry module named in `index.html` plus every `modulepreload` asset it lists, and for `selector` the linked stylesheets, read same-origin through the real `fetch` [K9][L3]. It is read only on a first check; the results of the cached kinds go into `modranth:anchors` as `{ appVersion, bundleVersion, reloaded, text, modules }`, where `reloaded` lists the modules that already caused their reload, `text` maps each anchor (`<kind> <value>`) to true or false and `modules` holds per module and strategy `{ pass, failed }`. A later start with the same app and bundle version reads no bundle text. Results that depend on the moment (IPC inactive, bundle not readable, a strategy whose `documentStart` threw) are not cached. String anchors survive minification: command names, i18n ids, component names, route paths and readable classes do; hashed file names, `data-v-*` ids and mangled identifiers do not [L5][L6].

### The API

The types are in `web/loader/src/api.ts`; that file is the reference. At `documentStart` a module can register IPC and HTTP answers, replace one media query, pin a provided computed value, wrap a page global and add CSS. At `ready` it also gets the router, the app's texts, `island`, `shortcut`, `tooltip`, attributes and classes, timers, stored values, and the calls in the table above.

How the less obvious parts work:

- `onProvide` puts setters on `app._context.provides`, which App.vue's `provide()` assigns into, so they fire before any child renders [K1][K2].
- `pinComputed` sets the computed's `fn`; when it was already evaluated it also clears flag 128, sets flag 16 and calls `dep.trigger()`. It returns false when those fields are missing (Vue 3.5 internals) [K2].
- One MutationObserver serves every module. One `<style>` element holds the active stylesheets and is put back if removed.
- `shortcut` ignores keys typed into text fields unless asked otherwise. The second module asking for the same keys is refused.
- The app's dialogs hide the native ad window with an app command. Modules may not send commands, so with `ads` off the ad can cover part of the `quick-search` palette and the `dependencies` graph.

### Example: `ads`

Code: `web/modules/ads/`. The module with the most control points, and the only one with two strategies.

What each strategy gives, both complete on their own. The target layout is what a Modrinth+ account sees, with the sidebar at 300 px. Pinning `showAds` alone leaves the sidebar at 336 px on wide windows, because the width follows the Plus check, not `showAds`; so the `matchMedia` shim is part of both strategies [K63].

- `pin`: `showAds` and `adConsentAvailable` are pinned to false before first read, so the app takes its own no-ads path: no ad webview, no `<Promotion>`, no slot, paddings or fade, no consent popup, "manage ad consent" hidden, "copy ad details" disabled, full-height download panel [K1][K20]. The IPC answers stay registered as a backstop; the `matchMedia` shim makes every width consumer, including the floating action bar and the Intercom offset, use 300 px [K1][K23][K45]. The stylesheet hides the slot during the short time before a post-mount pin when the pre-mount capture did not fire.
- `ipc-css`: the app still believes ads are on. Every ads command resolves with `null` (consent check with `false`), so no ad webview and no consent popup exist [K1]. The slot, the house ad and the upgrade link above it are hidden by CSS, the shim keeps the width at 300 px, and the CSS variable rule backs up the width for the grid. Because the app still takes its ads path, these leftovers remain and the stylesheet removes each; selectors are read from the 0.25.0 bundle and confirmed in a live DOM of a test VM [D12][D11][K62]:
  - Bottom padding, an inline style `calc(<link height> + 1rem)` on `#sidebar-teleport-target` (no-ads value 0) and on the News section (no-ads value `.5rem`, its `py-2`). There is no separate spacer.
  - The bottom `.sidebar-scroll-fade`: an inline height `calc(<link height> + 2rem)` (no-ads value `2rem`), and forced visible. CSS cannot know the scroll state, so the strategy repeats the app's own scroll check in script (visible while the sidebar's scroll viewport can scroll further down) and sets a data attribute on the fade; the rule hides the fade unless that attribute says visible.
  - The download panel's scroll box: an inline `max-height` 250 px shorter than without ads, replaced by the app's own expression without that term.
  - The "manage ad consent" block in Privacy, which would be a control that does nothing; found as the block right before the section holding the stable id `enable-telemetry-label`.

  One difference stays, accepted and stated: Troubleshooting's "Copy ad details" button stays enabled, where the app's no-ads state disables it; it is a settings button, not layout. Stylesheet rules with `!important` override the inline styles. The layout anchors of `ipc-css` cannot be `selector` anchors: the slot is in no stylesheet and is gone once a provisional pin ran, and the download panel and the Privacy block exist only when opened. They are `text` anchors on the bundle code that creates each leftover (class names, the element id, the inline-style expressions, the OverlayScrollbars attribute), plus the `i18n` anchor of the consent block's title. Some match the way the app's build writes template strings (``paddingBottom:`calc(1rem + ${``); a different build output makes them miss, and a miss means the strategy is not offered. `ipc-css` is offered only when all its layout anchors pass; whenever one is missing, the module is off and the app shows its stock layout, which is preferred over an ad-free sidebar with a hole in it.

Result: with either strategy no ad webview is created, no slot shows, and the sidebar is 300 px at window widths above and below 1136 px. Inside the app window the two differ in no pixel. Nothing shows first and vanishes, and `pin` is in place before the first read [K63][K64]. With anchors of both strategies broken on purpose the module is off after one reload and the app shows its stock layout [K64]. Not covered: the download panel with a download in progress, and signed-in states.
- On Linux the ad webview is never created [D1], so both strategies only do the layout part there.

The provisional rule is satisfied: `answerAdCommands` is identical in both strategies; the `onProvide` pin of `pin` is harmless when `ipc-css` wins (it only fires when `pageContext` exists with those fields, which is `pin`'s anchor); the fade attribute of `ipc-css` changes nothing without its stylesheet. `pin` reads its provide key from its own manifest, so the key in the anchor and the key it pins are always the same.

### The other v1 modules in short

Each has one strategy. Options are off by default.

| Module | Strategy | Control points | Anchors | Sources |
|---|---|---|---|---|
| `plus-upsell` | `links` | Hide `a[href="https://modrinth.plus?app"]` in the sidebar and the avatar menu; hide a menu divider left doubled or dangling; give the hidden menu link `data-button-menu-submenu-item`, which the menu's own keyboard navigation skips. Option `badgeLink`: the Modrinth+ badge stays but its link is inert, and the link line in its tooltip is hidden | `text https://modrinth.plus?app`, `i18n app.nav.upgrade-to-modrinth-plus`, `text data-button-menu-submenu-item` | [K1][K5][K66] |
| `hosting-promo` | `owned-servers` (`usesInternals`) | Nav button hidden by CSS unless `<html>` has the class `modranth-hosting-button`; router guard and redirect from `/hosting/manage` to `/`; `markHidden` on the empty-state page as backstop; house ad; one remembered value, `hadServers`. Rules below. Options: `newServerButton` hides the button in the list header, found by its i18n text; `medalUpgrade` hides the upgrade button and countdown of Medal trial servers by CSS | ``text to:`/hosting/manage` ``, `text app-grid-navbar`, `route /hosting/manage`, `provide modrinth:auth` (`user`, `isReady`), ``text list:()=>[`servers`]``, `text lucide-log-in`, `text ad-parent`, `i18n servers.list-empty.new-server-button`, `i18n servers.manage.new-server-button`; Linux also `text sidebar-teleport-target`, `text sidebar-default-content`, ``text paddingBottom:`calc(1rem + ${``, ``text height:`calc(2rem + ${``, `text sidebar-scroll-fade`, `text overflow-y-auto overscroll-contain`, `text ?250:0}px` | [K1][K29][K35][K38][K65][K67] |
| `nags` | `quiet` | `answerHttp` `v2/surveys` with `[]`; `wrapGlobal('Tally')` with an object whose `openPopup` does nothing and calls no callback, so no dismissal is sent; CSS for the fundraiser banner and its divider. Option `intercom`: hide the chat launcher by CSS | `text https://api.modrinth.com/v2/surveys`, `text Tally.openPopup` | [K1][K6][K12][K33][K36] |
| `news` (default off) | `empty-feed` | `answerHttp` feed with `{"articles":[]}`; the sidebar renders nothing for an empty list; CSS hides a divider left dangling | `text https://modrinth.com/news/feed/articles.json`, `component news-sidebar`, `text sidebar-default-content`, `text sidebar-divider` | [K1][K32] |

**Hosting button and list page.** The account state comes from the app's provided auth object, the server count from the app's own `['servers']` query:

| Situation in this document | Nav button | `/hosting/manage` |
|---|---|---|
| Account still loading | hidden; visible when `hadServers` is stored and the app shows no sign-in icon | stock |
| Signed out (no user, and the app shows its sign-in icon) | hidden | redirect to `/` |
| Signed in, list not loaded, `hadServers` not stored | hidden | stock |
| Signed in, list not loaded, `hadServers` stored | visible from the first paint | stock |
| The app has loaded the list and it has a server | visible | stock |
| The app has loaded the list and it is empty | hidden | redirect to `/` |
| The app's list request failed | visible for this document | stock |
| No loaded list 10 seconds after the module first sees the signed-in user | visible for this document | stock |
| A server page was opened (link, invite) | visible for this document | stock |
| No user, but no sign-in icon either | visible | stock |

The button is hidden before first paint and revealed later. In the three rows "for this document" a later empty list neither hides the button again nor redirects. On 0.25.0 the app loads the list by itself once a signed-in session is ready, not only on the Hosting pages [K67], so an owner without a stored value sees the button appear when that request ends.

One yes-or-no value is remembered: `modranth:module:hosting-promo:hadServers`, stored when a loaded list holds a server and removed when it is empty. It lets an owner see the button from the first paint on later starts. It is not tied to an account. So one case remains where the button shows first and then vanishes: the stored value is no longer true, because the account lost its last server or the user switched to an account without one. It then shows once, goes when the app has loaded the empty list, and the value is removed. When the button appears on a real account is not measured (T15).

**House ad.** The house ad sits in the ad slot. With `ads` on it is gone with the slot. With `ads` off, `hosting-promo` hides only the picture on Windows and macOS, where the native ad covers the slot. On Linux, where no native ad exists, it collapses the slot and corrects the paddings, the fade and the height of the download panel the way `ads` does. The sidebar keeps its stock width there: 336 px on windows at least 1136 px wide, because only `ads` shims that query.

**Silent if renamed.** These hide rules have no anchor. When upstream renames the target, the item shows again and nothing reports it. The upstream watch list (`tools/upstream_watch.json`) covers all their source files, so the upstream check reports when one changes:

| Rule | Selector | Source file |
|---|---|---|
| Fundraiser banner | `section[aria-label="Open Pride fundraiser"]` | `apps/app-frontend/src/features/campaigns/pride-fundraiser-banner.vue` |
| Option `intercom` | `.intercom-lightweight-app-launcher`, `.intercom-launcher-frame`, `iframe[name='intercom-launcher-frame']` | `packages/ui/src/composables/hosting-intercom.ts` |
| Option `badgeLink` | `a.rounded-2xl[href="https://modrinth.com/plus"]` | `packages/ui/src/components/user/UserBadge.vue` (class), `UserBadges.vue` (address) |
| Option `medalUpgrade` | `.medal-promotion`, `[data-pyro-server-listing]`, `[data-server-listing-button]`, `.text-medal-orange` | `packages/ui/src/components/servers/marketing/MedalServerListing.vue`, `MedalServerCountdown.vue`; `packages/ui/src/layouts/wrapped/hosting/manage/root.vue` |
| Hosting nav button | class `nav-button` in `.app-grid-navbar a.nav-button[href="/hosting/manage"]` | `apps/app-frontend/src/components/ui/NavButton.vue` |
| Avatar-menu divider | `[role="separator"]` beside the hidden link | `packages/ui/src/components/base/buttons/TeleportOverflowMenu.vue` |

Known gaps in the page layer: the Tally script still downloads (it is a parser-inserted tag in `index.html`), only its popup is neutralised [K9]; the ads plugin's Rust timers keep running with nothing to act on [D1].

### The feature modules

Twelve modules, all off by default, ported from `modrinth-extras`: `themes`, `gallery-background`, `dependencies`, `quick-search`, `notifications`, `project-cards`, `activity`, `version-links`, `quick-actions`, `sidebar-layout`, `translation`, `snow`. What each does and where it differs from the extension is in [SCOPE.md](SCOPE.md). Each has one strategy; anchors, options and account calls are in its `manifest.json`. `sidebar-layout` orders and hides the cards of `dependencies` and `project-cards` by CSS alone; it does not call or move them.

Tested in the real app, signed out: on Windows each one alone and all together, on 0.25.0 and 0.25.1 [K73]; on Linux all together, with the deb on 0.25.0 and the AppImage on 0.25.0 and 0.25.1 [K74]. `translation` says "Not available here" on both. Not tested: everything that needs an account, and dragging the window by its title bar while `snow` runs.

## Settings

Storage is the main webview's `localStorage`. On Windows that is under `%LOCALAPPDATA%\ModrinthApp\EBWebView\`, outside the program folder the updater replaces, so it survives updates (T8) [L16][K56]. On Linux it is in the app's own web view data; our keys and their removal are tested with the deb [H31]. The macOS path is inferred (T24).

| Key | Meaning |
|---|---|
| `modranth:mode` | `auto` (default) or `ask` after an app update |
| `modranth:approvedAppVersion` | App version the modules were last allowed to run on |
| `modranth:module:<id>` | `on` or `off`; absent means the manifest default |
| `modranth:module:<id>:<option>` | `on` or `off`, or the chosen value, for a module option; absent means the option default |
| `modranth:module:hosting-promo:hadServers` | `1` when the last server list the app loaded held a server; absent otherwise. Written by the module, not a switch, not tied to an account |
| `modranth:pendingStarts` | Starts that did not reach "ready" in a row |
| `modranth:safeMode` | `1` when set by the crash-loop guard; no module runs while set |
| `modranth:runStockOnce` | `1`: the next document runs no module, then the key is cleared |
| `modranth:anchors` | JSON: app version, bundle version, modules that caused their reload, anchor results, results per module and strategy |
| `modranth:module:<id>:<name>` | Other values a feature module keeps, for example recent searches or the card order |
| `modranth:noticeDismissed` | JSON: app version, bundle version, lines of the notices closed on them |

The app's own keys are listed in report 09; none starts with `modranth:`. The app uses `modrinth:` in `sessionStorage`, one letter away, so reviews read the prefix carefully [K10].

The user changes these in the settings panel (see "The settings panel").

**Never written:** any key without the `modranth:` prefix, `sessionStorage`, cookies, IndexedDB, the app's feature flags, `app.db`, files. The page cannot write files anyway: the app's fs capability is read-only and scoped to `profiles/**` [M9].

## Installer CLI

One short-lived program per OS, `modranth`, built from `crates/cli`. It never runs in the background. Windows: tested with the real app in a test VM, except the refusals for Smart App Control and a wrong architecture [H29][H30]. Linux: tested with the real app, deb and AppImage [H31]. macOS: not built.

**Commands.**

| Command | What it does |
|---|---|
| `install` | Place the hook and the bundle, or update them; write `install.json`; print what was done |
| `status` | Show the app folder and version, whether the app runs, the hook and its version, the bundle version, safe start, our folder, the install time, and one sentence about the last run: when, for which app version, and whether the patches were loaded. It also names the path of `hook.log`. Windows adds Smart App Control, Linux the menu entries and default programs |
| `uninstall` | Delete the hook and our files; delete our folder when nothing else is in it |
| `uninstall --forget-settings` | First step of removing the stored settings too (below) |
| `safe-start on` / `off` | Create or remove the `safe-start` marker; allowed while the app runs, takes effect at the next start |

| Option | Meaning |
|---|---|
| `--app <path>` | The app, no search: its install folder on Windows, the AppImage or program file on Linux |
| `--from <dir>` | Folder with the files to install (default: the folder of the program) |
| `--dry-run` | Print what would be done and change nothing; with `status`, only look up the app |
| `--help`, `--version` | Print and exit |
| `--home <dir>` | Tests only: another folder instead of ours. The hook ignores it |
| `--allow-unknown-app` | Tests only: skip the check that the program's product name is "Modrinth App" |

**Exit codes.**

| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | File or system error |
| 2 | Wrong usage, or run as root (Linux; `status` still works) |
| 3 | App not found, or several found (Linux; they are listed) |
| 4 | Not the Modrinth App |
| 5 | The app is running |
| 6 | Smart App Control would block the hook |
| 7 | A file with the name of our hook (Windows) or of our menu entries (Linux) is not from modranth. On Linux `uninstall` ends with 0 when such an entry is all it finds |
| 8 | Wrong processor architecture |
| 9 | Files to install missing or damaged |
| 10 | modranth is not installed (`uninstall --forget-settings`; a plain `uninstall` with nothing to remove ends with 0) |
| 11 | modranth is installed for another app |
| 12 | A path cannot be used in a menu entry (Linux): a home path with a space, colon, `$` or similar, which `LD_PRELOAD` cannot hold, or an app path with `=` |

**Install discovery.** One install in v1. A path given with `--app` wins.

| OS | Order |
|---|---|
| Windows | `InstallLocation` of `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Modrinth App`, then `%LOCALAPPDATA%\Modrinth App\`; the first that holds `Modrinth App.exe` [L15]. `status` then tries the folder in `install.json`. `uninstall` uses the folder in `install.json` first, so it still finds the hook after the app itself was uninstalled; when that folder is gone, it looks for our DLL in the other two |
| Linux | The file in `install.json` while it exists; else `ModrinthApp` on `PATH` plus AppImages with "modrinth" in the name in `~/Applications`, `~/AppImages`, `~/Downloads`, `~/Desktop`, `~/.local/bin`, `~/bin` and `~`. A `ModrinthApp` outside `/usr/bin` that is not an AppImage is refused (exit 4), because the hook is inactive there |
| macOS (not built) | `/Applications/Modrinth App.app`, then `~/Applications/Modrinth App.app` |

**Which DLL is ours.** `pdh.dll` in the app folder is ours when it holds the version marker, or when its SHA-256 equals the one in `install.json`. Any other `pdh.dll` is foreign and is never overwritten or deleted.

**What `install` refuses**, before it changes anything:

- The app runs (exit 5). A process counts when its program file lies inside the app folder; when that path cannot be read, by the name `Modrinth App.exe`. On Linux every process of the user named `ModrinthApp` counts. The CLI never ends a process. `uninstall` and `--forget-settings` refuse the same way.
- Smart App Control is on, in evaluation mode, or in a state that cannot be read (exit 6), because the app would not start with the unsigned DLL [H21]. Off, or not present on this Windows version, is allowed. The check does not look at whether our DLL is signed, so a signed release (OW1) needs a change here.
- A foreign `pdh.dll` is in the app folder (exit 7). `uninstall` then still removes our other files, keeps that DLL, says so and ends with 7, even when nothing of ours is there, because the app loads that file.
- The files are missing, damaged or lie in the app's own folder (exit 9), are for another architecture than the app (exit 8), or modranth is still installed for another app folder (exit 11).

**Placing files (Windows).** `modranth.js` goes to `%LOCALAPPDATA%\modranth\`, `pdh.dll` into the app folder. Each file is written beside its target as `<name>.modranth-new` and renamed; the DLL is renamed last, after the bundle and `install.json`. Updating is `install` again with the files of a newer release: a file that is already the same is kept; the hook is also kept when the placed one states a higher version. No auto-update in v1.

**`install.json`:** `modranthVersion`, `installedAt` (UTC), `app` (`folder` or, on Linux, `file`; `version`), `hook` and `bundle` (each `path`, `sha256`, `version`), and on Linux `links`, the entries and default lines it added. It stays on the machine and is deleted by `uninstall`.

**Linux: entries and handlers.** Everything is placed for the user only: the library, the bundle and, for an AppImage, a copy of the app's icon in `~/.local/share/modranth/`, and the two menu entries (see "The hook / Linux").

- For `modrinth://` links and `.mrpack` files the installer adds a line to `~/.config/mimeapps.list` only where no other program handles the type. Another program is kept and named, with the command that changes it. When the state cannot be read, or the file cannot be written, it changes nothing there and prints the line to add by hand.
- A menu entry of the same name that is not ours stays untouched (exit 7). When it is the only thing `uninstall` finds, modranth counts as not installed and the exit code is 0. An entry of ours that the user edited is kept while it still starts this app with our library; `uninstall` then leaves a copy of it.
- `install.json` is written before the entries, so it always names at least what is there. `uninstall` removes only lines that are still exactly ours, and files and folders we created.
- After the AppImage was moved or renamed, `status` says so and `install --app <file>` repairs the entries.

**Back to stock (Windows).** The exe and the app's other files are never changed, so deleting `pdh.dll` is enough, by `uninstall` or by hand. When the folder named in `install.json` is gone, `uninstall` looks for our DLL in the folder of the uninstall key and in the default folder, and removes it there. If it finds none, it removes our own folder, ends with 0 and does not call the app stock:

- The uninstall key still names a folder: the app was probably moved or renamed. `uninstall` says that `pdh.dll` may still be in its folder, that it does nothing there (it injects nothing without the bundle), and that `uninstall --app <folder>` removes it.
- The uninstall key is gone: the app was uninstalled. `uninstall` says that there is nothing more to remove.

On Linux nothing of ours is ever in the app's place. When the app file is gone, `uninstall` removes everything as usual and says that nothing is left in the app. On both systems `uninstall --app` accepts another place than the one in `install.json` once that one is gone.

Tested against a fake install, not yet in a VM.

**Our settings on uninstall.** The `modranth:` keys live in the app's webview storage, which the CLI does not touch. They are inert once the hook is gone: the app never reads them. Only a script inside the app can reach them, so removing them takes two commands with one app start between them:

1. `uninstall --forget-settings` replaces `modranth.js` with a one-time script that is embedded in the CLI, and removes the `safe-start` marker. The hook stays. The script runs only in the app's own top document and removes the keys that start with `modranth:`, nothing else.
2. The user starts the app once, waits for the start page and closes it.
3. `uninstall` removes the hook and our folder. When `hook.log` shows no start since step 1, it says that the settings are still there. A start under the variable `MODRANTH_SAFE_START` also writes the log, so that case is not noticed.

`install` instead of step 3 puts the modules back.

**Release folder.** `scripts/package-windows.ps1` and `scripts/package-linux.sh` build the hook, the CLI and the bundle and write `release/modranth-<version>-<os>-x64/`. They stop when a file holds a path of the build machine. They make no archive and sign nothing. On Linux the CLI is linked statically, and the files are named `modranth` and `libmodranth.so`.

```text
modranth.exe                  the CLI
pdh.dll                       the hook
modranth.js                   loader and modules
README.txt                    from crates/cli/release-readme-<os>.txt
LICENSE.txt
NOTICE.txt                    files derived from modrinth-extras
THIRD-PARTY-NOTICES.txt       licences of the Rust crates in the two programs
RUST-LIBRARY-NOTICES.html     licences of the Rust standard library
```

**macOS (design, not built).**

- macOS `install`: copy the dylib and bundle to our folder, back up the stock binary and `_CodeSignature/`, write the patched binary by temp file and atomic rename, ad-hoc re-sign with the entitlements kept. `uninstall`: restore the backup, verify the restored signature with `codesign --verify`, delete our folder.

## Repository layout

```text
Cargo.toml, Cargo.lock        Rust workspace
.cargo/config.toml            build settings
crates/
  hook-core/                  shared hook logic: our folder, facts, safe start, bundle read, log
  hook-windows/               cdylib: proxy DLL, export forwarding, WebView2 hook
  cli/                        bin: modranth install, status, uninstall, safe-start; release README
  hook-linux/                 cdylib: LD_PRELOAD library, WebKitGTK user script; its test harness
  proto-host/, proto-webview/ test harnesses for the Windows hook, never shipped
  hook-macos/                 planned (P6): dylib, WKUserScript, exit re-patch
web/
  package.json, tsconfig.json
  build.ts                    bundles loader and modules into one file
  loader/src/                 loader and its API types; ui/ holds the nav entry, panel and cards
  loader/test/                anchor matching test
  modules/<id>/               one folder per module
  modules/shared/             stateless helper functions for modules
  proto/                      probe scripts of the prototype runs, never shipped
scripts/                      package-windows.ps1, package-linux.sh: build the release folder
tools/                        upstream check with its watch list and test, asset extraction
docs/                         scope, design, plan, upstream check, recon
NOTICE                        files derived from modrinth-extras
release/                      untracked: modranth-<version>-<os>-x64/
```

Build outputs: `target/` (Rust), `web/dist/modranth.js` (the bundle), and one release folder per version, OS and architecture under `release/`. None of these is tracked. Tracked: our source, docs, manifests, build scripts, lockfiles. Never tracked: upstream source, app binaries, extracted app assets, `vendor/`, machine-specific notes and measurements. The TypeScript build uses a single bundler step with no framework in the loader. Rust is chosen for hook and CLI; T4 showed it is practical for the COM hook.

## Licence and reuse

- The whole repository is AGPL-3.0-or-later, because the feature modules reuse `modrinth-extras` code, which is AGPL-3.0 [E1]. The app UI we patch is GPL-3.0, and GPL-3.0 and AGPL-3.0 section 13 allow combining them [E59]. Owner can object (OW3b).
- Reused extension code: the upstream files carry no per-file notices. A `NOTICE` file lists each of our files derived from it, with the upstream path, the upstream commit, and the date of our change. No attribution goes into code comments.
- No Modrinth logos, icons or wordmark in our UI, docs or releases [E60]. Our UI names the app in plain text only.

## Tests

Each item: setup, action, expected result, what changes if it fails, and the result so far. All runs were in Windows 11 25H2 and Linux test VMs, signed out, never on a real install [H27][H28][H30][H31][K62][K64][K69].

| T | Point | Setup | Action | Expected | If it fails | Result |
|---|---|---|---|---|---|---|
| T1 | Which DLL to proxy, and KnownDLLs on Windows 10 | Windows 11 and Windows 10 VMs, app installed; dummy proxy builds for each candidate, forwarding all exports and logging which module loaded it | Read the `\KnownDlls` object directory on both; start the app with each candidate | At least one candidate loads from the install folder on both versions; the log lists every module that loads it; no crash | Try the next candidate; if none works, fall back to the exe-asset patch of report 08 (signature lost), which needs a new design round | PARTIAL. Windows 11: `pdh`, `powrprof`, `bcrypt` (and three more) absent from `\KnownDlls`, `psapi` and `crypt32` present; `pdh.dll`, `powrprof.dll`, `bcrypt.dll` each loaded from the install folder with all exports forwarded, no crash, on 0.24.2; `pdh.dll` chosen. Windows 10: NOT RUN (no test image) |
| T2 | All start routes load the DLL; helper and hand-off do nothing | T1's chosen dummy DLL logging pid, parent and command line | Start by Start menu, desktop shortcut, `modrinth://` link, `.mrpack` double-click, second start while running, and launch a game instance (sandbox helper) | One log line per route with the main exe; the helper and the second instance log "skipped" | A missed route means another hook point for it; the helper doing work is a hook bug | PARTIAL. Start menu, desktop shortcut, `modrinth://` link and `.mrpack` each loaded the DLL and added the script to both webviews (0.24.2, 0.25.0); the second start loaded it, created no webview and injected nothing. Game launch NOT RUN (needs an account) |
| T3 | DLL survives a real update; relaunch environment | Older official version installed with the dummy DLL | Let the app update with "Reload", then once without | DLL still in the folder and loaded after both; log the relaunched process's environment | If deleted: the Windows design fails and moves to a start-time re-apply; environment result only matters for env-based ideas | PARTIAL. Self-updates 0.24.2 to 0.25.0, 0.24.2 to 0.25.1 and 0.25.0 to 0.25.1, each on a normal close: the DLL stays in place unchanged, is loaded at the next start, and the modules run without a new `install` [H27][H28][H30][K64]. The "Reload" restart path on Windows NOT RUN |
| T4 | COM `AddScriptToExecuteOnDocumentCreated` from a Rust DLL | Dummy DLL with the WebView2 hook; probe script logging `performance.now()`, origin, `window === top` | Start the app, open devtools (F12) | Probe runs before the app's entry module, in `main`; also fires in `ads-window`/`signin` and exits there; runs again after `location.reload()`; no ad-related errors in the app log | - | PASS (0.24.2, 0.25.0). Script added to both webviews with no debugging port; ran in `main` before the entry module finished loading and before Tauri's init scripts; fired in `ads-window` and did nothing; ran again after reload; no errors. `signin` not opened |
| T5 | In-process CDP fallback | Only if T4 fails. Dummy DLL setting the debug-port variable and `WEBVIEW2_WAIT_FOR_SCRIPT_DEBUGGER`, attaching from its own thread | Start, add a document-start script, reload the page, then disconnect and reload again | Script runs before the entry module on every load while connected | If the race cannot be closed or the script dies on disconnect: Windows needs the exe-asset patch; owner decision on the open port either way | NOT RUN: not needed, T4 passed |
| T6 | Smart App Control | Fresh Windows 11 VM installed with Smart App Control on (it cannot be turned on later) | Start with the unsigned dummy DLL; then with a signed one if OW1 gives a certificate; run `modranth status` | Unsigned: app refused at start, as expected, and the CLI reports Smart App Control on; signed: app starts | If a signed DLL is also refused: Windows support excludes Smart App Control machines, stated in SCOPE | DEFERRED. The test VM reported Smart App Control On but did not enforce it (an unsigned test program ran) after two attempts. The design keeps the conservative rule: the CLI refuses to place an unsigned DLL while Smart App Control is on |
| T7 | Antivirus and SmartScreen | Default Defender, cloud protection on | Copy the unsigned dummy DLL into the install folder, start the app, run a full scan | No detection, no prompt | - | PASS (0.25.0). Defender with current definitions, real-time, behaviour and cloud protection on: no detection on scans of the install folder and our folder, a quick scan, or app start; no SmartScreen or Defender prompt |
| T8 | Origin and storage survive an update | T4 setup | Check `location.origin`; set `modranth:probe`; update the app; start again | `http://tauri.localhost`; the key is still there | - | PASS. Origin `http://tauri.localhost`; the `modranth:` keys stay over real updates, and the app's own keys are the same as in the stock app after every setting of ours was changed [H27][K64][K69] |
| T9 | Vue app capture before mount | T4 probe extended with the `__VUE_I18N_SYMBOL__` setter and an `app.mount` wrap | Start the app | Setter fires once with an object that has `_context` and `mount`; `app.mount` wrap runs; `#app._vnode.component.type.__name` is `App` | - | PASS (0.24.2, 0.25.0). Setter fired once, long before the first `init_ads_window`, and wrote back an own property; root component `App`; the `app.mount` wrap ran in the ads prototype on 0.25.0 [K63] |
| T10 | Pin before first read | T9 plus the `pageContext` setter and the IPC log | Start with a free account and with no account | `pageContext` setter fires before the first `init_ads_window` request; after the pin no `init_ads_window` request at all; no ad, slot or consent UI | - | PASS (0.25.0 and 0.25.1, signed out): `pin` is in place before the first read on starts, reloads and first checks; no `init_ads_window` reaches the app, no ad webview, no slot or consent UI [K63][K64][K69]. Free account NOT RUN |
| T11 | Pin after mount | Running app, devtools | Run the pin with re-trigger from report 09 check 5 | Ad, slot, upgrade link and house ad vanish; ad webview hides; no double render or console error | - | PASS (0.24.2 and 0.25.0, signed out). Ad slot, upgrade link, house ad, bottom padding and fade vanished; no console error. The width stays 336 px on wide windows without the shim [K63]. The release loader's post-mount path re-pins from the root provides; it was not needed in the P1 run, where every pin came before the first read [K64] |
| T12 | IPC filter and fallback detection | Devtools; fetch logger | Log IPC URLs; answer `plugin:app|version` with `"9.9.9"`; then force one rejection on purpose | URLs `http://ipc.localhost/plugin%3A...`; `invoke` returns `9.9.9` with no warning; the forced rejection produces the Tauri warning and the loader shows "Requests of the app cannot be filtered right now." | - | PASS (0.24.2, 0.25.0). URLs as expected; `9.9.9` returned with no warning; the forced rejection produces Tauri's warning and the switch to postMessage. No fallback warning in any run with modules. The loader's own handling of that switch ran in a simulated page only [K63][K64] |
| T13 | Can the postMessage host object be shadowed | Devtools on each OS | Inspect the descriptors of `window.ipc` and `chrome.webview.postMessage` (Windows) or `webkit.messageHandlers.ipc.postMessage` | `window.ipc` non-writable; host object result recorded | If shadowable: the filter can also cover the fallback, and D20's "inactive" path becomes rarer; no change otherwise | PASS on Windows. `window.ipc` non-writable, non-configurable, frozen; `chrome.webview.postMessage` an own, writable, configurable property, so it can be shadowed. macOS and Linux NOT RUN |
| T14 | Injected style applies under the CSP | Devtools | Append a `<style>` with a visible outline | Outline shows | - | PASS (0.24.2, 0.25.0). Outline applied; the `ipc-css` stylesheet, `:has()` rules included, applied under the shipped CSP [K63] |
| T15 | Query cache, i18n, nav button timing | Signed in, with and without a server | Read `getQueryData(['servers'])`, `$t('app.nav.modrinth-hosting')`, `$te('servers.manage.new-server-button','en-US')`; cold start and watch the nav button | Data `{ servers: [...] }`; label in the current language; `true`; button hidden signed out from the first frame; signed in without a server it never shows; with a server it appears when the app has loaded the list, time recorded, and from the first paint on the next start | Owner sees it late or not at all: check the list request, the 10-second limit and the remembered value | PARTIAL (signed out, 0.24.2 and 0.25.0). Query client reachable, no server data signed out; `$t` resolves the ids; `$te` returns false for them, so the `i18n` anchor check uses the message object. Signed out the Hosting button is never seen, and the list page goes to `/` [K69]. Signed-in part NOT RUN |
| T16 | Upsell links in the live DOM | Free account | Open the avatar menu; count `a[href="https://modrinth.plus?app"]` | 2 | Find the menu's real element and adjust the rule | PARTIAL (signed out, 0.24.2 and 0.25.0). 1, the sidebar link. Avatar menu NOT RUN (needs an account) |
| T17 | `matchMedia` shim | Window wider than 1136 px | Read `--right-bar-width` without and with the shim | `336px`, then `300px`; floating action bar offset follows | - | PASS (0.25.0). Without the shim `336px` at a 1280 px window; with the shim `300px` on the CSS variable and on the floating action bar offset, above and below 1136 px, in the prototype and with the release loader [K63][K64] |
| T18 | `window.Tally` accessor | Windows, after Tally loads | Check `typeof window.Tally.openPopup` and the descriptor of `window.Tally` | Assignment caught by the accessor | - | PASS (0.24.2). `window.Tally` is a plain writable, configurable data property and `openPopup` a function, so an accessor defined earlier catches the assignment |
| T19 | Ask-mode reload | Ask mode set, approved version changed by hand | Start, answer "Re-apply" | Page reloads, modules run, no app error; "Not now" leaves the page stock | Ask mode applies from the next start instead of reloading | PASS (0.25.1). Before the answer the page is fully stock; "Not now" keeps it so and the prompt returns at the next start; "Re-apply" reloads once, all default modules run, and later starts do not ask [K69] |
| T20 | Linux hook | VMs with the AppImage and the deb, a common desktop | Install; start from the menu, a `modrinth://` link, a `.mrpack` double-click, the updater relaunch (AppImage); check `/proc/<pid>/maps`; launch a game | The script runs in the main view only. deb: our library in the app only. AppImage: inactive in helpers and WebKit's processes, patched after the app's own restart. Never in the game | A route missed: document it as a limit | PASS, signed out (0.24.2, 0.25.0 and 0.25.1). Both packages: menu start, links and `.mrpack` files through the installed entries with the app closed and open, `uninstall`. deb: safe start, a missing bundle, foreign entries kept, stock after `uninstall`. AppImage: its self-update with the restart, a Java install check with the preload set [H31]. NOT RUN: a running game (needs an account), rpm |
| T21 | macOS App Management | macOS 14 or later, patched app | Let the app self-update | Update completes without refusal or prompt | Re-patch at exit is not possible; macOS falls back to the wrapper app of report 08 | not started |
| T22 | macOS TCC grants | Patched app with microphone granted | Re-patch after an update | Grant holds, or the prompt is recorded | Document the re-prompt as a known cost | not started |
| T23 | macOS exit re-patch | Patched app, older version | Update with "Reload" and without; start from the Dock afterwards; run `uninstall` and `codesign --verify` | Next Dock start loads the dylib; the Reload session's state recorded; restored app verifies with Modrinth's signature | If the rename races or the restore fails verification: back up the whole bundle instead of binary plus `_CodeSignature/` | not started |
| T24 | macOS user script and origin | Patched app | Check that the `WKUserScript` runs in `main`, `location.origin`, the storage location | `tauri://localhost`; script before the entry module | Adjust the origin check or the hook point | not started |

## Decisions waiting on the owner

| Id | Issue | Answer yes | Answer no | Recommendation |
|---|---|---|---|---|
| OW1 | A code-signing certificate for the Windows DLL costs money every year | Signed DLL: works under Smart App Control, lower antivirus risk | Unsigned DLL: the CLI refuses on Smart App Control machines; antivirus flags possible | T7 measured Defender with current definitions: no detection on scan or start with the unsigned DLL in place, no SmartScreen prompt. Ship unsigned first and state the Smart App Control limit |
| OW2 | The go for the first run on a real install | The real-install run of P3 can happen | Every run stays in VMs | The installer and the default modules pass in the VM. Give the go; a normal start is not slower [K72] |
| OW3a | macOS: accept loss of notarisation and possible camera/microphone re-prompts after each update | P6 builds the load-command design | P6 builds the wrapper app instead: real app untouched, but Dock, Finder and Spotlight starts of the real app run stock | Accept, but decide after T21 and T22 on a test Mac |
| OW4 | "Instance from a collection" needs an app command, which no module may send | The loader gets one function that sends that command after a click, and the rules change | `collection-download` is not ported | Decide after the feature modules are released |
| OW3b | Licence AGPL-3.0-or-later for the whole repository | Extras code can be reused as planned | P5 features are rewritten without extension code, at higher cost | AGPL-3.0-or-later |
