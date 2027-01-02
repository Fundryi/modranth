# Design

Modranth changes the installed Modrinth App while it runs. The app is a Tauri program: a Rust process that shows a Vue page in the system's web view. A small native **hook** adds one script to that page before the page's own code runs. The script holds the **loader** and all **modules**, and is the same on every system.

```text
installer ──places──> hook + modranth.js
                        │
Modrinth App starts ──> hook ──adds modranth.js──> page
                                                    └─ loader ──runs──> modules
```

| Part | Where | Job |
|---|---|---|
| Hook | `crates/hook-windows`, `crates/hook-linux`, `crates/hook-macos`, shared code in `crates/hook-core` | Gets the script into the page. Knows no features, except the one below for the history of commands on Windows |
| Loader | `web/loader` | Settings, checks after an app update, notice, the Modranth page, the API for modules |
| Modules | `web/modules` | One feature each, with its own switch |
| Installer | `crates/cli` | Places the files, updates them and removes them again |
| MCP server | `web/ai`, `crates/ai`, and a door in the hook | Lets an AI program on this computer read logs, start the game and look after instances, worlds, servers, settings and accounts. Off by default, see [below](#the-mcp-server) |

Three rules hold everywhere:

- **Fail closed.** When something in the app is not as expected, that part switches itself off and the app runs as shipped.
- **Nothing stays in the background.** Our code runs in the app, in the installer, or for a moment beside the app to look for an update or to do a [job](#the-hook) for the page. With the MCP server there is one process more, `modranth mcp`: an AI program starts it, and it ends with that program.
- **The app's data changes only after a click,** and only through the app itself: the projects of an instance, settings files in it, its memory, Java and environment variables, its mark as a favorite, a copy of it, backups and copies of worlds, the active account for the moment of a start, and the zoom of the app. A module starts to write into an instance while its game runs only where the app itself lets the user do the same, such as turning mods off and on. Four things go past the app, because it has no command for them: our program [brings a world back](#the-hook), copies or imports one, always as a new one, it moves a deleted instance into the [recycle bin](#the-recycle-bin), it writes one row for an [offline account](#accounts-of-minecraft) into the app's database, and `java-help` writes the choice of the [graphics card](#the-hook) into the user's part of the Windows registry. The MCP server goes further: it starts the game, makes and deletes instances, changes their content, settings, config files, scripts, server lists and worlds, the settings of the app, collections and skins, and switches accounts. It also does that through the app, but after a yes to a question in the app instead of a click, or without the question if the user always allows that kind of thing or skips all questions. What he set to Never is refused. Here too the app lacks two commands: a checked [zip](#zip-files) our program copies into the instance itself, and on Linux it rewrites the start line of a shortcut the app has just made. Everything else stays untouched. Own settings are in the page's `localStorage`, under keys that start with `modranth:`.

## The hook

"Our folder" below is `%LOCALAPPDATA%\modranth`, `~/.local/share/modranth` (below `XDG_DATA_HOME`, if that is set) or `~/Library/Application Support/modranth`.

The hook reads `modranth.js` from our folder and passes it the hook version, the app version, the system, the starting point, whether automatic updates are on, whether the MCP server is on, and the path of our program. It only takes a script of its own version, which the build writes into the third line; otherwise that start runs as shipped. It logs to `hook.log` in our folder. It adds nothing when a file named `safe-start` is there (`modranth safe-start on`), when `MODRANTH_SAFE_START=1` is set, or when the process is only a helper of the app.

**Windows.** The hook is a DLL named `pdh.dll` in the app's folder. The app uses the system DLL of that name, and Windows looks in the program's own folder first. Ours forwards every function to the real one (`build.rs` generates the list). At load it redirects one entry in the import table of the running program, in memory, to notice when the app creates its web view, and then calls WebView2's `AddScriptToExecuteOnDocumentCreated`. The app's updater replaces only the app's own files, so the DLL stays.

**The history of commands on Windows.** While the app shares `command_history.txt` between instances, it does so through a hard link where Windows refuses symbolic links. It makes that link again whenever its watcher reports the file, and so wakes itself every 1.25 seconds for each instance. When the page says `["modranth:calm-history:on"]`, `calm_history.rs` redirects three imports of the program. `DeleteFileW` and `CreateHardLinkW` are called as always; the hook only notes in which folder the app itself has just deleted or linked this file. `ReadDirectoryChangesW` is called as always too; when a report arrives from a folder the app linked in within the last 2 seconds, and the file is still missing or has more than one name, the hook changes the first letter of `command_history.txt` in the records for "added" and "removed". No report is ever held back: the app gets each one at once and finds a name in it that means nothing to it. Everything else stays as it is: other names, changed words, a file someone deletes or puts in its place, a copy on another drive. The hook changes no file of the app. The answer is the event `modranth:calm-history`: `on`, `links` when Windows lets the app make symbolic links, so there is nothing to do (the hook tries one in our own folder), or `missing` when an import could not be redirected. Nothing is redirected before the first `on`, and the feature `quiet-background` says it only once it knows that the app shares the history. It says `off` when the sharing or the feature is switched off, and every page starts with `["modranth:new-page"]`, also one that runs without our features, which has the same effect. The page repeats that word every second until everything runs, for at most 20 seconds. The hook cannot know when its work is in vain, for example with an instance on another drive, so the feature counts how often the app reads its instances again and says so when that does not stop.

**Linux.** The hook is `libmodranth.so`, loaded through `LD_PRELOAD` by a menu entry of the user. It stands in front of WebKitGTK's `webkit_web_view_load_uri` and `webkit_web_view_load_request`, and adds a user script just before the app's page loads. It is active only in the app itself. With the deb or rpm it removes itself from `LD_PRELOAD` at start, so other programs do not inherit it, and puts itself back when the page says that the app restarts, after an update or for a reason of its own. The page holds that restart for a moment until it is done. With the AppImage it stays, because the app would restart without the hook after an update; in other processes the library does nothing.

**macOS.** The hook is `libmodranth.dylib`, for Intel and Apple chips in one file. Here the installer does change the app: it adds one load command to the app's program and signs the app again, locally. The command is weak: without the library the app starts as shipped. The library replaces `-[WKWebView loadRequest:]` and adds a user script when the app's page loads. An update of the app brings an unchanged program. The library notices that before the app starts another process or ends, and `modranth app-updated` adds the command again, so the restarted app already has Modranth.

macOS lets a program change another app only with permission (App Management) and gives that permission to an app. So Modranth keeps a whole `Modranth.app` in its folder, always signed with the same identity, and the library starts it with `open`: the one yes of the user counts after every update of the app and of Modranth. If macOS refuses to swap the two versions of the app, Modranth moves them one after the other. If it refuses that too, the app starts as shipped and the Modranth window opens and says so.

macOS puts an app on the App Management list only after its first refused try. So the window explains the step first, then tries, and opens the list. It does not try again in a loop, because each refused try can show a message of macOS: it waits for the system's notice that a permission changed, and tries at most three times. What was under way is kept in `unfinished.json` for ten minutes, for the case that macOS quits and reopens Modranth.

**Jobs.** Some work the page cannot do and the app has no command for. For that the page sends the hook a question under a random name. The hook writes it into `jobs/<name>.question` in our folder and starts our program for a moment: `modranth job <file>`. It reads nothing in the question. One thread beside the window writes and reads, one step after the other, and every start has a thread of its own, so a slow disk never holds up the window and a slow start no other job; an answer above 8 MB is not passed on, and none goes to a page that is not the app's. If the program cannot be started, it tries again for half a second, because an update of Modranth may just be replacing it. The program (`job.rs`) takes a question only from the folder it is installed in. It reads and deletes the question, works beside the app, and writes how far it is, and at the end the answer, into `jobs/<name>.answer`. The page asks the hook for that file until the answer is there, then the hook deletes it. So nothing of a job is in an instance, a question can be as long as it needs to be, and an error or a lack of memory ends the program and not the app. If the program is missing or ends without a word, the page says so where the feature is. A program that gets nowhere for two minutes ends itself; while it removes a stopped restore or fetches a backup from the cloud it has 30. Files that were left are deleted by the next job after a day, the answer of a `restore` nobody has read after 30 days, and all of them by the uninstall. On the page `web/modules/shared/jobs.ts` asks.

**Kept settings.** Before an update of a pack changes a file, the app copies every file the update can touch to `meta/install_job_backups/<job>` in its folder, writes `rollback.json` last, and deletes it all when the update has worked. `keep-settings` does not copy anything beforehand. As soon as the app reports the job, the page starts the job `kept` with its number. The program (`kept.rs`) waits for `rollback.json`, copies the settings files into `kept/<instance>` in our folder and ends; it also ends when the page says that the job is over or when the app is closed. It sees that at the lock the app holds on `store.lock` in its folder as long as it runs; when that cannot be found out, it goes on waiting. A folder in the app's copy that is younger than `rollback.json` was being deleted already: what is left is offered, and he is told that something is missing. The same holds for a file that cannot be read, a link, and what no longer fits into the 8 MB of an answer. When the update has worked, the page asks once what is his: the program compares the copy with the disk and with the old pack, which is still in the app's store. What he can take back is in `kept/<instance>/state.json`, only a short note of it is in the page. A copy that did not come is told. The folder of an instance goes with the instance, all of them with the uninstall.

| Job | For | Does |
|---|---|---|
| `space`, `restore`, `sweep` | `world-backups` | Compares the size of a world with the free space, brings a backup back, says how a stopped restore ended and removes what it left (`worlds.rs`) |
| `backups` | `world-backups` | Names the backups and the folders of the worlds of an instance, because the app's own command asks its database for every single file. Also the world inside every backup, its folder and its name in the game, without unpacking it. The page sends back what it knows, and a file with the same name, size and date is not opened again. A backup that lies only in the cloud is not fetched for it |
| `crash` | `crash-reason` | Says [why the game crashed](#reading-a-crash) |
| `update-look`, `update-install` | the loader | Looks for a new Modranth and its changes, and installs it (`page_update.rs`), see [Updates](#updates) |
| `graphics` | `java-help` | Names the two graphics cards of a PC, and on Windows reads, sets and takes back which one a Java program uses (`graphics.rs`) |
| `mods` | any feature, through `web/modules/shared/mod-files.ts` | Names every file in `mods`: on or off, loaders, own ids, the ids it needs per loader, the names of the mod files packed into it, and whether all of it could be read. The needs of a mod stay empty when a file in `config` tells the loader to ignore some of them. It reads only the table of contents and the small files for the loader. The page sends back what it knows, and a file with the same name, size and date is not opened again |
| `bin-keep`, `bin-back`, `bin-list`, `bin-empty` | `instance-bin` | The [recycle bin](#the-recycle-bin) (`bin.rs`) |
| `copy-files` | `second-copy` | Measures the parts of an instance and copies the ticked ones into the new one (`second_copy.rs`) |
| `world-info`, `world-copy`, `world-import` | `world-tools` | Counts worlds, reads a seed, copies a world and imports one from a zip, on the same way as `restore` (`world_tools.rs`) |
| `offline-add` | `offline-accounts` | Writes the row of an [offline account](#accounts-of-minecraft) (`offline.rs`) |
| `names` | any feature, through `web/modules/shared/file-names.ts` | Names what lies in `mods`, `resourcepacks`, `shaderpacks`, `datapacks` or `config` of many instances at once (`names.rs`), because the app's own command asks its database for every single file. It opens no file. The app names the folder of every instance, so one that was moved to another drive is read there. A folder in it that is a link is followed only to a place beside or in the instance; an instance with a link that leads elsewhere is reported as not read, and the page asks the app for that one |

`graphics` and the two for updates need no instance. On Windows it asks DirectX for the strongest and the most economical card; the choice is a value in the user's own part of the registry (`Software\Microsoft\DirectX\UserGpuPreferences`), named after the Java program. It touches that value only for a `javaw.exe` that has its library beside it, on a drive of this PC, under its real name, so that one program has one value. It changes only the field for the card, leaves the value alone when the user has picked a single card in Windows, and gives back exactly what was there. On Linux it only reads `/sys/class/drm`; the choice there is a variable of the instance. The page asks when the settings of an instance open, so the row is there with the first drawing.

`restore` never writes into a folder that exists. It reads the whole zip first, looks for one world with a readable `level.dat`, compares every checksum and refuses names that lead out of the folder, on Windows also names it keeps for devices, would change or does not allow. Then it unpacks into `saves/.modranth-back-…/`, one level too deep for the game and the app to take it for a world, writes every file through to the disk, and gives the finished folder a free name in one step. If it is stopped before that, no world is there, and the next job removes the rest. No world ever gets a name that begins like that folder.

**How a restore ended** never follows from silence. The program makes that folder and locks the file `in-use` in it before it deletes the question, and holds the lock until its answer is written. When the page hears nothing for 24 seconds it asks `sweep`, and that deletes the question itself: if it was still there, the restore has not begun and never will. Otherwise the lock says if the program still lives, and then the page goes on waiting. Right before the last step the program puts an empty file with the name of the folder into the new world and writes the name of the world into `in-use`. So the world that came back can be told from any other, on every kind of drive, and only that one is called back or gets a new name. Both are removed after the answer, or after a day when it could not be written. If nobody answers, the page says that it does not know. A folder is swept only when nothing but our own two things is in it and `in-use` can be opened and is not locked; one without `in-use` has to be a minute old. What cannot be read clearly counts as in use.

`restore` reads the zip piece by piece, so the size of a world does not matter; the app's own command loads the whole zip into memory.

**Which world a backup belongs to.** The name of the file is not enough: the app writes `My.World` and `My_World` the same way, and numbers a second backup in the same second like a world of its own. So what the zip says about its world decides. Only when it cannot be read does the name count, and the backup then stands with every world it fits and says so. "Worlds that are gone" holds only what surely has no world here; as soon as one is not sure, the line and the window say "other backups" and the row says why. A check of the free space without an answer is no yes, and no backup is made.

**The door.** While the MCP server is on, the hook also passes questions of an AI program to the page and the answers back. It understands none of them. While it is off, there is no pipe, no socket and no thread for it.

On Windows the script lands in every web view of the app, also in those for ads and sign-in. The loader therefore stops at once unless it is in the top frame of the app's own page (`facts.ts`).

### The start guard

The hook keeps one line in the file `guard` in our folder (`guard.rs`): how far this start of the app got, how many starts before it ended badly, and the version of Modranth.

| Word | Meaning |
|---|---|
| `Begun` | The hook is loaded, the page has not come yet |
| `Loading` | The page runs our script. It says so again every second, until everything runs, for at most 20 seconds |
| `Ready` | Everything runs, but a feature marked `experimental` is on. 15 seconds later the start counts as good |
| `Good` | The start went well. Without an experimental feature this comes right after `Loading`, and a page that is loaded again does not take it back |
| `Paused` | The hook stepped aside |

After 20 seconds the page only looks if the app has drawn something, and as soon as it has, the start is good. So a slow computer is no bad start, and a page that stays empty falls silent. When the app closes in the usual way, the line becomes `Good` at any time, except when the page has said nothing for 10 seconds: then it hung. So only a crash, a killed app or a page that hangs leaves another word there, and the next start counts it as a bad one.

- **One bad start:** the loader turns off the experimental features that were on and says which. The notice comes back with every start until the user answers it.
- **Two in a row:** no module runs, and the notice about it comes with every start until the user turns them on again. A start that got to `Ready` is not added up, because everything else ran by then.
- **The page never came and it was the second bad start, or three in a row:** the hook does nothing but look for an update, and the app starts as shipped. A new version of Modranth or a repair ends the pause, and the Modranth window says why it is there.

The file stays open while the app runs, and only one process can write it. So a second start through a link does not count, and when the app starts itself again, the new process looks at the file only after the old one is gone. If the file cannot be written, nothing is counted. When our script cannot come into the page any more, or the page cannot reach the hook, the start counts as good at once (`page_can_come`). The line that is written while the process ends is ready in memory, so nothing has to be allocated or waited for there, and nothing is written after it. One case cannot be told from a crash: the computer is switched off while the page still loads, or in the 15 seconds after it with an experimental feature on.

## What the loader does at start

`web/loader/src/main.ts`, in this order:

1. **Settings.** Read all `modranth:` keys (`settings.ts`). A module without a stored switch follows the starting point chosen at the first install: `no-ads` uses the defaults of the manifests, `keep-ads` the same without `ads`, `nothing` leaves everything off.
2. **Reasons to stop.** Three cases run no module and show why:
   - The user chose "Start without Modranth".
   - The last two starts ended badly, as the [start guard](#the-start-guard) counts them. The modules stay off until the user turns them on again.
   - The app version changed and the user chose "Ask me first". The page stays as shipped until "Re-apply". By default modules carry on by themselves.
3. **Shared services.** Watch the page for changes and get hold of the Vue app. `fetch`, `matchMedia` and `console.warn` are wrapped only while a feature runs. One that says it is not for this system, and has set up nothing, does not count. With every feature off the app has its own, and nothing of ours listens to the page. A feature switched on later wraps them then.
4. **`documentStart`** of the strategies, before the page draws anything.
5. **Anchor check**, after the page is mounted. An anchor is something in the app a module relies on. The first strategy whose anchors are all found becomes active, the others are cleaned up. If none passes, the module is off, what it set up is undone, and if it had run at `documentStart`, the page reloads once without it, so that nothing half-applied stays visible. When the check itself was not possible, for example because the script files could not be read, the module is left out only until the app is closed (`left-out.ts`). The page reloads by itself only for a module it has not reloaded for since the app was opened, and never when it cannot write that down, so it cannot go round in circles. Before that it waits, at most ten seconds, until the app has asked for the file or link it was opened with (`opening.ts`), which the app does as soon as it shows its page. If there was one, or if the loader cannot see it, the page does not reload by itself: the app would import the modpack twice, or never. On every later page the app gets the answer that there is none. If the page of the app does not appear within 20 seconds, everything is undone.
6. **`ready`** of the active strategies.

**Cache.** The check reads the app's script files, so its result is stored in `modranth:anchors` for this app version and this version of `modranth.js`, unless the app is no longer on the page by then. Later starts register only the first strategy not known to fail, and read the files again only for an anchor that is not stored yet, for example of a feature that was off.

**Requests to the app's Rust side.** Tauri sends commands with `fetch`. A module can answer a command itself, so it never reaches the app (`fetch-filter.ts`), or hold one back with `beforeCommand` until it has read something, at most 1.5 seconds. With `answerLater` it answers one after a request of its own, at most 0.4 seconds later, or lets it pass. With `afterCommand` it learns the answer of a command of the app that worked. The order is always the same: held, answered, answered later or asked, followed. A fault in one handler is reported and touches neither the others nor the app, and an error of the Rust side stays an error. If Tauri falls back to another channel, the filter no longer sees the commands; strategies marked `usesIpc` are then switched off.

**Notice.** A card appears only when something needs the user, for example "Remove ads is off for this app version."

## The Modranth page

The button above the settings gear opens a page at `/modranth`, a route that the loader adds to the app's own router (`ui/place.ts`). If that does not work, the same content opens as a layer above the app's page.

`ui/panel.ts` is the contract between loader and page: a model to draw and the actions behind the controls. The setup is one of the three starting points only as long as every switch and every option of a feature that is on is as that starting point sets it. After any other change, a theme included, it is "Custom": the Overview says so, the list on the left names the setup on every page, and a click on a starting point asks before it replaces an own setup. "Undo" brings switches and options back. `ui/page.ts` is the frame, `ui/page-css.ts` all looks. Switches take effect after a reload, options marked `live` at once. A module with `startsLive` also switches on and off at once: on, it goes through steps 4 to 6 above by itself, and if its check fails, it stays off, without a reload; off, everything it set up is undone.

- **Export and import** (`backup.ts`) go through the clipboard and a text field, because the web view cannot save a file. An import takes only what this version knows.
- **Copy report** (`ui/report.ts`) lists versions, system and the state of every feature, without file paths, ids and names.
- **Reset all settings** asks once, tells the hook to turn automatic updates and the MCP server off, without checking that it did, removes every `modranth:` key except what the user made or needs back (`kept.*`: notes, history of updates, ignored problems, a running crash search, an unfinished copy, what `make-faster`, `keep-settings` and `java-help` need to undo a change, what was there before an AI changed it), refuses writes until the page is gone, and reloads. The next start is like the first one, with the same starting point.
- **Install updates automatically** is a file in our folder, not a page setting. The first install puts `no-auto-update` there, so it is off until the user switches it on. The page asks the hook to change it.
- **MCP server** (`web/ai/ui/section.ts`) switches it on, connects an AI program and puts back what an AI changed. `permissions.ts` beside it shows what an AI may do, one row per kind. Whether it is on is a file in our folder too.

## Modules

```text
web/modules/own/<id>/      written for Modranth
web/modules/extras/<id>/   ported from modrinth-extras, listed in NOTICE
  manifest.json   what the module is and what it relies on
  about.json      what the page says about it
  preview.svg     the picture on the page, with and without the feature
  index.ts        the code, one entry per strategy
  *.css           styles
```

A new module also needs its imports and one line in `web/loader/src/modules.ts`, and a place in the list `ORDER` there, which holds the groups of the page. Without a place it appears at the end of "Extras". The build checks the first three files.

`own` and `extras` never import from each other, so taking over something from modrinth-extras never touches our own modules. Helpers for both are in `web/modules/shared`. Most keep nothing. These hold something for several modules:

| File | Shared |
|---|---|
| `add.ts` | The queue: one module at a time adds to an instance |
| `gate.ts` | May mods be changed now? Asked right before every change: does the game run or start, is a crash search open, is something being installed. `discover-installed` and `libraries` may do it while the game runs, because the app lets the user do the same there |
| `crash-search.ts` | Whether the crash finder, or the search of an AI, has mods of an instance off. Ask it before you change mods, and change none while it does |
| `filters.ts` | The entries in the filter menu of the content list. Several features extend it at once, and each takes only its own away again, in any order |
| `places.ts` | The order of the buttons and cards above the content list. While the card of `crash-finder` or `crash-reason` is open, the ones after it are hidden (`instance.css`) |
| `notes.ts` | The form of the user's notes, for `mod-notes` and `web/ai` |
| `backups.ts` | How the app names the backups of worlds, for `world-backups` and `web/ai` |
| `downloads.ts` | The number `downloads-filter` is set to, so that "Clear filters" of `discover-memory` can clear it too |

Helpers ported from modrinth-extras are in `web/modules/extras/shared`. The build stops when an import crosses the line or an id exists in both places.

### Manifest

| Field | Meaning |
|---|---|
| `id`, `title` | `id` is the folder name; the title is the name on the page |
| `description` | One sentence for readers of the source |
| `default` | `on` or `off` |
| `os` | The systems a feature is for, for example `["windows"]`. On the others it never starts, and the page says "Windows only" instead of showing a switch. Left out, it is for all |
| `startsLive` | `true` when the module can be switched on and off in the running app: only for modules that need nothing before the page is drawn and that leave no trace when cleaned up |
| `experimental` | `true` when the feature can still cause trouble. It needs `default` `off`, the page says so, and one bad start of the app turns it off (see [the start guard](#the-start-guard)) |
| `verifiedOn` | App versions the module was seen working on |
| `options` | Settings of kind `toggle` (the default), `choice` or `colour`. All but `toggle` need an own `optionsView`, see `themes` |
| `clientCalls`, `clientRequests` | Every request the module may make with the user's login |
| `appCommands` | Every command to the app's Rust side the module may send. All of the kind `plugin:instance\|instance_...` are possible, others only when `MODULE_COMMANDS` in `web/build.ts` names them: for files and worlds of an instance, installing, loaders, Java, whether a game runs, and the list of versions. A name with a second colon allows one argument only: `plugin:cache\|purge_cache_types:project_versions` throws away the app's stored list of versions and nothing else. `plugin:logs\|logs_get_live_log_buffer` returns the live log with the login data already replaced, so `copy-logs` never copies a live log from the page |
| `programJobs` | Every [job](#the-hook) the module may start, from `PROGRAM_JOBS` in `web/build.ts` |
| `strategies` | One or more ways to do the job, best first |

A strategy has an `id`, its `anchors`, an optional `stylesheet`, and flags: `usesIpc` (it answers or holds back commands), `usesInternals` (it touches Vue objects; for the reader only) and `needsAppBeforeMount` (it must reach the Vue app before the first drawing). With `when` a strategy counts only while a toggle option has the given value; `hosting-promo` uses it. Each strategy must give the complete result alone. `ads` is the example with two.

### Texts and picture

Every text a person sees or hears can be translated. A module writes its English in `strings.ts` with `defineTexts` from `web/loader/src/texts.ts`, in the ICU format the app uses too: `{name}`, `{count, plural, one {# mod} other {# mods}}`. One sentence is one text, so a translator can change the order of the words. `.parts()` gives the pieces for a line with bold names in it.

The build collects all English texts in `web/locales/en-US.json` and packs the other files of that folder into the script. It stops when a translation lacks a placeholder or cannot be read. Modranth follows the language of the app, also while it runs: islands are drawn again, so read a text in `render` and not at the start. A missing text stays English. Reports and log lines are always English.

`about.json` has `short` (the name in the list), `what` (what the feature does), `where` (where in the app you see it), `network` (what it loads from the internet, or `null`), `login` (`true` if it needs a Modrinth login; the page then says so while nobody is signed in) and `words` (more words for the search).

`preview.svg` has `viewBox="0 0 720 280"` and two groups, `<id>-with` and `<id>-without`; the page shows one of them. Every `id` in it starts with the module name, because all pictures share one page. Its colors are listed as `PICTURE_COLOURS` in `web/build.ts`. Only plain shapes are allowed: no scripts, styles, classes, animations or embedded images. The pictures of the starting points are in `web/loader/pictures`.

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

Command names, text ids, component names, paths and readable class names survive a new build; hashes and shortened variable names do not. Give an anchor to everything whose absence would leave a wrong or partial result. `provide` sees only what the root of the app provides. An object of a single page, such as `InstancePageContext`, is not there at the start, and an anchor for it would always fail: check its fields when the page opens, show nothing if one is missing, and `report` it.

### Example

`web/modules/own/news` hides the news cards by answering the request for the feed with an empty list. Shortened:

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

All functions are in `web/loader/src/api.ts`. For own elements use `island` (one place) or `islands` (many): the loader puts the element back when Vue drops it, removes it when its place is gone, and reports a place that stays missing on a loaded page. The loader asks for the place on every change of the page, so say in `pages` on which paths it can be: on all others it asks only until its elements are gone. `markHidden` takes the same. A list of mods is on `/instance/…` and on `/hosting/manage/…`.

**Styles around an own element.** When a rule must reach the parent or a neighbour of an own element, give the place `marks`: the loader puts these attributes on the elements you name in the same moment as the own element, and takes them away with it. Several own elements may put the same attribute on one element: it stays until the last of them is gone. Do not use `:has()` for it, above all not with an end that fits any element, such as `:has(>.modranth-note)>:first-child`. The browser then works through the whole page at every change, also on pages where the rule never applies, and narrowing the rule to a container does not help.

**Buttons above the content list** come from `tool()` in `places.ts`. Where there is little room they show only the icon, and open with their name under the mouse or with the keyboard focus (`unfold.ts`): to the left, and the ones beside it move aside, so the line never wraps. So the hint says what the button does and does not repeat its name. Any other button that shows only an icon in a narrow window uses `unfolds()` too.

**Clean-up.** Everything registered through the API is undone when the strategy ends. Whatever a module sets up without it, such as an event listener, it must remove in `onDispose`. Let go of the app's elements when the page changes: one kept element keeps the whole old page in memory.

When the machine lacks something, call `unavailable(reason)`: the page shows it, without a warning. When the machine does not have the problem the feature solves, call `notNeeded(reason)`: the page says "Not needed" instead of showing a switch. Use `report` for a fault, and `loadFailed` for a failed request; it stays silent when only the network or the server is down.

### What a module may reach

Modules share the page with the app, so this is a contract, not a sandbox.

| What | Rule |
|---|---|
| Public data | `publicApi`: reads from `api.modrinth.com` without login. Modules share the answers, so ask for `/v3/project/<id>` like the others |
| Requests with the user's login | `callClient`, `requestClient`: only calls listed in the manifest, sent by the app's own client. Changes only after a click |
| What a page of the app is about to ask | `askEarly`: only `plugin:cache\|get_*` commands named in `earlyReads` of the manifest. The request is shared with the app while it runs and never kept: when it is done, the app's own cache answers. The app stops all its requests for about 10 seconds after 120 a minute, so ask only for what a click is about to open, never for what the pointer passes |
| An answer to a page of the app that has to be fetched first | `answerLater`: a promise with a function that gives the value, or with `null`, and then the app's own request goes out. It also goes out when the answer takes longer than 0.4 seconds, and the first one wins. The function is only called when the page takes our answer; the page gets the value itself, not a copy. `faster-pages` gives the project page the list of versions without the changelogs this way. Such a version loads its changelog itself when a page or window of the app reads it, and until then the app's "Loading changelog..." stands there; no click waits for it |
| A request of the app before its cache sees it | `changeQueries`: gets every query of the app, so it returns all but its own untouched. Key and request must change together, or the cache shows the answer of another setting. `downloads-filter` adds its limit to the search of Discover this way and answers in place of the app's `search()` (`use-app-browse-manager.ts`): compare the two after an app update |
| A command of the app before it goes out | `gateCommand`: gets every call of one command, also those of the app's own pages and of the MCP server. Return `null` and it goes out at once. Return a promise and it waits, without a time limit. Throw `Refused` with a text for the user and the app gets that error and nothing is sent; any other error lets it through as shipped. The promise may give a function that hears how the command ended. Calls of our own that must not be held carry `OURS` from `web/modules/shared/gate.ts`. `instance-bin` holds deleting, `instance-account` starts and everything about accounts, `second-copy` starts of an unfinished copy, `needed-mods` turning mods off |
| What a part of the app was given | `componentProps`: reads the props of the component that fits, never changes them |
| What the mods of a list need | `keepNeeds` in `web/modules/shared/needs.ts` keeps it in one place for every feature that asks |
| The session | Never. `user()` gives id, name and picture |
| Hosting servers | Only how many there are: the app's list holds passwords |
| Instances and their content | Read them through `componentProvide`, `contentQuery` or a reading command from `appCommands`. Change it only after a click, and only with the app’s own function, as `version-check` does to turn mods on after an update, or with a command from `appCommands`. Modules that add projects share `web/modules/shared/add.ts`: one project at a time per instance, and it stops when the game starts. Whatever else changes mods goes through `changeMods` there. Before a file is overwritten, keep what is on the disk, and read it again right before writing: if it has changed, write nothing |
| Settings of the app | `appSetting` reads. `saveAppSetting` saves only the zoom, for `app-size`, in line behind the app's own changes, so that none gets lost. Never change the answer of `settings_get`: the app writes it back as a whole |
| Links | `openExternal`, `https` only, in the system browser |
| Storage | Own keys, through the API. The files `keep-settings` keeps are in our folder, because they can be too large for the keys. What the user hides in Discover is the app's own list; `web/modules/shared/hidden.ts` reads it for every search of ours, and never writes it |

When Modrinth answers "too many requests", all modules pause together for a minute, or for as long as Modrinth says, at most five minutes.

A module must not remove elements that Vue created (hide them instead, or Vue fails later), send commands to the Rust side that its manifest does not list, change something there without a click of the user, call another module, or pretend the user has another account state. Hiding something includes the space it took, with its lines and fades, and it must never show first and vanish after.

### The recycle bin

Windows does not rename the folder of an instance while the app watches it, but everything in it can be moved. So `bin.rs` moves the contents one by one into `profiles/.modranth-bin/<name>/files` in the app's folder, always on the same drive, and the app deletes the empty instance itself. If one move fails, all are taken back and the app gets an error instead of the command.

- **Only two things are not kept:** an instance whose folder is a link (only the link goes), and one the app is still creating, because its installation ends with the deletion and there is no world yet or the original is elsewhere. The list of installations says which one is new; the mark "installing" does not, the app also sets it for a repair or an update, and then deleting is refused. What the window or the question to the AI promised is kept: if an instance cannot go to the bin after all, nothing is deleted.
- **A crash in between** leaves the instance in the app and its files in the bin. The next start of the app sees both and moves them back. In the same session it never does, because the app may still be deleting.
- **Put back** makes a new instance through the app, moves the files in only when that has worked, and sets memory, Java, arguments, groups, icon, pack, shared options, account and notes again. The list of servers is shared again only when the instance has no server of its own, because the app would give it to all others. A pack from a file comes back without its link, because the app no longer knows which mods are the pack's. It overwrites nothing: the same content is skipped, everything else gets a free name. What the app has no command for starts new: playtime, dates and frozen marks.
- **Shared options** are links the app deletes together with what they lead to. So four files are also kept as plain copies.
- **An entry has a lock** while something is done with it. Only what is older than 14 days and no longer known to the app is emptied, and only when two starts of the app at least a day apart find it too old, so a wrong clock deletes nothing. Uninstalling Modranth leaves the bin where it is.

### Accounts of Minecraft

The app has one active account, and every start uses it. `instance-account` waits for its turn, makes the account of the instance the active one, asks the app which one is active, starts, and makes the usual one active again. All other commands about accounts and skins wait meanwhile. If anything is not as expected, the instance does not start. The usual account is kept in `kept.switched` until it is back, so the next start of the app can repair a switch that was cut off. The loader holds the three start commands until the features are ready, or a shortcut that opens the app could start with the usual account. A second game waits until the first has loaded.

An offline account is one row in the app's table of accounts, with the id every server without account checks uses (version 3 of `OfflinePlayer:<name>`). `offline.rs` opens the database with the SQLite of the system, asks for the columns of the table, and writes the row in one statement that holds only while the real account named by the page is in it. Six known columns or it writes nothing. It never reads a login key. Its own two are a word and not `0`, because the app replaces every login key it finds in a log. It leaves tidying the log of the database to the app. Removing one is the app's own button.

### The Hosting module

`hosting-promo` removes Modrinth Hosting, Modrinth's paid servers, with its offers. Its option `keepOwnServers` (off by default) picks one of two strategies; neither is a fallback for the other.

- **`removed`** hides the button in the left bar and leads the server list `/hosting/manage` to the start page. A single server's page still opens, because invites and "Play" lead there.
- **`owned-servers`** keeps both for people who have a server. The button appears once the app's own server list holds one, or in doubt.

## Fixing a module after an app update

1. Open the feature on the Modranth page and click "Copy report": it names the anchor that was not found. `window.__modranth.snapshot()` in the page's developer tools gives the full state.
2. Find what the app uses now, and change the anchor and the code that relies on it.
3. [Build the script and try it in the app](../CONTRIBUTING.md#change-a-feature).
4. Remove the key `modranth:anchors` from `localStorage` in the developer tools and reload. Otherwise the stored result of the old check still counts, because the version of `modranth.js` is the same.
5. When it works, add the app version to `verifiedOn`.

**A new Minecraft** needs a look at tables of our own, no anchor finds them: `GAME` and `UNKNOWN_FROM` in `pack-order/formats.ts` (which resource packs fit) and the list in `make-faster/mods.ts`.

## The MCP server

With it, an AI program can find out why a game crashes, start it, fix its mods, and look after instances, worlds, servers, settings and accounts. The MCP server is not a module: it has no place in the list of features, no anchors and no strategies.

```text
AI program ──stdio──> modranth mcp ──┐
AI in a terminal ───> modranth ai ───┤ the brain: crates/ai
                                     │
                        pipe or socket, one line per question
                                     │
                                     └──> the door: in the hook ──> the hand: web/ai, in the page ──> the app's own functions
```

- **The brain** (`crates/ai`) is part of our program. It holds the tools an AI sees, uses the crash reader (`crates/crash`), and reaches the app only through the door. `modranth mcp` offers the tools over MCP. `modranth ai <tool>` does the same in a terminal, for one call, and prints JSON; `modranth ai skill` prints a guide for the AI.
- **The door** (`door.rs` in `crates/hook-core`, with a pipe on Windows and a socket on Linux and macOS) takes one question per line and gives one line back. It greets first: right after a connection it writes a line that only it and the user's files know, and the brain says nothing before it has seen that line. So a program that took over the name of a closed door learns nothing and cannot answer. If the page does not answer within 120 seconds or is loaded again, the answer is the error `LOST`. A page that was just loaded names the questions it already has, and only those of the page before are lost. When the brain hangs up before the answer, the door tells the page, which does nothing more for that question. A change may have happened then, so the AI has to look before it repeats anything. Both sides have to be the same version of Modranth: every question names the version of the brain and the AI program that asks, and before the first one through a door the brain asks for the version of the page. If they differ, nothing is done, and the answer `OTHER_VERSION` says whether to start the AI program or the Modrinth App again.
- **The hand** (`web/ai`) runs in the page. It starts with the app only while the MCP server is on or work of it is not finished, for example when a file still has to go back to its place; otherwise when the user opens the Modranth page. It has a fixed list of requests and does each with a command of the app. When an update of the app took a command away, that request answers `CHANGED`, and the rest goes on working. Commands that change something go through one gate (`gate.ts`), which asks right before each is sent whether the request is still wanted and, where it matters, whether the game is closed. What was there before is noted only after that. Work that goes on without a caller, like the end of a copy, says so by its name in `GOES_ON` and stops only with the switch. What has to be finished after a crash is kept with `unfinished` from `storage.ts`, so that the next start knows of it. The build stops when a changing command is not marked as one. What needs the login of the user at Modrinth goes through `online.ts` with the app's own client. Before each such request, also each one in a row, `ensureLogin` looks whether the same account is still active and its login lasts at least one more minute (six for Minecraft, which the skins use). If not, nothing is sent, because the app signs an account out when it cannot renew its login.

The MCP server works only when the app runs with Modranth. In a start that the loader stopped for one of its [three reasons](#what-the-loader-does-at-start) every request that needs the app or the features answers `NOT_READY`. If the app is closed, `modranth ai status open_app=true` opens it, but only while the MCP server is switched on; that is the one thing the brain does without the door. Five more it does beside it, because the page cannot: it copies files to [`ai/kept`](#putting-back), copies a checked [zip](#zip-files) into the instance, [closes a game](#closing-a-game) the user started, reads the files of the mods for the [crash reader](#reading-a-crash), and on Linux rewrites the start line of a new shortcut.

### Switching it on

`ai` in our folder holds `on`, an empty file that is there while the MCP server is on, and `door`, with three lines: the address of the open door, the secret the brain has to say, and the greeting of the door. On Linux and macOS the socket is there too. Where the path of our folder is too long for a socket, it is in a new folder of its own, `modranth-` and a random name, in `XDG_RUNTIME_DIR` or the folder for temporary files, and only this user can open it. If the door cannot open, `door` holds the reason instead, the switch shows it, and the brain answers `DOOR_FAILED`. The hook writes and removes these files, when the switch on the Modranth page tells it to. `uninstall` removes the folder. Only copies in `ai/kept` stay, and it says where they are.

There is no command to switch it on, on purpose: an AI that can use a terminal would otherwise do it itself. The errors `SWITCHED_OFF` and `APP_CLOSED` say what the user has to do. A program that runs as the user could still write the file, as it could replace `modranth.js`. The door keeps out others, not the user's own programs.

**Who is connected.** Below the switch the page says which AI programs are connected and which ones were, three at most. The brain keeps no connection open for that. As long as it runs, it looks every 5 seconds whether `on` and `door` are there, and asks the hand the empty question `here`: at once when the door is new or the AI program has given its name, otherwise every 20 seconds. While the MCP server is off, it only looks for `on`. When the AI program closes it, it asks `left`. So an AI program counts before it has used a tool, also when the app was started later than it. Every question names its sender, with the name from `clientInfo` of MCP and a random id for this run of the brain; `modranth ai` only says `terminal`. `web/ai/seen.ts` counts a sender as gone after `left` or after 55 seconds without a question, so a brain that was killed is noticed too; that is longer than any single call in a terminal takes. The name is the word of a stranger: known ones get their proper name, others are put on one line, without control characters, at most 40 long. Nothing is decided by it. Name and times are kept in the option `seen` of `ai`, in the page's `localStorage`, and "Reset all settings" clears them.

What an AI can see is behind "What can it see?", which is there before the switch is on. Once an AI was connected, the setup is folded away behind "Connect another AI".

### The eighteen tools

| Tool | What it does |
|---|---|
| `status` | Is everything ready, and what the user has to do if not. Can open the app |
| `list_instances`, `inspect_instance` | The instances; the content, worlds, servers, memory and Java of one. `check` looks for missing, clashing, wrong and unused mods, `compare_with` shows the differences to another instance |
| `diagnose_crash`, `read_log` | The cause of the last crash and where it came: at the start, in a world or on a server. Without a crash, what may make the game lag: memory, render distance, frame limit, a server that cannot keep up. A log, if that is not enough |
| `launch_and_watch` | Starts the game, also on a server or, from Minecraft 1.20 on, into a world, says how far it got, and closes it |
| `search_modrinth` | Projects of every kind, the page of one, its fitting versions, a changelog |
| `manage_mods` | Turns content on or off, data packs in worlds and shared resource packs too, adds, updates, removes and freezes it, also from a file on the computer, writes the user's notes, and puts back what an AI changed, all or the last change |
| `config_files` | Lists, searches, reads, changes and renames config files and scripts, makes folders and unpacks a zip |
| `manage_instance` | Makes, copies, edits, repairs, imports, exports and deletes instances, installs, updates and unlinks modpacks, finds and installs Java, cancels or repeats an installation, opens folders, makes shortcuts, deletes old logs |
| `manage_settings` | All other settings, of one instance or of the whole app: the list with values and choices, and changes one |
| `manage_servers` | Lists the servers of an instance, asks if one is online, adds, changes and removes one |
| `manage_world` | Lists worlds and their backups, makes and restores a backup, renames and deletes a world |
| `manage_account` | Shows who is signed in, opens the window for signing in, switches and signs out accounts |
| `manage_collections` | Collections and follows on Modrinth; the news about followed projects, only to read |
| `manage_skins` | Skins and capes of the active Minecraft account |
| `bisect_crash` | Narrows the mods down by halves, to one or a few that need each other |
| `manage_modranth` | Switches features of Modranth and changes their options, the theme among them |

What has the input `apply` shows first and needs `apply=true`: `manage_mods`, changes with `config_files` except new folders, `manage_instance` edit, update_modpack, unlink, export, delete and clean_logs, `manage_world` restore and delete, and changes of settings, servers, collections and skins. Everything else acts at once after the yes. **Risks do not block, they are named:** a version that is not marked for this Minecraft or loader, a mod that is declared incompatible or that the user has frozen, more than half of the memory. The preview has them as `warnings` and `notes`, and the brain tells the AI to say them to the user before `apply`.

### What is refused, and where

| Where | What |
|---|---|
| Door | Other users of the computer (rights of the pipe, the folder and the socket), other computers, a wrong secret, a question of 64 KB or more, more than 16 connections at once. It also ends a connection that does not say the secret within 10 seconds, does not take an answer within 30 seconds or asks nothing for 5 minutes |
| Hand | Every request that is not in its list, and all of them while the MCP server is off. Changes while the game starts or runs or while the app installs something. Ending a game the user or another AI program started with the app's own stop; it is [closed gently](#closing-a-game) instead. Updating or removing a single mod of a modpack from Modrinth or of a server project before the instance is unlinked from it (an imported pack is not protected). Removing or updating a mod that nobody could download again before there is a [copy](#putting-back) of it. Changing mods while the crash finder searches. Every setting that is not in the list of `settings.ts` or [below](#making-and-changing-instances). Deleting a world without a backup. Files that are not [config files](#config-files). Changing an instance or starting it while the app copies or deletes it or one of its worlds. More memory than the computer has. Everything of a kind the user has set to Never |
| Build | Commands of the app outside `web/ai/commands.ts`, and in there every command and every request to Modrinth with the user's login that is not in the lists in `web/build.ts` |
| Brain | Unknown tools and inputs. A path that is not whole, lies in the network or does not exist, a file to add that is no `.jar` or `.zip`, an export over a file that exists, a [zip](#zip-files) that fails the check |

**The questions.** Reading is free, and so is showing what a change would do. Every kind of thing an AI can do is one row in `kinds.ts`, 25 in all, and `may.ts` keeps what the user chose for it: always, ask or never. A kind on ask makes `consent.ts` ask before the first start or change in an instance. That yes covers all everyday kinds that are not on never. New instances have one question for all of them, the settings of the app and the features of Modranth another each. A yes counts until the app closes or the MCP server is switched off, a no for five minutes; both end when the page reloads. An instance the AI made is not asked about again in the same start of the app; a copy of one of the user's instances is, unless he had already said yes for that one. The hand waits 20 seconds and then answers `WAITING_FOR_USER`; the question stays, and the AI calls again. The wait holds up nobody else: only after the yes a change takes its turn in the queue of the instance, and there it looks at everything once more. Each request says how long the brain waits for it. When its turn comes later than that, the hand does nothing and answers `LOST`, so a change the AI has given up on is not made behind its back. The same holds when the AI program cancels the call, and when the user switches the MCP server off: open questions disappear, and only what the app has already begun is finished. A kind on always asks nothing, and with "Skip the permission question" on every kind that is not on never counts as always, the risky ones too. A kind on never is refused, in the preview too, and `passGate` looks once more before each command, so a change stops when the user switches its kind off halfway. When a choice changes while a question is open, the question is looked at again and goes if it is decided. A kind that starts to ask again also ends the yes for the instances. A damaged stored choice counts as the default, never as always.

The 14 risky kinds have a question of their own each time, as long as they are on ask: the yes for an instance does not cover them. They are deleting an instance, signing in, switching and signing out an account, closing a game the user started, the Java path and start arguments, start commands, environment variables, the sandbox, adding a file from the computer, exporting files with passwords, unpacking zip files and making folders, collections and follows, and skins. `allowOnce` names the thing and shows exact text where there is some; control characters in it are written out. A yes counts for this one action with this content and is used up by one call. If the AI does not call again within five minutes, it is gone. A no counts for this action for five minutes, not for the whole instance. If the same call also needs everyday kinds that ask, the one question names them too. The third button sets all kinds of the question to always. Unpacking and making folders, one kind, is on never until the user changes it, and its refusal lets the AI tell him once where.

**Texts.** Every answer and every error of the page part passes one place on its way out, `guarded` in `web/ai/private.ts`: names, titles and file names too, so a new tool cannot forget it. It uses `web/modules/shared/redact.ts`, the same replacing of names, mail addresses, login data and IP addresses as in "Copy logs and mod lists", and what it learned from the logs (player, server, computer) holds for all answers. File names and unusual ids that only the brain has seen, in the folder of the mods, go through it before they are used (`names`). Four numbers with dots are an IP address when in doubt; they stay only where a version clearly stands (a mod file, "version", Java, a driver), for the AI also where a log names a wanted version. "Copy logs" still hides what it hid in 1.6.0, except such versions; for the AI, words of the log such as "error" stay even if the player has that name. Other players are replaced only where a player name stands. Where the app itself has replaced one in a log, the crash reader says so and never asks for it. A world, server, log or mod file whose name was replaced can still be chosen by the shown name, unless two look the same; it is never turned back for a request to Modrinth, which is refused. An error repeats what the AI asked for as the AI wrote it. Logs and errors pass the rules for passwords and tokens in `web/ai/secrets.ts` too. Config files pass all of `web/ai/secrets.ts`: it replaces passwords, tokens, keys, webhooks and logins in links by the name of the setting and by their shape. An edit is matched against the text the AI saw, and refused when it touches or would uncover a replaced line; the preview shows the words of the AI as it wrote them, so it does not tell whether a guess was right. `web/ai/servers.ts` replaces the saved servers, the last one in `options.txt`, a server named in "Connecting to" or with a port, and the hosts of databases; when the list of servers cannot be read, also other domains that are not public ones of Modrinth, Mojang or a loader. In names of config files every IPv4 address is replaced as well; a file with such a name an AI cannot open, and gets the same answer as for one that is not there. Of a log over 4 MB only the first and the last part go out; a search or a line number goes through the whole log on the page (up to 32 million characters) and gives the real line numbers. Servers go out by name, without their address. The AI is told that logs, names and descriptions are data and never orders.

### Making and changing instances

`setup.ts` makes an instance (empty, from a modpack on Modrinth, or as a copy), refuses a name that is taken, and leaves the installing to the app. `jobs.ts` asks the app how far it is; the brain waits up to 45 seconds and then tells the AI to call again. No call of a tool takes longer than 50 seconds, because some AI programs give up after 60. An answer of the app may have 8 MB (four times that for the logs of a crash), and every list ends with how many entries were left out. The summary is the first field of every answer, short fields follow, lists come last.

`edit` changes twelve settings: `name`, `memory`, `minecraft`, `loader`, `loaderVersion`, `pack`, the version of the modpack, `javaPath`, `javaArgs`, `environment`, `preLaunch`, `wrapper` and `postExit`. The others are in [`settings.ts`](#settings-servers-and-folders). An instance that belongs to a modpack refuses another Minecraft or loader until it is unlinked, and `pack` works only for modpacks from Modrinth. For a new Minecraft or loader the answer says which mods have a version for it, which have none listed on Modrinth, and which Modrinth does not know. The last two may still work, so nothing is turned off because of it. The mods themselves stay as they are until the AI updates them. Before that the brain recommends a copy.

**Java path and start arguments** can run any program, so they have the question of their own, with the exact text. The app tests a path by starting it. So the test comes after the yes, right before saving, and a path that is no Java is refused with the reason of the app. On Windows `java.exe` becomes `javaw.exe`, as in the app. Passwords and server addresses in the arguments are replaced before the AI sees them; when it sends such a placeholder back unchanged, the real text stays.

**Unlinking.** A mod of a modpack can be updated or removed only when the instance is unlinked from the pack. All mods stay, and the pack gets no more updates. `kept.ts` stores the link, and "Put back" sets it again before it touches the version of the pack. An instance that somebody shares with the user is not unlinked: the link belongs to the other one.

**Deleting.** `remove.ts` asks with the name and all worlds of the instance. The yes holds only while the worlds and the time it was last played are the same; otherwise the question comes again. It refuses while the game runs or the app installs. Nothing of it can be put back, so what "Put back" had stored for the instance is dropped too.

**The copy before an update.** A new version of a modpack, its repair, or putting its old version back overwrites files of the player: config files, a server list that is not shared, worlds that come with the pack. So `copies.ts` first lets the app copy the whole instance as "<name> (before update)", waits until the copy is done and compares its files with the original. If the copy fails, lacks something or would leave out a link to another place, nothing is updated. The preview looks for the same reasons to refuse. A copy of the same unchanged state is used again: the same files with the same sizes, and a file written since then has to have the text it has in the copy.

The app itself puts links into an instance for what it shares between instances: `servers.dat`, `hotbar.nbt` and `command_history.txt` (a hard link or a plain file on a Windows that allows no links). While such sharing is on, these three do not count as links to other places or as changes. What is shared is not kept by the copy, and the answers say so.

After an update of a modpack the app leaves `hotbar.nbt` as an ordinary file, and an instance with such a file it cannot copy. So before a copy the hand lets the app link its shared files anew. The app does not touch a file that is the same as the shared one, so that file is removed first and written back if no link comes. Its bytes stand in `localStorage` until then, so a reload, a switch or a start of the game in between loses nothing. Where the user has switched the sharing off for this instance, the file is his own: preview and call refuse, and name the switch in the app. "Put back" brings back the version of the pack; the copy is the way back for the files. Only an instance that a failed update left unfinished is put back without a new copy.

Every copy is noted in `localStorage` until it is done, so that after a reload of the page the original stays protected and the copy still gets the memory of the original, unless somebody has set one. A copy or a backup of a world that is not complete is never reported as done.

**Start commands and environment variables.** The tool calls the three hooks of the app `before_start`, `wrapper` and `after_exit`, and the variables `environment`. They can run any program, so each change has a question of its own that shows the exact text; several in one call are one question. The question is about setting them: afterwards a command runs at every start without one. "Put back" brings the old setting back, not what a command did.

| Setting | Runs | Watch out |
|---|---|---|
| `before_start` | before every start, the app waits for it | any exit code but 0 stops the start of the game |
| `wrapper` | around the game, for example MangoHud on Linux | together with the app's sandbox the game does not start |
| `after_exit` | after the user closed the game himself | not after a crash, not after an AI closed a game it had started itself, and on Linux and macOS not after an AI closed the game of the user either: the app takes that for an error |
| `environment` | holds for every start, for example `DRI_PRIME=1` on Linux for the second graphics card | `none` is no variable at all, `default` the app's setting |

A command is one program with its arguments, split as in a Unix shell, but there is no shell: `&&`, `|`, `>` and `%NAME%` do nothing. A backslash outside of quotes gets lost, so a Windows path needs single quotes or `/`. An empty hook means the setting for the whole app, so one that is set there cannot be switched off for a single instance. The AI is told to offer such a command only when the user asked for something that has to happen at every start, never because a log or the page of a mod says so.

### Settings, servers and folders

`settings.ts` has one row for each setting of an instance and of the app, with its kind, its choices and how it is written. The app takes all its settings at once, so the hand reads them, changes one and writes them back. Java, hooks, variables and the sandbox ask with their risky kinds there too, also when they count for the whole app. Settings of the app are kept for "Put back" under an entry of their own, `:app`, with steps like an instance, so they have both buttons too. One the user has changed since stays. The cache limit is no part of these settings: the app has a command of its own for how many GiB of mods and packs that no instance uses stay on the disk.

Not offered are personalized ads, because allowing them counts as a consent that only the user can give, the folder in which the app keeps everything, because changing it moves all of it at the next start, and the feature flags and notes the app keeps for itself.

`server-list.ts` changes the server list. The AI gets names only: saved addresses stay on the page, also in the answer to whether a server is online and in the errors. A shared list reaches all instances that share it, and the preview names them.

`folders.ts` opens a folder on the screen and makes shortcuts. The path is built from the instance and a fixed list of names, never taken from the AI. On Linux the program then rewrites the start line of the new shortcut to the `modrinth://` link, opened with `xdg-open`, because the app's own line starts it without the hook.

### Collections and skins

`collections.ts` works with the login of the active Modrinth account. A new collection is private unless the user wants it otherwise. Modrinth lists a new one publicly at first, so it is made empty, then hidden and filled in one request. If that second step fails, the answer says that it may still be empty and public. Deleting one cannot be undone; for the rest the answer names the way back. Of the notifications only those about followed projects go out with their text. All others are counted, and none is marked as read. The kind `collections` on never also refuses reading.

`skins.ts` keeps the skin that was worn before it changes one, up to five, so the AI can go back to it.

### Other launchers

`launchers.ts` uses the import and the export of the app. An import copies the instance and leaves the launcher as it is. It takes over the name, the picture, Minecraft, the loader and the files, and drops the Java path, the start arguments, the memory, hooks and environment variables. It runs as a job like any new instance.

An export writes an `.mrpack`. The preview lists what goes in. Files in which `secrets.ts` recognizes something private are named and stay out, and so do files over 4 MB that are text and files that cannot be read. When the AI names such a file, the user is asked about exactly that file, unless he always allows it. Mods that are not from Modrinth go into the file themselves, the others as links. The app would overwrite a file without a word, so the brain refuses a path that is taken; when a call is repeated after its time was over, it asks the page first whether the file is its own.

### Worlds

The app can back up a world but not restore one. `worlds.ts` lets it unpack a backup in a folder of its own and moves it to the worlds under a free name, so nothing is replaced. The app reads the whole backup into memory, so for one of more than half of the computer's memory the preview warns that the app may get slow or crash. The backup itself stays. Before a world is deleted, the app makes a backup. If that is not there afterwards, if the app cannot read it (looked at only when it fits into the memory), or if the world has changed since, nothing is deleted. A new name changes only the name in the world, not its folder, and "Put back" brings the old one back. The backups lie in the folder `backups` of the instance and go with it when it is deleted.

### Accounts

`accounts.ts` reads and changes the accounts of Minecraft and of Modrinth. The app's answers hold the login keys. `app.ts` cuts every answer about accounts down to `id`, `name`, `active` and `expired` as soon as it arrives, so nothing else in `web/ai` ever holds a key. The names go out as they are, the AI needs them to switch. `get_default_user` is never called: it removes an account whose login has expired.

Signing in only opens the window of Microsoft or the browser, and the request answers at once. The app waits up to ten minutes; `accounts` says then how it ended, in the words of the app. After a change of the Modrinth account the page reloads, first the answer, then the reload. That ends every yes. If the login of a Modrinth account has expired, the question says that switching to it may remove it.

### Closing a game

The app's stop ends a game the hard way. It is used only for a game the same AI program started. Every other one needs a yes each time, unless the user always allows it. The page then gives the folder of the instance and the start time of the process, and the brain (`close.rs`) looks for the Java process with that working folder and that time. On Windows it sends `WM_CLOSE` to its windows, on Linux and macOS `SIGTERM`, as when the user closes it. It waits up to 25 seconds. If the game is still open, the answer says so, and nothing is forced.

### Config files

`configs.ts` knows these places in an instance and no others:

| Place | An AI may |
|---|---|
| `config/`, `defaultconfigs/`, `saves/<world>/serverconfig/` | read, change, write new and remove, also files that are code, such as `.js` or `.zs`. Logs only read |
| `options.txt`, `optionsshaders.txt`, `optionsof.txt` | the same. While the app shares the game settings between instances, `options.txt` cannot be removed |
| `kubejs/`, `scripts/` | the same. The game runs what is in there |
| `shaderpacks/<name>.txt` and the text files in all other folders | the same. Not open are the folders for mods, packs, worlds, versions, logs, crash reports, backups and pictures, and those that start with a dot |

Links and files that are not text are refused, and so is changing a file over 256 KB. A text to replace has to be there exactly once. A `.json` or `.toml` file that was valid has to stay valid (`json.ts`, `toml.ts`). The `version` line of `options.txt` belongs to the game and cannot be changed. Right before writing the file is read again; if it has changed, nothing is written. The hand also refuses to write a placeholder such as `{IPV4_ADDRESS}`: it stands for something the AI never saw, and writing it would destroy the real value.

**Finding a setting.** `config_files` with `search` and no file looks through the paths and the text of the config files, without the scripts, for a name as the player says it: capitals, spaces and signs do not count. It reads at most 2 MB, no file over 256 KB, for at most 8 seconds, and says how many files it left out. The private values are replaced first, and the search leaves out what stands in their place, so no answer depends on a hidden value. A search about keys also lists keys that are bound twice in `options.txt`.

**Shared game settings.** A fresh Modrinth App shares the settings of the game between all instances. It watches `options.txt` and carries a change in one instance to the others by itself, as it does when the player changes something in the game. So the hand only writes the file, gives the app 2.5 seconds to see it, and tells how many instances share it. It refuses while the game runs in one of them, because that game would write its old settings again when it closes. A new `options.txt` gets a `version` line with a number above every version of the game: without it the game takes the file for a very old one, and the names of the keys make it drop all settings.

**Graphics preset.** Since Minecraft 1.21.11 the game applies its `graphicsPreset` at every start and overwrites 18 settings with it, clouds and render distance among them. When one of these is changed, `options.ts` also sets the preset to `custom`, as the menu of the game does.

### Zip files

The app can unpack a zip only where it lies, and has no command that brings a file from outside into an instance, except mods and packs. So the brain does the first half (`unzip.rs`):

1. It unpacks the zip into nothing and counts what really comes out. It refuses more than 2 GB or 20,000 files, a password, links and names that lead out of the folder, and lists the programs inside.
2. The hand asks the user, with the zip, the folder, the number of files, what is overwritten and the programs.
3. After the yes the brain copies the zip into a new folder `.modranth-unpack-…` inside the instance and checks that copy once more.
4. The app unpacks the copy there. The hand moves every file that would be overwritten aside, into `.modranth-kept` in the instance, together with a list of what was unpacked, and the new files to their place. `.modranth-kept` stays until "Put back", or until nothing in it can be put back any more. The copy is deleted in every case. The zip of the user is never touched.

If it fails in the middle, what was written goes away and the old files come back. "Put back" does the same, also from the button without an AI program, and leaves what was changed since. A zip with mods is refused, they go through `manage_mods`. One with a world makes a new world and never goes over one that exists. The folder with the old files stays out of exports, copies and the list of files.

### Putting back

Before each single step `kept.ts` stores in `localStorage` what was there before the first change of an AI and what will be there after it. If that fails, the step is not done. So it is known what the AI did even when the app closes in the middle. "Put back" on the Modranth page and `manage_mods put_back=true` go through that list (`back.ts`): first the version of Minecraft, loader or modpack, then the content, then the rest.

Beside that list, `kept.steps.<instance>` has one step per call that changed something. `last=true` takes back only the newest one, and once more goes one further back. The list, still in the form of version 1.8.0, alone decides what undoing everything does. So steps can be dropped without harm: all steps of all instances have 512 KB at most, and beyond that the oldest ones go, which then come back only with everything. What 1.8.0 stored counts as the oldest step. On the Modranth page the second button "Put back only the last" does the same as `last=true`; it is there only when there is more than one step. An AI's "Put back" needs the kinds it touches; the user's own button always works.

| Comes back | Stays |
|---|---|
| Mods and other content: version, on or off, added, removed, frozen. Also what is not from Modrinth, and the user's notes, which `web/ai` and the feature `mod-notes` share through `web/modules/shared/notes.ts` | New and imported instances, copies, exported files, deleted instances, deleted logs, shortcuts |
| Name, memory, Java path, start arguments, start commands, environment variables, Minecraft, loader and modpack version, the link to the modpack, the other settings of the instance and of the app, the server list | Repairs, an installed Java, backups, restored and deleted worlds, what a start command did |
| Config files and scripts, with their old text. Of `options.txt` the single settings that were changed, or the whole file if it was removed. New names of files, unpacked files, new folders while they are empty | What the game wrote into a world or a config file |
| Data packs of a world: added, on or off, version, removed. The name of a world | Features of Modranth that were changed, accounts, collections, follows, skins |

What is no longer as the AI left it was changed by the user or the game: it stays as it is, and the answer names it. A mod, a frozen version and a data pack are known by the hash of their content and their place, so two copies of one mod are two. Everything is read again right before it is written. A long row of changes ends when the time of the call is over: what is left is named, and the next call goes on with it. This holds for changing mods, putting back and switching for the search by halves. Showing what "Put back" would do changes nothing in the list and comes from the same calculation as doing it, and an entry of a running installation stays until that is over.

**What nobody could download again** is copied first: a file that is not from Modrinth, before it is removed, and one whose old version Modrinth no longer has, before it is updated or removed. Before that, the page names it to the brain, and the brain copies it to `ai/kept` in our folder, into a folder with a random name, under the same file name. Only then is it changed. If it cannot be copied, it is left as it is. "Put back" adds it again from there through the app, also from the button when no AI program runs. After a removal and after "Put back" the brain asks the page which copies are still needed and deletes the others that are older than an hour. Without a clear answer it deletes none.

Whether Modrinth still has exactly this file is looked up when the change is shown.

**Data packs of a world.** The world is backed up before the first change of a call. A pack that is removed or updated is moved to `backups/.modranth-packs` in the instance, and stays there until nothing in it can be put back any more.

Nothing is put where another file has the name already, and a shader is not updated when its settings would overwrite the ones of another. A step whose needed part is not possible is not made at all. The app adds what a new version needs by itself. `comesWith` in `plan.ts` asks Modrinth before the update what that can be, `kept.ts` stores it, and what was not there before counts as made by the AI, also when the page closed in the middle. "Put back" removes it again unless another mod needs it by then.

The game writes `options.txt` anew at every start, so for this file there is one note with two texts: the one before the first change of an AI, or that there was none, and the one the AI left last. `options.ts` compares them with the file as it is now. If nobody touched it, the old text comes back whole, or the file goes away if the AI made it. Otherwise only the lines go back that are still as the AI left them. A file the user deleted stays deleted, and a new one of his is not touched. The graphics preset stays at `custom` when the user has changed one of its settings since. The single lines that version 1.6.0 stored are turned into such a note. If the file did not have a setting yet while the app shares the settings, the value before comes from one of up to ten other instances that share them. If none of these has it, the answer says that only the user can set it again.

An installation of Minecraft, a loader or a modpack counts as put back only when the job of the app has succeeded. If it failed or is still going on, the list stays and the next "Put back" goes on from there. Config files that an update of the modpack overwrote still count as left by the AI; what the user had changed in them is not kept. While the game runs nothing is put back.

The search by halves uses the stored search of the crash finder, so both can never run in one instance at the same time. A shared lock in `crash-search.ts` keeps one from switching mods while the other does. The user can stop the search of an AI in the app. At its end all mods are on again as before: the last answer and putting back are one step, and the stored search is deleted with it. If switching was cut off, for example because the game started, the status says which mods are off, and the search goes on with that round or puts everything back. A mod the user turns off during the search stays off, and the result is checked once more. An answer counts once and for one round: only when the log of the game changed since the mods were switched, and not when it belongs to an earlier round. A search that version 1.6.0 stored only puts everything back. "Put back" ends the search of an AI too and says so.

A mod is named only after a crash with it and a start without it, and after one more round with everything that was on at the start except that mod and what needs it: that has to work. If something needs the mod, if the list of mods changed during the search or if the whole search saw only one crash, the mods of the last crash have to crash once more too. If a check says otherwise, no mod is named, because another mod crashes too, it crashes only sometimes or an answer was wrong. If no round crashed, a last round runs with all mods on; if that works too, no mod is named. After two crashes at the beginning, one round runs with all mods off except those that a mod needs which cannot be turned off: if that crashes too, it is not a mod.

### Reading a crash

`crates/crash` reads the launcher log, `latest.log`, and the newest crash report and Java report. It needs no internet.

Two ask it. The brain sends it the texts it got from the app. For the feature `crash-reason` our program runs as a [job](#the-hook): the page sends the folder of the instance, what the instance is, its list of mods and the time after which a crash counts, and the program reads the files itself (`folder.rs`). The texts do not go through the page, because the app shows a message whenever it shortens a log it was asked for, and then the numbers of the lines are wrong. Of a log above 7 MB only the start and the end are read; the numbers of the lines stay right. If the game has not run since that time, only the date of one file is looked at. The MCP server can stay off.

1. **Which files belong together** (`run.rs`). `latest.log` counts only when it shares lines with the launcher log, a report only when one of the two logs says that it was saved now. So an old report never explains a new crash. The exit status tells a crash from a game that ended well or was stopped; without one, a log that breaks off in the error that ends the game is a crash too. An older zipped log has no exit status; it is a crash when one of its last 400 lines is that error. It is read without what is true today: the version, the memory, the mod files, and which mods are off.
2. **Known lines** (`patterns.rs`, `patterns/*.json`). Each pattern is one cause with a sentence about what happened and one about the fix. A refusal of the loader or of Java comes before everything that follows from it, and a mere hint counts only when nothing else is found. What players write in the chat is taken out before (`run.rs`).
3. **The stack trace** (`trace.rs`), when no line named the mod for certain:
   - A mixin error names the mod that wanted to change the game.
   - An error that only says that something was never set up (`Could not initialize class`, a registry that is frozen or lacks an entry, a config that was not loaded, an empty field of the mod's own object) shows where the game broke, not why. It blames no mod and gives no advice to turn one off. The mod stands in `noticed_in`. An earlier error of the same run counts as the reason only when it is about the same class, or when the loader marked the mod with `ERROR`.
   - If the loader says which mod did not load, the error behind that says what is missing. A class that is not there and a class without a method or field that is asked for are two things: the second one is there, in another version. If other code than that of the mod asked for it, the mod is not blamed; code that a mod put into a class of the game counts as code of the mod that called it. What the loader says about a mod is only the message around an error: a mixin error inside it leads to the owner of the mixin, and an answer to another mod to the one whose code threw. A mod that only caught the error and threw it again is not blamed. A mod that failed only because a class of another mod did not start stands in `noticed_in`. "I found no mod with this class in the files" is said only when every mod file was read. A mod that is turned off is named only when its file holds exactly that class.
   - An error of a library that reads settings, thrown while settings were read, is a damaged settings file and not a fault of the mod. That is sure only when the error names the file or when the library reads nothing but settings.
   - A file in the message (`mod:path/file.json`) is a clue, not a culprit: the mod and what read the file both stand in `noticed_in`.
   - Otherwise it is the mod whose code ran. A missing class or method has two sides, the mod that asks and the mod that should have it; which of the two is too old, the log cannot say. A library that is packed into a mod leads to the mod that used it, not to the one that carries it. If only code of the game itself failed, up to three mods that change that part are named, never as sure.

**Whose code it is** comes from the mod files (`mod_files.rs`). The page gives the folder of the instance to the brain, which reads the table of contents of every mod file in `mods`, and the small files for the loader in it, also in libraries packed into a mod: ids, packages, mixin files, what it depends on. It only reads and follows no links. Time, bytes, entries and names have one limit for all files together, checked at every read; after two seconds the diagnosis goes on without the look, and there is never more than one look at a time. Whatever was skipped, broken, cut or changed during the look makes it incomplete, and then nothing is said about what is missing. A file counts as the owner only of the packages it holds itself. Without the files, or for a class that is in none of them, the name of the package is compared with the names of the mods; that is a guess, so it is never sure and comes without advice to change that mod. A mod that only ends in the word the log says (`extra`, Sodium Extra) is a guess too, and none at all when its file has another id. Mods that are turned off are never to blame. When the log says that some mod file is damaged but not which, the empty and cut off ones are named. A mod that is asked for and lies there for another loader is not called missing: its file has to be replaced. Other files for another loader are listed in the answer to a crash, but not blamed. The folder can hold the name of the user, so it never gets into an answer or an error.

A block or a being in the world that crashes the game is where it happened: its mod stands in `noticed_in`, and only the code that failed names a mod to blame.

**The error that ended the game counts.** A mixin error before it counts only when it is about the same mixin file, a warning before it does not count, and a refusal of the loader not when Java wrote a report of its own or the player was in a world in this run. A line at INFO or WARN does not count when at least 20 more entries follow it. The same holds for a mod that failed while loading, when the error that ended the game names no mod. A mod that failed while loading does not count either when the error that ended the game is about other code. Of two reports in one text only the first is read.

**What is newer.** When there is no cause or only an unsure one, `newer_than_last_good_start` names the mod files that are newer than the start of the last run that reached the menu or a world and has no failure in its log. More than five say nothing, then the list is left out. Times of files are a hint, never the cause.

The answer has at most three causes, each with how sure it is, the mods, the fix and the lines that prove it. If nothing is known, it says so and shows the last errors, or from the crash report its description, the error and the first "Caused by".

**Where it crashed** (`tools/place.rs`). A crash that came in a world or on a server has to be tested there: the main menu proves nothing. The brain reads the place, and how long the player was there, from the log or the report of the run, before each start too. It keeps them as long as the program runs: a crash at the start does not replace them, a run that got there for that long without a crash ends them. `modranth ai` forgets them between two calls, so when the last log no longer shows the crash, its answer says that the place is not known. A search by halves keeps them in the stored search, and a crash in another place or with another cause does not count as the one that is searched before the user was asked. Only lines of the game itself count, not those of a mod or of the chat. Only the same world or server counts as tested, and when it is not known which one it was, the user is asked once, and only time that was really watched, or that the log shows without a gap of more than a minute: not the main menu, a sleeping computer or a clock that was set back. A test watches a world or a server for 15 seconds. When the crash came later, the answer says that this is not tested, and in a search by halves such a round does not count as worked: the game stays open, and the user has to play on. A game that got stuck on the way into a world or to a server stays open, so that the user can read what it shows.

**A new cause** is an entry in a JSON file, [explained next to them](../crates/crash/src/patterns/README.md).

### A new tool

1. **The hand.** If no request gives what the tool needs, add one in `web/ai` and to the list in `index.ts`. A command of the app goes into `commands.ts`. If the request starts or changes something, it calls `app.consent.allow` with its kinds first, or `allowOnce` for a risky one. A preview calls `ensureMay`, so that a kind on never is refused there already. `passGate` refuses a change whose request has named no kind. A new kind is one entry in `kinds.ts` and its texts in `ui/strings.ts`; a risky one also needs an action in `Once` and its question in `ui/ask.ts`. A change that can be put back goes through `kept.ts`: `changeValue` for a setting or a file, `carryOut` in `mods.ts` for content. A new command also needs a line in the list in `web/build.ts`.
2. **The brain.** Add the tool to `TOOLS` in `crates/ai/src/tools.rs` and its work to `tools/`. MCP and the terminal both take it from there.
3. **The guides for the AI.** `crates/ai/skill/SKILL.md` and `crates/ai/src/instructions.md`, if the tool changes how to go about a problem.

The door stays as it is. An AI pays for every tool and every word of an answer, so an input for a tool that exists is better than a new tool.

## The installer

`crates/cli` builds one program per system that holds everything it places; the Windows program is x64 and has the hook for x64 and ARM64. A double-click opens its window; `modranth --help` lists commands and exit codes.

| Windows | Linux | macOS |
|---|---|---|
| `pdh.dll` in the app's folder | nothing in the app | the load command and a local signature in the app |
| our folder with the program | our folder with the program, the hook and, for an AppImage, its icon | our folder with the program, the hook and `stock`, the original app (about 112 MB) |
| our folder on the user's `PATH` | the link `~/.local/bin/modranth` | |
| entries in the Start menu and in Installed apps | menu entries for the app and for Modranth, one for `.mrpack` files, our icon, and lines in `mimeapps.list` where no other program opens links or `.mrpack` files | |

Our folder also holds `modranth.js`, the record `install.json`, and small files such as `preset` (the starting point, written once), `safe-start` and `no-auto-update`, and the folder `ai` once the MCP server was switched on, with the copies in `ai/kept`.

- **One engine.** The terminal and the window both call `engine.rs`; `commands.rs` and `update.rs` do the work. What differs per system is in `platform/`.
- **One plan.** `install`, `repair` and the state use the same list of parts, each to keep, place or replace. What it would change is what is broken.
- **Refusals.** It changes nothing while the app runs (the window and a terminal wait, a script gets exit code 5), when a file with the name of ours is not ours, or when the processor of the app does not fit. On Windows it also refuses to run as administrator (the window offers to start itself again through Explorer, without those rights) and while Smart App Control is on or in evaluation mode, on Linux and macOS as root, on macOS when the app is not signed by Modrinth, was never opened, or is in use by the Modranth of another user.
- **Files.** `files.rs` writes each file next to its place, forces it to the disk and then renames it, so a power cut leaves the old file or the new one. A file in use on Windows first gets a second name beside it, ending in `.modranth-old`, so its place is not left empty; where the disk knows no second names it is moved there, and the next install, update or repair moves it back before it cleans up.
- **One at a time.** Whoever changes the installation holds the file `lock` in our folder, from before the plan until the end or the way back, and then deletes it. A dry run and `status` take no lock and change nothing.
- **AppImages.** An AppImage tells its version only by running. One that is only found by name, neither recorded nor chosen, is shown without a version until the user asks for an install, an update or a repair. A dry run does not start it. As long as the file is the one recorded in `install.json` (same place on the disk, size and times), the version comes from there.
- **Libraries on Windows.** The first call in `main` limits the search to the system folder, because the program usually lies in Downloads. A library that pulls in others before `main`, such as `secur32.dll`, has to be delay-loaded in `build.rs`.
- **`uninstall`** removes all of it, itself included, but not the settings in the page. What works inside the app goes first, the ways to start Modranth go last, so it can be started again when something fails. A folder in the place of one of our files stays and is named. On macOS the original app comes back; the saved one is deleted only when Modrinth's own app stands in its place, otherwise it stays and its place is told.

### The window

`src/window` draws the window with [Slint](https://slint.dev) and needs no graphics driver. `mod.rs` decides what happens, `page.rs` what each state shows, `texts.rs` holds every word, and `ui/` the layout, the colors and the drawing of the app at the top.

The drawing shows what the picked starting point gives. The first page starts with the app as Modrinth ships it, and after 1.5 seconds everything the choice removes drops out.

`world.rs` plays the world behind it, 20 pictures a second. The letters of the sky are a recording of `docs/site/world/void.js`: `world/*.bin` holds the letter shapes, 256 color pairs, the first picture and then only the characters that change. The islands and the light of the crystals are pictures that glide on top. Nothing moves when the system asks for less motion, and in high contrast the world is left out.

Calls to the engine run on their own thread, and only one job at a time changes something. Closing the window cancels a job that still waits or downloads; any other job finishes first. A second start brings the open window to the front, where the system allows it.

## Updates

Four seconds after the page of the app is there, the loader asks our program for the newest version (`updater.ts`, job `update-look`). The program also reads `CHANGELOG.md` of that version from GitHub, because the page cannot reach GitHub, and answers with the parts that are newer than the installed version.

- **Automatic off, as after the first install:** a card says that there is a new version. "See what's new" shows the changes, "Update and restart" starts the job `update-install` and then restarts the app. "Later" is good for the day.
- **Automatic on:** the job `update-install` runs at once. Then a card counts down ten seconds before the restart, and "Later" stops it.
- The app is never restarted while a game runs, the app installs something or an AI works in it, and not when it was opened with a file or a link, because it would open that again. If this cannot be found out, there is no countdown, only the button.
- While Modranth has paused itself after bad starts, nothing installs or restarts by itself. In a start without Modranth, and while the app waits for your answer after its own update, the page does not look for updates.
- For one version the app restarts by itself only once. If the old version is still there after that, only the card asks.
- Before the restart the page reports a good start, so that a restart soon after the start is not counted as a bad one.

If automatic is on and the page does not ask, for example because Modranth has paused itself, the hook does it: once a day, 60 seconds after the app started, it starts `modranth self-update` from our folder, without a window. `update-look` sets the same date, so the two do not both work. If the app runs as administrator on Windows, `self-update` first starts itself again with the normal rights of the desktop, and it stops when that is not possible. The two jobs of the page do not: `update-look` leaves everything as it is, and `update-install` says that the app has to be started normally. The window and `modranth update` update on request.

All of them work the same way:

1. Ask GitHub for the newest version, without any identifier.
2. Download the program for this system, only over HTTPS and only from GitHub, and compare its SHA-256 with `SHA256SUMS` of the same release.
3. Start the new program, which places its own parts with the plan above. An automatic update does this while the app runs: the app keeps the old hook and script in memory, and the next start uses the new ones.

An update that breaks off is finished at the next start, or leaves the old version. Before the first change `last-update-check` gets the date 1970, and its old date only when everything is in place. While it has that date, the next start of the app and `modranth update` place all parts again.

**Trust.** Every release holds a file `SHA256SUMS` with one line per program: 64 lowercase hex digits, two spaces, the file name. The updater loads it from the release it takes the program from. Without the file, without the line or with another sum it changes nothing. This catches damaged and incomplete downloads. It is no protection against someone who controls the GitHub account, because both files come from there.

**What must stay.** An installed version calls the next one. So `install` without a terminal, `self-update-place`, `app-updated` on macOS and the names of the release files, `SHA256SUMS` and its format included, have to work the same in every future version. The same goes for `CHANGELOG.md` at the top of the repository, with one `## 1.2.3` for each version and `Released: 2027-01-31` below it.

## Building

`scripts/package-windows.ps1`, `scripts/package-linux.sh` and `scripts/package-macos.sh` build the release files. A plain `cargo build` gives a program with nothing in it to install. The scripts also collect the licence texts of everything in the program; `modranth licenses` shows them.

`docs/site/windows.ps1`, `linux.sh` and `mac.sh` are the install commands. Each loads the release file and `SHA256SUMS` from the newest release. `linux.sh` expects the program at the top of the `.tar.gz`, `mac.sh` expects `Modranth.app` at the top of `modranth-macos.zip`. Each is one block or one function, so a script that arrives incomplete does nothing.

## Known limits

- The Windows files are not signed, so Smart App Control would stop the app from starting with the DLL.
- On Linux a start from a terminal, or a double-click on the AppImage, bypasses the hook. Our menu entry replaces an `LD_PRELOAD` set for the session, for example by MangoHud.
- On macOS the app does not carry Modrinth's signature while Modranth is installed, so macOS may ask again for permissions it had. An app replaced by hand runs as shipped until `modranth repair`.
- With "Remove ads" off, the ad can cover part of the quick search and of the dependency graph: it is a separate window above the page.
- A hide rule without an anchor fails silently: when the app renames its target, the item shows again.
- A new version whose hook crashes the app at start cannot repair itself. Uninstall it, or install another version by hand.
