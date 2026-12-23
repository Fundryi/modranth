# Contributing

Everything you need is in this repository. Fork it, change something, open a pull request.

Found a bug or have an idea? [Open an issue](https://github.com/Fundryi/modranth/issues/new/choose). Please report security problems [privately](https://github.com/Fundryi/modranth/security/advisories/new).

## What is where

| Folder | What is in it |
|---|---|
| `web/modules/` | One folder per feature. Most changes happen here. |
| `web/loader/` | Starts the modules, checks the app, shows the panel |
| `crates/cli/` | The program people download: menu, install, update, repair, uninstall |
| `crates/hook-windows/`, `crates/hook-linux/` | The small library that loads the script into the app |
| `crates/hook-core/` | What both hooks share |
| `scripts/` | Building the program |
| `docs/` | How it works inside, and the pictures of the readme |

Building creates three more folders. Git ignores them, and you can delete them at any time:

| Folder | What is in it |
|---|---|
| `release/` | The finished program |
| `target/` | Rust's build cache |
| `web/node_modules/`, `web/dist/` | npm packages and the built script |

## What you need

- [Rust](https://rustup.rs), stable, 1.88 or newer
- [Node.js](https://nodejs.org), the current LTS version
- Windows: the C++ build tools and the Windows SDK of Visual Studio, and PowerShell 7
- Linux: `gcc`

## Change a feature

You don't need Rust for this, only an installed modranth and Node.js.

```sh
cd web
npm ci
npm run build
```

Copy `web/dist/modranth.js` over the installed one and restart the app:

- Windows: `%LOCALAPPDATA%\modranth\modranth.js`
- Linux: `~/.local/share/modranth/modranth.js`

`modranth repair` puts the released file back.

A new feature is a new folder in `web/modules/` plus a line in `web/loader/src/modules.ts`. [docs/DESIGN.md](docs/DESIGN.md#modules) explains the manifest and has an example, and also shows [how to fix a module after an app update](docs/DESIGN.md#fixing-a-module-after-an-app-update).

## Build the program

```powershell
scripts/package-windows.ps1
```

```sh
scripts/package-linux.sh
```

On Linux the first run loads zig and cargo-zigbuild into `target/`, so that the program also starts on older systems.

The program is then in `release/`.

## Before you open a pull request

```sh
npm run check --prefix web
npm test --prefix web
cargo fmt --check
```

GitHub runs the same checks on every pull request and builds the program for Windows and Linux, so you can download and try it from there.

A few rules keep modranth safe to use:

- A module that does not find what it needs in the app switches itself off. The app must keep working.
- Every module has its own switch and does not depend on another module.
- What we hide leaves no gap and does not flicker.
- Nothing changes the app's data, fakes an account state or runs in the background.
- No files, logos or code of the Modrinth App in this repository.
