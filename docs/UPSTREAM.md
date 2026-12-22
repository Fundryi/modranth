# Upstream check

What changed upstream since our pins, and what that means for modranth. Run it only when the owner asks ("check upstream"). It is never scheduled or automated: no scheduled task, no CI workflow, no hook.

## Prerequisites

- Python 3.10 or later.
- GitHub CLI `gh`, logged in (`gh auth status`). The check only reads.
- For `tools/extract_assets.py`: `python -m pip install pefile brotli`.
- For unpacking a new Windows installer: 7-Zip (`7z` on `PATH`). It reads NSIS installers without running them.
- The vendor clones at the pinned commits (`vendor/modrinth-code`, `vendor/modrinth-extras`, see the pin table in `AGENTS.md`).

## Step 1: run the check

```text
python tools/upstream_check.py --out .local/upstream/<date>.md
```

Options: `--bundle <dir>` adds an anchor check against an extracted app bundle; `--source <dir>` points the source anchor check at another modrinth/code tree (default `vendor/modrinth-code`); `--base <sha>` compares modrinth/code from another commit than the pin. Exit code 0 means the check ran; findings are not errors. Exit code 2 means `gh` is missing or not logged in. A section that cannot be fetched says "Section failed" and the rest still runs.

What it reads: the pins from `AGENTS.md`, watch groups from `tools/upstream_watch.json`, anchors from `web/modules/*/manifest.json`, GitHub releases and the updater manifest `https://launcher-files.modrinth.com/updates.json`, and the compare API for both upstreams.

## Step 2: read the report

| Section | Shows | Means for us |
|---|---|---|
| App releases | Versions newer than the newest `verifiedOn`, from GitHub `v*` releases, plus the version the updater manifest serves | Users get that version within minutes of starting the app. Step 3a |
| modrinth/code since the base | Commit count and changed files per watch group | Files our hooks or modules rest on moved. These commits reach users with the next release. Step 3b |
| Anchors | Each anchor found or missing in the source tree and, with `--bundle`, in the shipped bundle | Missing in the bundle: that strategy is skipped on that app version, and a module with no strategy left stays off with a notice. Missing only in the source: it breaks with the next release. "Bundle only": not checked in the source, see the notes |
| modrinth-extras since the pin | Feature folders new, removed or changed, their commit subjects, new CHANGELOG lines, folders with no row in `docs/SCOPE.md` | Features we may port. Step 3c |
| Tauri pins | Tauri git rev, updater fork rev, wry and related crate versions, docs versus head | The hook and the IPC filter rest on their behaviour. Step 3d |
| Verdict | One line per watch group, anchors and pins, and a numbered "what to do next" | Start here |

Notes:

- The compare API lists at most 300 files. When the list is cut the report says so and fills the watch groups from per-path commit listings; those rows name a folder and its commit subjects instead of single files.
- A watch glob that matches no file in the vendor clone is printed as a warning. The file moved or was removed upstream: fix `tools/upstream_watch.json` and treat it as a changed file of that group.
- An anchor with `"bundleOnly": true` in its manifest is a string the build produces, so it exists in the shipped bundle and not in the source. The source column prints "bundle only: checked with --bundle"; only a `--bundle` run can tell whether it still matches.
- An anchor with `"chunk": "<name>"` is searched only in the lazily loaded file `<name>-<hash>.js` of the bundle; one without it only in the files `index.html` lists, the same as the loader does.
- Anchors are checked as plain strings, the same way the loader checks bundle text. `component` accepts any quote style, because the minifier writes `` __name:`x` ``. `media` also accepts the query built from a template with a numeric constant, because the app builds `(min-width: ${N}px)` at run time. `i18n`, `route` and `provide` are only checked as text here; the loader checks them for real at run time.

## Step 3: follow up per finding

### 3a. New app release

No emergency: on an app version, older or newer, where a module's anchors do not match, the loader leaves that module off, the app runs stock for that feature, the notice names the module, and the settings panel lists the failed anchor under "Details". When all anchors match, a newer version shows no notice. A failed anchor check is a to-do for the next bundle.

