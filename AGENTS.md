# Modranth

Optional modules for the installed Modrinth App (the Tauri desktop app from `modrinth/code`). They stay in place when the app updates itself. It runs on Windows and Linux (x64 and ARM) and on macOS (Intel and Apple chip).

## Layout

| Path | Content |
|---|---|
| `crates/` | Rust: the installer, the hook per platform and `ai/`, the tools of the MCP server with the crash reader |
| `web/` | The script loaded into the app: `loader/` (with the pictures of the starting points in `loader/pictures/`), `locales/` (the texts, one file per language) and `modules/`: `own/` (written by us), `extras/` (ported from `modrinth-extras`), `shared/` (our helpers for both), and `ai/`, the part of the MCP server that works in the page |
| `scripts/` | Building the program |
| `docs/` | How it works (`DESIGN.md`), the pictures of the readme (`images/`) and the website (`site/`) |
| `.github/` | Issue forms, security policy, the pull request template and two workflows: one puts `docs/site/` online, one looks once a day for a new Modrinth App or modrinth-extras and opens an issue. Every check and build runs locally |

Not in Git: `release/` (only the finished programs, one file per system and processor, always the newest version), `target/`, `web/dist/` and `web/node_modules/` (made by building, can be deleted at any time), `.local/` (private notes and test material). Create no other folder at the top level.

## What belongs in this repository

Only what someone needs to use, build or change Modranth: source, build scripts, README, contributor guide, design, issue forms, checks, pictures of the readme, the website, licence texts. Research, plans, test records, prototypes, maintenance tools and notes stay local in `.local/`, which is never committed.

Treat every tracked file as published.

- No real names, private emails, hostnames, IPs, usernames, account names, tokens or machine-specific paths. Write install locations as platform variables (`%LOCALAPPDATA%`, `~/.local/share`).
- Never commit upstream source or binaries, extracted app assets, third-party packages, or Modrinth logos, icons and wordmarks.
- Before every commit, read `git status` and `git diff --cached` for the points above.
- Commit author is the GitHub noreply address.
- Never open issues, pull requests or comments on upstream repositories.

## Code

- No code comments, except one line where removing it would let someone break something critical that no name or test can express.
- A module must fail closed: when its anchor in the app is missing or changed, it skips itself and reports that, and the app keeps running as shipped for that feature.
- Every module is independent: its own on/off switch, its own anchors, no shared state with another module, except the queue in `web/modules/shared/add.ts` that keeps two features from adding to the same instance at once, and `web/modules/shared/filters.ts`, where features put their entries into the filter menu of the content list and take only their own away again. `web/modules/shared/notes.ts` holds the form of the user's notes for `mod-notes` and `web/ai`.
- A feature of our own goes into `web/modules/own/<id>`, a port from `modrinth-extras` into `web/modules/extras/<id>` with its lines in `NOTICE`. The two never import from each other; the build stops when they do.
- The MCP server is not a module. It is off by default, only the user switches it on, in the app, and while it is off there is no pipe, socket or thread for it. No module imports from `web/ai`, and `web/ai` imports only from `web/modules/shared` and the loader; the only state it shares is the queue in `add.ts`, the stored search of the crash finder, so that the two never search in one instance at once, and the user's notes of `mod-notes`, through `web/modules/shared/notes.ts`. Every command it may send to the app is in `web/ai/commands.ts` and in the list in `web/build.ts`. Every kind of thing an AI can do is one row in `web/ai/kinds.ts`, and the user sets each to always allow, ask or never. Ask is the default, except for a kind the table switches off at first. A damaged value counts as the default. What is set to never is refused on every way. The kinds marked risky there have a question of their own in the app every time, unless the user himself always allows that kind or skips all questions. Login keys of an account never leave the page. Two things the program does itself, because the app has no command for them: after the yes it copies a zip it has checked into the instance, where the app unpacks it, and on Linux it rewrites the start line of a shortcut it has just had made, so that the app starts with Modranth. Files that get overwritten are moved aside inside the instance first, so that they can be put back. Our folders in an instance are `.modranth-unpack-…` while a zip is unpacked, `.modranth-kept` with the old files, and `backups/.modranth-packs` with removed and replaced data packs, the last two only until nothing in them can be put back any more.
- No resident process: no service, scheduled task, login item, file watcher or tray helper. Our code runs inside the app's own process, or as a short-lived process when the user starts the app or when an update is installed. One exception: `modranth mcp` lives as long as the AI program that started it.
- After the app updates itself, the next start detects that the copy is unpatched or changed and re-applies, automatically or after asking, as the user set it. This holds for every start route: shortcut, `modrinth://` link, `.mrpack` file, the updater's relaunch.
- Modifying the app's own program files is allowed. The user can always return to the stock app.
- The patcher never modifies user data of the Modrinth App: profiles, worlds, accounts, the database, files in the app data folder, and the app's own `localStorage` keys and feature flags. One exception: after a click of the user a module may make that change through the app itself, with the app's own function on the page (`version-check` turns mods on after an update, `update-history` brings old versions back, `mod-problems`, `libraries` and `crash-finder` turn mods off and on or remove them, `unfreeze` takes the lock off) or with a command named in `appCommands` of its manifest (`add-collection` and `compare-instances` add projects, `discover-installed` turns mods on, off or removes them, `library-cards` marks an instance as a favorite). A module that adds several projects stops when the game starts or the user leaves. A second exception is the MCP server: it starts the game, makes, changes and deletes instances, their content, config files, worlds and server lists, and changes the settings of the app, accounts, collections and skins, through the app, after the user said yes in the app, for one instance or for new ones, or without asking when the user always allows that kind of thing or skips the questions. Before each change it keeps what was there, so that content, settings, server lists and config files can be put back. Our own settings live in the webview's `localStorage` under the `modranth:` prefix; what the hook or the installer has to know is a file in Modranth's own folder.
- Removing something also removes the space it took: no empty slot, gap, placeholder, leftover padding, divider or fade, and no flicker where it appears first and vanishes after. The surrounding layout must look as if the element never existed; where the app has its own layout for that case (a Modrinth+ account sees no ads), that layout is the target. A strategy that cannot reach this is not a complete result and is not used.
- Promotion modules change local display only. They never fake an account state and never call anything that writes to Modrinth's servers.
- Quick tests cover the installer and every button of its window; keep them green. Elsewhere add a test only for anchor matching and for parsing of formats owned by upstream, which includes the logs the crash reader in `crates/ai` reads.
- A real run still decides if something works. No test that copies the code or only records its output.
