# modranth

Removes the ads from the [Modrinth App](https://github.com/modrinth/code) you already have installed, and can add new features to it. It stays when the app updates itself, and you can go back to the original app at any time.

Not affiliated with or endorsed by Modrinth.

**Download:** [Windows](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows-x64.exe) · [Linux](#linux) · [all versions](https://github.com/Fundryi/modranth/releases)

## What it does

modranth is made of modules. Each has its own switch in the app: click the modranth button above the settings gear.

**Removed from the start:** ads and ad consent questions, Modrinth+ upgrade links, Modrinth Hosting (Modrinth's paid servers), surveys and campaign banners. If you rent a server there, switch on "Keep Hosting for my own servers". The news cards can be hidden too.

**Twelve extras, off until you switch them on:** themes and accent color, gallery image behind the project header, dependency list and graph, quick search (Ctrl+K), notifications inbox, project page cards, release activity, compare and decompile links, follow and save from the browse page, card order, translated descriptions, snowfall.

## Install

### Windows

1. Download [modranth-windows-x64.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows-x64.exe).
2. Double-click it, type `1` and press Enter. If the Modrinth App is open, close it when modranth asks you to.
3. Start the Modrinth App as usual. You can delete the downloaded file.

The program is not signed, so Windows may show "Windows protected your PC". Click "More info", then "Run anyway". Or paste this line into a terminal, which avoids the message:

```powershell
irm https://github.com/Fundryi/modranth/releases/latest/download/install.ps1 | iex
```

If Smart App Control is on or in evaluation mode, modranth does not install: Windows would refuse to start the app with it.

### Linux

1. Close the Modrinth App.
2. Open a terminal, paste this line and press Enter, without sudo:

   ```sh
   curl -fsSL https://github.com/Fundryi/modranth/releases/latest/download/install.sh | sh
   ```

3. Start the Modrinth App from the menu.

The modules run when you start the app from the menu, by a `modrinth://` link or by a `.mrpack` file, as long as no other program is set to open those. A start from a terminal or a double-click on the AppImage runs the original app.

You can also download [modranth-linux-x64](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64), make it executable and run it in a terminal.

## Update, repair, uninstall

Open a new terminal (on Windows: Start menu, type "Terminal"), type `modranth` and press Enter. If Linux does not know the command yet, log out and in again once. The menu has it all:

- **Check for updates** asks GitHub for a newer version and installs it.
- **Repair** puts missing or damaged parts back. Your settings stay.
- **Uninstall** removes modranth; the original app is back. On Windows it is also in Settings, Installed apps. Your modranth settings stay in the app and do nothing. To delete them too, click "Reset all settings" in the modranth panel first.
- **Turn modranth off without uninstalling it** helps when the app does not start properly.

The same as commands: `modranth update`, `repair`, `uninstall`, `safe-start on`. `modranth --help` lists all of them. If the app is not found, name its place once: `modranth install --app <path>`. On Linux, run `modranth repair` after you moved or renamed the AppImage.

## When the Modrinth App updates

The modules check the new version and go on by themselves. If you prefer to decide each time, choose "Ask first" in the panel instead of "Re-apply automatically".

If an update changed something a module needs, that module stays off and modranth tells you. A few small things it hides may simply show again.

## What goes over the network

- No telemetry, and no check for updates unless you ask for one.
- Some extras read public data and pictures from Modrinth.
- Two extras use your Modrinth login through the app: the notifications inbox reads your notifications, and "Follow and save" reads your follows and collections when you open its menu. They change something only when you click.
- Links to other sites open in your browser.

## Platforms

| Platform | State |
|---|---|
| Windows 11, x64 | Tested without a Modrinth account |
| Linux, x64: AppImage, deb | Tested without a Modrinth account; needs glibc 2.34 or newer |
| Windows 10; Linux rpm | Not tested |
| arm64 | Not available |
| macOS | Planned |

What needs an account is not tested yet: the notifications inbox, following and saving projects, and keeping Hosting for your own servers. Translated descriptions need a translator built into the system's web view; the tested systems had none.

## Build it yourself

`scripts/package-windows.ps1` on Windows (PowerShell 7) and `scripts/package-linux.sh` on Linux write the program into `release/<version>/`.

You need the current stable Rust (1.88 or newer), the current LTS version of Node.js with npm, on Windows the C++ build tools and the Windows SDK of Visual Studio, and on Linux a C compiler (`gcc`). The packages of a Linux distribution can be too old; use [rustup](https://rustup.rs) and [nodejs.org](https://nodejs.org) then.

How it works: [docs/DESIGN.md](docs/DESIGN.md)

## License

AGPL-3.0-or-later. Parts are derived from [modrinth-extras](https://github.com/creeperkatze/modrinth-extras).
