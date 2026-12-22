# Design

modranth changes the installed Modrinth App while it runs, without changing its files. The app is a Tauri program: a Rust process that shows a Vue page in the system's web view. A small native **hook** adds one script to that page before the page's own code runs. The script holds the **loader** and all **modules**, and is the same on every system.

```text
installer ──places──> hook + modranth.js
                        │
Modrinth App starts ──> hook ──adds modranth.js──> page
                                                    └─ loader ──runs──> modules
```

| Part | Where | Job |
|---|---|---|
| Hook | `crates/hook-windows`, `crates/hook-linux`, shared code in `crates/hook-core` | Gets the script into the page. Knows no features |
| Loader | `web/loader` | Settings, checks after an app update, notice, settings panel, the API for modules |
| Modules | `web/modules` | One feature each, with its own switch |
| Installer | `crates/cli` | Places the files and removes them again |

Three rules hold everywhere:

- **Fail closed.** When something in the app is not as expected, that part switches itself off and the app runs as shipped.
- **Nothing in the background.** Our code runs only in the app or in the installer.
- **The app's data stays untouched.** Own settings are in the page's `localStorage`, under keys that start with `modranth:`.

## The hook

The hook reads `modranth.js` from our folder (`%LOCALAPPDATA%\modranth` or `~/.local/share/modranth`) and passes it the hook version, the app version and the system. It logs to `hook.log` there. It adds nothing when a file named `safe-start` is in that folder (`modranth safe-start on`), when `MODRANTH_SAFE_START=1` is set, or when the process is only a helper of the app.

**Windows.** The hook is a DLL named `pdh.dll` in the app's folder. The app uses the system DLL of that name, and Windows looks in the program's own folder first. Ours forwards every function to the real one (`build.rs` generates the list). At load it redirects one entry in the import table of the running program, in memory, to notice when the app creates its web view, and then calls WebView2's `AddScriptToExecuteOnDocumentCreated`. The app's updater replaces only the app's own files, so the DLL stays.

**Linux.** The hook is `libmodranth.so`, loaded through `LD_PRELOAD` by a menu entry of the user. It stands in front of WebKitGTK's `webkit_web_view_load_uri` and `webkit_web_view_load_request`, and adds a user script just before the app's page loads. It is active only in the app itself (`/usr/bin/ModrinthApp`, or the program inside the AppImage). With the deb it removes itself from `LD_PRELOAD` at start, so other programs do not inherit it. With the AppImage it stays, because the app restarts itself after an update and would come back without the hook; in other processes the library does nothing.

On Windows the script lands in every web view of the app, also in those for ads and sign-in. The loader therefore stops at once unless it is in the top frame of the app's own page (`facts.ts`).

## What the loader does at start

`web/loader/src/main.ts`, in this order:

1. **Settings.** Read all `modranth:` keys (`settings.ts`).
2. **Reasons to stop.** Three cases run no module and show why:
   - The user chose "Run without modranth once".
   - The last two starts did not finish. A counter goes up at each start and back to 0 when the loader is ready; at 2 the modules stay off until the user turns them on again.
   - The app version changed and the user chose "Ask first". The page stays as shipped until "Re-apply". By default modules carry on by themselves.
3. **Shared services.** Wrap `fetch` and `matchMedia`, watch the page for changes, get hold of the Vue app.
4. **`documentStart`** of the strategies, before the page draws anything.
5. **Anchor check**, after the page is mounted. An anchor is something in the app a module relies on. The first strategy of a module whose anchors are all found becomes active, the others are cleaned up. If none passes, the module is off, and the page reloads once without it, so that nothing half-applied stays visible.
6. **`ready`** of the active strategies.

**Cache.** The check reads the app's script files, so its result is stored in `modranth:anchors` for this app version and this version of `modranth.js`. Later starts register only the first strategy not known to fail, and read no files.

**Requests to the app's Rust side.** Tauri sends commands with `fetch`. A module can answer a command itself, so it never reaches the app (`fetch-filter.ts`). If Tauri falls back to another channel, the filter no longer sees the commands; strategies marked `usesIpc` are then switched off.

