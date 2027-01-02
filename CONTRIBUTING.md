# Contributing

Everything you need is in this repository. Fork it, change something, open a pull request.

Found a bug or have an idea? [Open an issue](https://github.com/Fundryi/modranth/issues/new/choose). Please report security problems [privately](https://github.com/Fundryi/modranth/security/advisories/new).

## What is where

| Folder | What is in it |
|---|---|
| `web/modules/own/` | Features written for Modranth, one folder each |
| `web/modules/extras/` | Features taken over from [modrinth-extras](https://github.com/creeperkatze/modrinth-extras), one folder each |
| `web/modules/shared/` | Small helpers for both |
| `web/locales/` | The texts, one file per language |
| `web/loader/` | Starts the modules, checks the app, draws the Modranth page |
| `web/ai/` | The MCP server in the app: answers an AI program and asks the user first |
| `crates/ai/` | The MCP server outside the app: the tools an AI program sees |
| `crates/crash/` | The crash reader, used by the MCP server and by the feature `crash-reason` |
| `crates/cli/` | The program people download: its window, install, update, repair, uninstall |
| `crates/hook-windows/`, `hook-linux/`, `hook-macos/` | The small library that loads the script into the app |
| `crates/hook-core/` | What the three libraries share |
| `scripts/` | Building the program |
| `docs/` | [How it works inside](docs/DESIGN.md), [every feature](docs/FEATURES.md), [the page for AI programs](docs/AI.md), and the pictures of the readme |
| `docs/site/` | [The website](https://modranth.fundryi.de/), plain HTML, CSS and JavaScript |

Building creates more folders: `release/` with the finished program, and `target/`, `web/node_modules/` and `web/dist/`. Git ignores them, and you can delete them at any time.

## Translate

You don't have to program for this. Every language is one file in [`web/locales`](web/locales), named the way the Modrinth App names it: `de-DE.json`, `fr-FR.json`, `pt-BR.json`. Modranth uses the language you picked in the app. What is not translated stays English.

1. Is there a file for your language? Open it on GitHub and click the pencil. If not, copy everything from [`en-US.json`](web/locales/en-US.json) and make a new file with it. GitHub does the fork for you.
2. Translate the text on the right side of each line. The left side stays as it is.
3. Leave out what you are not sure about. A line that is missing is shown in English, so half a translation is fine too.
4. Open a pull request. You can do all of it in the browser.

Parts in `{ }` are filled in by Modranth. Keep their names, you can put them anywhere in the sentence:

```json
"mod-notes.writeOn": "Schreib eine Notiz zu {title}",
"update-history.updated": "{count, plural, one {# Projekt} other {# Projekte}} aktualisiert"
```

`#` is the number. If your language has more forms than one and other, add them (`few`, `many`), and always keep `other`. Don't change the names of mods, "Modranth" and "Modrinth", and keep a button about as short as the English one.

`en-US.json` is made by the build from the texts in the code. To change an English text, change it there.

To see your translation in the app, [build the script](#change-a-feature). `npm run build` also says how much is translated and which line has a mistake.

## Change a feature

You don't need Rust for this, only an installed Modranth and [Node.js](https://nodejs.org), the current LTS version.

```sh
cd web
npm ci
npm run build
```

Copy `web/dist/modranth.js` over the installed one and restart the app:

- Windows: `%LOCALAPPDATA%\modranth\modranth.js`
- Linux: `~/.local/share/modranth/modranth.js`
- macOS: `~/Library/Application Support/modranth/modranth.js`

> [!IMPORTANT]
> The app only loads your file when `version` in `web/package.json` is the version you have installed. Otherwise it starts without Modranth, and `hook.log` in the same folder says "it belongs to another version". You see your version on the Modranth page, in "Overview". If they differ, switch to the tag of your version (for example `git switch --detach v1.0.0`), or [build the program](#build-the-program) and install that.

`modranth repair` puts the released file back.

Some features let the program do a part of the work (`programJobs` in their `manifest.json`). If you change that part, [build the program](#build-the-program) and install it.

If a feature broke after an app update, [these steps](docs/DESIGN.md#fixing-a-module-after-an-app-update) lead to the cause.

## Add a feature

1. Make a folder `web/modules/own/<id>/`. `web/modules/own/news` is a small one to start from.
2. `manifest.json` says what the feature needs from the app and which commands it may send, `about.json` what the Modranth page says about it. `short` in there is the name in the list on the left, so keep it to two or three words.
3. `index.ts` has the code.
4. Add the imports and one line to `web/loader/src/modules.ts`, and the id to a group in the list `ORDER` in the same file.
5. `preview.svg` shows the feature, with it and without it. Draw everything yourself. You can leave the picture for last: without it the page shows none.

**Taking something over from modrinth-extras?** Then the folder is `web/modules/extras/<id>/`, and every file with code from there gets an entry in [NOTICE](NOTICE): our file, the file it comes from, the date and what you changed. Helpers taken over from there go into `web/modules/extras/shared/`.

`own` and `extras` never import from each other. What both need goes into `web/modules/shared/`, written by us. `npm run build` checks all this and tells you what is wrong or missing. [docs/DESIGN.md](docs/DESIGN.md#modules) explains every field and the rules for the picture, and has an example.

## Work on the MCP server

[The design document](docs/DESIGN.md#the-mcp-server) shows how its parts talk to each other. To try it, you don't need an AI:

1. In the Modrinth App, open the Modranth page and switch on **Turn on the MCP server**.
2. Ask in a terminal what an AI would ask. The answers are JSON:

   ```sh
   modranth ai
   modranth ai list_instances
   modranth ai diagnose_crash --help
   modranth ai diagnose_crash instance="My instance"
   ```

3. Try changes in an instance you can lose. Most changes only say what they would do until you add `apply=true`. The description of `apply` in `modranth ai <tool> --help` names what waits for it. Everything else happens at once, after the question in the app.

If you changed `web/ai`, build and copy the script [as for a feature](#change-a-feature). If you changed `crates/ai`, write `cargo run -p modranth-cli -- ai` instead of `modranth ai`.

### Add a cause of a crash

The crash reader looks for known lines in the logs. They are in JSON files, so you don't need to know Rust, only to have it installed. [The guide next to them](crates/crash/src/patterns/README.md) explains every field.

1. Add an entry to the file it belongs to in `crates/crash/src/patterns/`.
2. Run `cargo test -p modranth-crash`. It says when something in the entry does not fit.
3. Try it with a real crash, and paste the lines it is made for into the pull request. Take names, login data and IP addresses out first.

## Build the program

You need [Rust](https://rustup.rs) (stable, 1.96 or newer), [Node.js](https://nodejs.org) and the tools of your system. The first build takes a few minutes.

**Windows.** PowerShell 7 and the [Visual Studio Build Tools](https://visualstudio.microsoft.com/downloads/) with "Desktop development with C++", which includes the Windows SDK. Under "Individual components", also tick "MSVC Build Tools for ARM64/ARM64EC (Latest)": one program serves both kinds of PC. You don't need an ARM PC.

```powershell
scripts/package-windows.ps1
```

**Linux.** An x64 system with `gcc`, `curl` and `python3`. The first run loads zig and cargo-zigbuild into `~/.cache/modranth-build`, so that the program also starts on older systems. In WSL, install Node.js inside Linux; the one from Windows does not work there.

```sh
scripts/package-linux.sh
```

For ARM, on the same x64 system:

```sh
rustup target add aarch64-unknown-linux-gnu
MODRANTH_ARCH=arm64 scripts/package-linux.sh
```

**macOS.** A Mac with Xcode's command line tools (`xcode-select --install`). The program works on Intel and Apple chips.

```sh
scripts/package-macos.sh
```

The program is then in `release/`. Start it like a downloaded one: it installs your build over the Modranth you have, unless that one is newer.

### Look at the installer window

A test build shows every state of the window without touching your computer. In PowerShell:

```powershell
$env:MODRANTH_TEST_RELEASES = 'test'
cargo run -p modranth-cli -- window absent
Remove-Item Env:MODRANTH_TEST_RELEASES
```

On Linux and macOS: `MODRANTH_TEST_RELEASES=test cargo run -p modranth-cli -- window absent`. Other states are `good`, `older`, `update` and `off`; the full list is in `crates/cli/src/window/fake.rs`.

## Before you open a pull request

```sh
npm run check --prefix web
npm test --prefix web
cargo fmt --check
cargo test -p modranth-cli
cargo test -p modranth-ai -p modranth-crash -p hook-core
python scripts/check-private.py
```

The tests work in temporary folders of their own. They open no window and do not touch your Modrinth App or your Modranth.

`check-private.py` looks for paths, mail addresses and keys that should not become public. On Linux and macOS the command may be `python3`.

Try your change in the real app, with the feature on and off, and say in the pull request what you clicked. If one can see it, add a picture from before and after. If you took code from another project, add it to [NOTICE](NOTICE).

GitHub only publishes the website and looks once a day for a new Modrinth App or modrinth-extras. We run the same checks and `cargo clippy` on our own computers before we merge, and build the program there.

A few rules keep Modranth safe to use:

- A module that does not find what it needs in the app switches itself off. The app must keep working.
- Every module has its own switch and does not depend on another module.
- What we hide leaves no gap and does not flicker.
- A feature that changes mods or files of an instance does nothing while the crash finder searches, and while the game runs only what the app itself allows then. It never loses what was there before.
- Nothing changes the app's data without a click, fakes an account state or stays running in the background. The MCP server needs a yes to its question in the app instead of a click, unless the user chose to skip the question. [Some actions](docs/DESIGN.md#what-is-refused-and-where) ask every time.
- No files, logos or code of the Modrinth App in this repository.
