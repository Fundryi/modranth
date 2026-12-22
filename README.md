# modranth

Optional patches for the [Modrinth App](https://github.com/modrinth/code) you already have installed. They stay in place when the app updates itself, and you can go back to the stock app at any time.

Not affiliated with or endorsed by Modrinth.

## What it does

**Hides, on by default:** ads and ad consent prompts, Modrinth+ upgrade links, Hosting promotion if you have no server, surveys and campaign banners. Hiding the news cards is possible too, but off by default.

**Adds, all twelve off by default:** themes and accent colour, gallery image behind the project header, dependency list and graph, quick search (Ctrl+K), notifications inbox, project page cards, release activity, compare and decompile links, follow and save from the browse page, card order, translated descriptions, snowfall.

Every module has its own switch in the app: open the modranth button above the settings gear. If an app update breaks a module, it switches itself off and says so.

## Platforms

| Platform | State |
|---|---|
| Windows 11, x64 | Tested |
| Linux, x64 (AppImage, deb) | Tested |
| macOS | Planned |

All tests ran without a Modrinth account, so the parts that need one (notifications, following and saving projects, Hosting for server owners) are untested. Translation needs a web view that offers it; it was not available on the tested systems.

There is no release to download yet. To try it, build the folder yourself: `scripts/package-windows.ps1` on Windows (PowerShell 7), `scripts/package-linux.sh` on Linux. It ends up in `release/`.

You need the current stable Rust (1.88 or newer), the current LTS version of Node.js with npm, and on Linux also a C compiler (`gcc`). The packages of a Linux distribution can be too old; use [rustup](https://rustup.rs) and [nodejs.org](https://nodejs.org) then.

## Install on Windows

1. Close the Modrinth App.
2. Open a terminal in the modranth folder and run `.\modranth.exe install`.
3. Start the Modrinth App as usual.

To update modranth, run the same command from the newer folder. Keep the folder: you need `modranth.exe` to remove it again.

The files are not signed. With Smart App Control on, Windows would refuse to start the app with them, so `install` stops and says so.

If the app does not start properly, run `.\modranth.exe safe-start on` and start it again without patches.

## Remove on Windows

Close the app and run `.\modranth.exe uninstall`. The app is stock again; none of its own files were changed.

To delete the modranth settings too:

1. Run `.\modranth.exe uninstall --forget-settings`.
2. Start the app once and close it.
3. Run `.\modranth.exe uninstall`.

If you uninstall the Modrinth App first, run `.\modranth.exe uninstall` afterwards. It removes the one file left in the app's folder.

## Install on Linux

1. Close the Modrinth App.
2. Open a terminal in the modranth folder and run `./modranth install`, without sudo.
3. Start the Modrinth App from the menu.

If the app is not found, name its file: `./modranth install --app ~/Applications/Modrinth.AppImage`.

To update modranth, run the same command from the newer folder. Run it again too after you move or rename the AppImage.

The patches are there when you start the app from the menu, by a `modrinth://` link or by a `.mrpack` file, as long as no other program is set to open those. A start from a terminal or a double-click on the AppImage runs the stock app. It needs glibc 2.34 or newer.

If the app does not start properly, run `./modranth safe-start on` and start it again without patches.

## Remove on Linux

Close the app and run `./modranth uninstall`. The app is stock again; none of its own files were changed.

To delete the modranth settings too:

1. Run `./modranth uninstall --forget-settings`.
2. Start the app once from the menu and close it.
3. Run `./modranth uninstall`.

## Documents

- [Scope](docs/SCOPE.md): what is in and out, every feature
- [Design](docs/DESIGN.md): how it works, tests and results
- [Plan](docs/PLAN.md): what is done and what is open
- [Upstream check](docs/UPSTREAM.md)
- [Research](docs/recon/)

## License

AGPL-3.0-or-later. Parts are derived from [modrinth-extras](https://github.com/creeperkatze/modrinth-extras).