**Notice and panel.** A card appears only when something needs the user, for example "Remove ads is off for this app version." The panel opens from the button above the settings gear. It shows every module with its switch, options and state; Switches take effect after a reload, options marked `live` at once.

## Modules

```text
web/modules/<id>/
  manifest.json   what the module is and what it relies on
  index.ts        the code, one entry per strategy
  *.css           styles
```

A new module also needs a line in `web/loader/src/modules.ts`; `extra: true` puts it in the group "Add to the app". Shared helpers without state are in `web/modules/shared`.

### Manifest

| Field | Meaning |
|---|---|
| `id`, `title`, `description` | `id` is the folder name; the texts appear in the panel |
| `default` | `on` or `off` |
| `verifiedOn` | App versions the module was seen working on |
| `options` | Settings of kind `toggle` (the default), `choice` or `colour` |
| `clientCalls`, `clientRequests` | Every request the module may make with the user's login |
| `strategies` | One or more ways to do the job, best first |

A strategy has an `id`, its `anchors`, an optional `stylesheet`, and flags: `usesIpc` (it answers commands), `usesInternals` (it touches Vue objects; for the reader only) and `needsAppBeforeMount` (it must reach the Vue app before the first drawing). With `when` a strategy counts only while a toggle option has the given value; `hosting-promo` uses it. Each strategy must give the complete result alone. `ads` is the example with two.

### Anchors

| Kind | Passes when |
|---|---|
| `text` | the string is in the app's script files |
| `ipc` | the command name is in the script files |
| `component` | a Vue component of that name is in the script files |
| `i18n` | the app has a text with that id |
| `route` | the router knows the path |
| `selector` | an element matches, or all its classes are in the app's stylesheets |
| `provide` | the app provides an object under that key with the listed `fields` |
| `media` | the app asked for that media query |

By default only the files named in the app's `index.html` are searched. `chunk` names a file the app loads later, without its hash, for example `BrowsePage`. `os` limits an anchor to one system. `bundleOnly` marks a string that exists only in the built app, not in its source.

Command names, text ids, component names, paths and readable class names survive a new build; hashes and shortened variable names do not. Give an anchor to everything whose absence would leave a wrong or partial result.

### Example

`web/modules/news` hides the news cards by answering the request for the feed with an empty list. Shortened:

```json
"strategies": [{
  "id": "empty-feed",
  "usesIpc": false,
  "usesInternals": false,
  "anchors": [
    { "kind": "text", "value": "https://modrinth.com/news/feed/articles.json" },
    { "kind": "component", "name": "news-sidebar" }
  ],
  "stylesheet": "news.css"
}]
```

```ts
const emptyFeed: StrategyHooks = {
  documentStart(api) {
    api.answerHttp('https://modrinth.com/news/feed/articles.json', { articles: [] })
  },
}

export default { 'empty-feed': emptyFeed } satisfies ModuleCode
```

### The two hooks

- **`documentStart(api)`** runs before the page's code and before the anchors are checked, so it may only do what is harmless if the module ends up off: answer requests, replace a media query, add styles.
- **`ready(api)`** runs once the anchors have passed. It also has the router, the app's texts, places for own elements, shortcuts, tooltips, timers, stored values and requests.

All functions are in `web/loader/src/api.ts`. For own elements use `island` (one place) or `islands` (many): the loader puts the element back when Vue drops it, removes it when its place is gone, and reports a place that stays missing on a loaded page.

**Clean-up.** Everything registered through the API is undone when the strategy ends. Whatever a module sets up without it, such as an event listener, it must remove in `onDispose`.

When the machine lacks something, call `unavailable(reason)`: the panel shows it, without a warning. Use `report` for a fault, and `loadFailed` for a failed request; it stays silent when only the network or the server is down.

### What a module may reach

Modules share the page with the app, so this is a contract, not a sandbox.

| What | Rule |
|---|---|
| Public data | `publicApi`: reads from `api.modrinth.com` without login, shared by all modules |
| Requests with the user's login | `callClient`, `requestClient`: only calls listed in the manifest, sent by the app's own client. Changes only after a click |
| The session | Never. `user()` gives id, name and picture |
| Hosting servers | Only how many there are: the app's list holds passwords |
| Links | `openExternal`, `https` only, in the system browser |
| Storage | Own keys, through the API |

