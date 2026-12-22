# modranth

Modular patcher for the installed Modrinth App (the Tauri desktop app from `modrinth/code`). It adds optional features to the app a user already has, and re-applies them after the app updates itself. Targets every platform the Modrinth App ships for: Windows, macOS, Linux.

Status: Windows and Linux builds work, macOS is planned, no public release yet. Read `docs/SCOPE.md`, `docs/DESIGN.md` and `docs/PLAN.md` before any work; the findings behind them are in `docs/recon/`.

## Layout

| Path | Content | In Git |
|---|---|---|
| `docs/recon/` | Research reports and the source register `SOURCES.md` | Yes |
| `docs/` | Scope, design and plan documents | Yes |
| `crates/` | Rust: installer CLI and the hook per platform | Yes |
| `web/` | The script loaded into the app: loader and modules | Yes |
| `scripts/`, `tools/` | Packaging, upstream check, asset extraction | Yes |
| `vendor/` | Local clones of upstream repos, read-only reference | Never |
| `.local/` | Machine-specific notes, state, analysis of a local install, scratch | Never |

## This repo will be public

Treat every tracked file as published.

- No real names, private emails, hostnames, IPs, usernames, account names, tokens or machine-specific paths in tracked files. Write install locations as platform variables (`%LOCALAPPDATA%`, `~/Library`, `~/.local/share`).
- Anything measured on a real machine (paths, logs, dumps, window state, databases) stays in `.local/`. Before a finding moves into `docs/`, rewrite it with generic paths and invented values.
- Commit our own work only. Never commit upstream source, upstream binaries, extracted app assets or third-party packages. Reference them by repo and commit in the pin table below.
- Never commit Modrinth branding assets (logos, icons, wordmark).
- Before every commit, read `git status` and `git diff --cached` for the points above.
- Commit author is the GitHub noreply address. No AI attribution in commits, code or docs.
- Never open issues, pull requests or comments on upstream repos.

## Upstream pins

| Upstream | Local path | Commit | Date |
|---|---|---|---|
| `modrinth/code` | `vendor/modrinth-code` | `1fad8eee0be88505f431da6b37ae1d5e187e521b` | 2026-12-21 |
| `creeperkatze/modrinth-extras` | `vendor/modrinth-extras` | `1d4b0994f447d6869043612e96382e6cb8eaca08` | 2026-12-19 |

Update a pin in the same commit as the work that relies on the newer upstream.

## Upstream check

- It runs only when the owner asks ("check upstream").
- Follow `docs/UPSTREAM.md`.
- Never schedule or automate it: no scheduled task, CI workflow or hook.

## Research

Every claim a decision rests on has a row in `docs/recon/SOURCES.md` (id, title and URL, kind, grade, source date, date checked, what it supports, status). Reports cite the row id next to the claim. A source that turns out wrong stays in the register, marked wrong.

## Code

- No code comments, except one line where removing it would let someone break something critical that no name or test can express.
- A patch must fail closed: when its anchor in the app is missing or changed, it skips itself and reports that, and the app keeps running unpatched for that feature.
- Every patch is independent: its own on/off switch, its own anchors, no shared state with another patch.
- No resident process: no service, scheduled task, login item, file watcher or tray helper. Our code runs inside the app's own process, or as a short-lived process when the user starts the app or when an update is installed.
- After the app updates itself, the next start detects that the copy is unpatched or changed and re-applies, automatically or after asking, as the user set it. This holds for every start route: shortcut, `modrinth://` link, `.mrpack` file, the updater's relaunch.
- Modifying the app's own program files is allowed. The user can always return to the stock app.
- The patcher never modifies user data of the Modrinth App: profiles, worlds, accounts, the database, files in the app data folder, and the app's own `localStorage` keys and feature flags. Our own settings live in the webview's `localStorage` under the `modranth:` prefix.
- Removing something also removes the space it took: no empty slot, gap, placeholder, leftover padding, divider or fade, and no flicker where it appears first and vanishes after. The surrounding layout must look as if the element never existed; where the app has its own layout for that case (a Modrinth+ account sees no ads), that layout is the target. A strategy that cannot reach this is not a complete result and is not used.
- Promotion modules change local display only. They never fake an account state and never call anything that writes to Modrinth's servers.
- Prefer a real run over test code. Add a test only for anchor matching and for parsing of formats owned by upstream.