1. Get the official Windows installer, never install it on a real machine: download `Modrinth.App_<version>_x64-setup.exe` from the GitHub release of `modrinth/code` (tag `v<version>`), or `gh release download v<version> -R modrinth/code -p "*_x64-setup.exe" -D .local/upstream/<version>`.
2. Check the signature before using it: `Get-AuthenticodeSignature <file>` must show `Valid`, signer `Rinth, Inc.`, issued by a DigiCert code-signing CA. Anything else: stop.
3. Unpack without running: `7z x <file> -o.local/upstream/<version>/setup`. The app is `Modrinth App.exe` inside.
4. Extract the UI: `python tools/extract_assets.py ".local/upstream/<version>/setup/Modrinth App.exe" .local/upstream/<version>/assets --table .local/upstream/<version>/asset-table.json`. It fails with "Asset table not found" when Tauri changed how assets are embedded; then the bundle-text anchor check and report 06 need a new look.
5. Re-run the check with `--bundle .local/upstream/<version>/assets`.
6. Repeat the VM tests of `docs/DESIGN.md` "Tests" that an update can invalidate: T1, T2 (DLL import and start routes), T3 (update with our DLL present, using the previous version as start), T4 (WebView2 hook point), T8 (origin and storage), T9 to T11 (Vue capture and pin), T12 (IPC filter), T14 (CSP), T15 to T18 (query cache, upsell links, media shim, Tally). On macOS and Linux add T20 to T24 when those builds exist.
7. When every module's anchors pass and the tests hold, add the version to each module's `verifiedOn`.

### 3b. A watched file changed

1. Read the diff: `gh api repos/modrinth/code/compare/<pin>...<head> --jq '.files[] | select(.filename=="<path>") | .patch'`. When the compare list was cut, read the commits the report names: `gh api repos/modrinth/code/commits/<sha>`.
2. Find what rests on it: the group's "affects" line in `tools/upstream_watch.json` names the DESIGN section and recon report.
3. Module change: update that module's anchors and, if the control point is gone, its strategy; bump `verifiedOn` only after a run on the new version. Hook change: re-read the matching DESIGN hook section and mark the T tests to repeat.
4. A new upstream file that a module now rests on gets a glob in `tools/upstream_watch.json`.

### 3c. modrinth-extras added or changed a feature

1. Add or update the row in `docs/SCOPE.md` (extension feature table) with a verdict: phase, cost, third-party host, source id.
2. Port work goes into `web/modules/<id>/` (phase P7 when it needs a third-party host), with a `NOTICE` entry for every derived file (DESIGN, "Licence and reuse").

### 3d. Tauri or updater pin moved

Re-read, at the new revisions, the files the recon claims rest on:

- `crates/tauri/scripts/ipc-protocol.js` and `crates/tauri/scripts/core.js`: IPC through global `fetch`, `Tauri-Response: ok`, the postMessage fallback and its warning text (DESIGN "The IPC filter", rows K50, H8).
- `crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi`: update mode, no uninstaller run, no wildcard delete, relaunch (row H1).
- `crates/tauri/src/process.rs` and `crates/tauri-runtime-wry/src/lib.rs`: restart environment, devtools, web context (rows H7, H16, D21).
- `plugins/updater/src/updater.rs` and `plugins/updater/src/config.rs` in `modrinth/plugins-workspace`: Windows install, AppImage replace, macOS bundle swap, NSIS arguments (rows H3, H4).

Fetch a file at a revision: `gh api "repos/tauri-apps/tauri/contents/<path>?ref=<rev>" -H "Accept: application/vnd.github.raw"`, and the same with `repos/modrinth/plugins-workspace` for the updater. Update `docs/recon/08-start-hook.md` and the source rows when a claim changed.

## Step 4: move the pins

Only together with the work that relies on the newer upstream, in the same commit.

```text
git -C vendor/modrinth-code fetch --depth 1 origin <sha>
git -C vendor/modrinth-code checkout --detach FETCH_HEAD
git -C vendor/modrinth-extras fetch --depth 1 origin <sha>
git -C vendor/modrinth-extras checkout --detach FETCH_HEAD
```

Then update the commit and date in the "Upstream pins" table of `AGENTS.md`. Re-run the check: it should report no change since the new pin.

## Step 5: report to the owner

Fixed shape, short:

```text
Versions: app <newest> (verified <x>), modrinth/code <n> commits, extras <n> commits, Tauri pins same|moved
Changed: <watch groups that changed, one line each>
Broke: <anchors missing, strategies skipped, by module>
New and worth porting: <extras features, with a one-line verdict>
Done: <what was updated, or "nothing, report only">
```

Then add a row to the table below.

## Tests

`python -m unittest discover -s tools` runs the small test file for pin-table, compare and anchor matching.

## Last check

| Date | App version | modrinth/code | modrinth-extras | Result |
|---|---|---|---|---|
| 2026-12-21 | 0.25.0 | `1fad8eee` (head, no change) | `1d4b0994`, head `b6e22257` | No app release, no watched change, all anchors found in source and 0.25.0 bundle; extras: 4 commits, `quick-actions` download button uses search filters |
