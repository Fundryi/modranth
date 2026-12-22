# modranth

Optional patches for the [Modrinth App](https://github.com/modrinth/code) you already have installed. They stay in place when the app updates itself, and you can go back to the stock app at any time.

Not affiliated with or endorsed by Modrinth.

## What it does

**Hides, on by default:** ads and ad consent prompts, Modrinth+ upgrade links, Modrinth Hosting (an option keeps it for your own servers), surveys and campaign banners. Hiding the news cards is possible too, but off by default.

**Adds, all twelve off by default:** themes and accent color, gallery image behind the project header, dependency list and graph, quick search (Ctrl+K), notifications inbox, project page cards, release activity, compare and decompile links, follow and save from the browse page, card order, translated descriptions, snowfall.

Every module has its own switch in the app: open the modranth button above the settings gear. If an app update breaks a module, it switches itself off and says so.

## Platforms

| Platform | State |
|---|---|
| Windows 11, x64 | Tested |
| Linux, x64 (AppImage, deb) | Tested |
| macOS | Planned |

All tests ran without a Modrinth account, so the parts that need one (notifications, following and saving projects, the option that keeps Hosting for your own servers) are untested. Translation needs a web view that offers it; it was not available on the tested systems.

There is no release to download yet; the links below work from the first one on.

## Install

**Windows**

1. Download [modranth-windows-x64.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows-x64.exe).
2. Double-click it, type `1` and press Enter. If the Modrinth App is open, close it when modranth asks you to.
3. Start the Modrinth App as usual. You can delete the downloaded file.

The program is not signed, so Windows may show "Windows protected your PC". Click "More info", then "Run anyway". With Smart App Control on, Windows would refuse to start the app with modranth in it, so modranth stops and says so.

Or in a terminal:

```powershell
irm https://github.com/Fundryi/modranth/releases/latest/download/install.ps1 | iex
```

**Linux**

1. Close the Modrinth App.
2. Open a terminal, paste this line and press Enter, without sudo:

   ```sh
   curl -fsSL https://github.com/Fundryi/modranth/releases/latest/download/install.sh | sh
   ```

3. Start the Modrinth App from the menu.

A start from the menu, by a `modrinth://` link or by a `.mrpack` file has the patches, as long as no other program is set to open those. A start from a terminal or a double-click on the AppImage runs the stock app. It needs glibc 2.34 or newer. You can also download [modranth-linux-x64](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64), make it executable and run it in a terminal.

## Update, repair, uninstall

Open a new terminal (on Windows: Start menu, type "Terminal"), type `modranth` and press Enter. If Linux does not know the command yet, log out and in again once. The menu has it all:

- **Check for updates** asks GitHub for a newer version and installs it. modranth never checks on its own.
- **Repair** puts missing or damaged parts back. Your settings stay.
- **Uninstall** removes modranth; the Modrinth App is stock again. On Windows it is also in Settings, Installed apps. Your modranth settings stay in the app and do nothing.
- **Start the app without modranth** helps when the app does not start properly.

The same as commands: `modranth update`, `repair`, `uninstall`, `safe-start on`. `modranth --help` lists all of them. If the app is not found, name its place once: `modranth install --app <path>`. On Linux, run `modranth repair` after you moved or renamed the AppImage.

## Build it yourself

`scripts/package-windows.ps1` on Windows (PowerShell 7) and `scripts/package-linux.sh` on Linux write the program into `release/<version>/`.

You need the current stable Rust (1.88 or newer), the current LTS version of Node.js with npm, on Windows the C++ build tools and the Windows SDK of Visual Studio, and on Linux a C compiler (`gcc`). The packages of a Linux distribution can be too old; use [rustup](https://rustup.rs) and [nodejs.org](https://nodejs.org) then.

How it works: [docs/DESIGN.md](docs/DESIGN.md)

## License

AGPL-3.0-or-later. Parts are derived from [modrinth-extras](https://github.com/creeperkatze/modrinth-extras).