When Modrinth answers "too many requests", all modules pause together.

A module must not remove elements that Vue created (hide them instead, or Vue fails later), send commands to the Rust side, call another module, or pretend the user has another account state. Hiding something includes the space it took, and it must never show first and vanish after.

### The Hosting module

`hosting-promo` removes Modrinth Hosting, Modrinth's paid servers. Its option `keepOwnServers` (off by default) picks one of two strategies; neither is a fallback for the other.

- **`removed`**: the button in the left bar is hidden from the first frame, and the server list `/hosting/manage` leads to the start page. A single server's page stays open, because invites and "Play" lead there. It reads no account data.
- **`owned-servers`**: the button and the list stay for people who have a server. The button appears once the app's own server list holds one, or in doubt: the request failed or takes over 10 seconds, or a server page was opened. A stored yes or no (`hadServers`) shows it at once on later starts.

Both also hide the Hosting picture in the ad slot, upgrade offers for trial servers, and offers in the "Share servers" popup.

### Resetting the settings

"Reset all settings" in the panel asks once, removes every `modranth:` key, refuses writes until the page is gone, and reloads. The next start is like the first one.

## Fixing a module after an app update

1. Open the panel, then "Details" of the module: it names the anchor that was not found. `window.__modranth.snapshot()` in the page's developer tools gives the full state.
2. Find what the app uses now, and change the anchor and the code that relies on it.
3. In `web/`, run `npm ci` once, then `npm run check`, `npm test` and `npm run build`.
4. Copy `web/dist/modranth.js` into our folder and restart the app; the hook reads the file once per start. `modranth repair` puts the released file back.
5. Remove the key `modranth:anchors` from `localStorage` and reload. Otherwise the stored result of the old check still counts, because the version of `modranth.js` is the same.
6. When it works, add the app version to `verifiedOn`.

`npm run build:test` also builds variants with broken anchors, to see that modules switch off cleanly.

## The installer

`crates/cli` builds one program per system that holds everything it places: the hook, `modranth.js` and the licence texts. `modranth --help` lists commands and exit codes.

| Windows | Linux |
|---|---|
| `pdh.dll` in the app's folder | nothing in the app |
| `%LOCALAPPDATA%\modranth`: `modranth.js`, `modranth.exe`, `install.json` | `~/.local/share/modranth`: `libmodranth.so`, `modranth.js`, `modranth`, `install.json`, for an AppImage its icon |
| this folder on the user's `PATH` | the link `~/.local/bin/modranth` |
| an entry in Settings, Installed apps | two menu entries, and lines in `mimeapps.list` where no other program opens links or `.mrpack` files |

- **One plan.** `install`, `repair` and the state in the menu use the same list of parts, each to keep, place or replace (`commands.rs`). What it would change is what is broken.
- **Refusals.** It changes nothing while the app runs (in a terminal it waits), when a file with the name of our hook is not ours, or when Smart App Control is on. Ours is a hook with our version text inside, or with the checksum from `install.json`.
- **`update`** runs only when the user asks. It downloads the newest release from GitHub, compares it with `SHA256SUMS` and lets the new program install itself. The checksum finds a damaged download, not a taken-over GitHub account.
- **`uninstall`** removes all of it, itself included, but not the settings.

`scripts/package-windows.ps1` and `scripts/package-linux.sh` build the release files. A plain `cargo build` gives a program with nothing in it to install.

## Known limits

- x64 only, and no macOS hook yet. On Linux glibc 2.34 or newer is needed.
- The Windows files are not signed, so Smart App Control would stop the app from starting with the DLL.
- On Linux a start from a terminal, or a double-click on the AppImage, bypasses the hook. Our menu entry replaces an `LD_PRELOAD` set for the session, for example by MangoHud.
- With "Remove ads" off, the ad can cover part of the quick search and of the dependency graph: it is a separate window above the page.
- A hide rule without an anchor fails silently: when the app renames its target, the item shows again.
