<div align="center">

<img src="docs/images/icon.svg" width="96" alt="">

# modranth

**The Modrinth App without ads, and with a few things it was missing.**

[![Release](https://img.shields.io/github/v/release/Fundryi/modranth)](https://github.com/Fundryi/modranth/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Fundryi/modranth/total)](https://github.com/Fundryi/modranth/releases)
[![Check](https://github.com/Fundryi/modranth/actions/workflows/check.yml/badge.svg)](https://github.com/Fundryi/modranth/actions/workflows/check.yml)
[![License](https://img.shields.io/github/license/Fundryi/modranth)](LICENSE)

[Install](#install) · [Features](#features) · [Update and uninstall](#update-repair-uninstall) · [FAQ](#faq) · [Contributing](CONTRIBUTING.md)

</div>

| Before | After |
|:---:|:---:|
| ![The Modrinth App with an ad in the sidebar, an upgrade link and a Hosting button](docs/images/before.webp) | ![The same page with modranth](docs/images/after.webp) |

modranth is an add-on for the [Modrinth App](https://modrinth.com/app) you already have. It stays when the app updates itself, everything can be switched on and off inside the app, and you can go back to the original at any time.

Not affiliated with or endorsed by Modrinth.

## Install

You need the Modrinth App, installed the normal way.

### Windows

1. Download **[modranth-windows-x64.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows-x64.exe)**.
2. Double-click it, type `1` and press Enter. If the Modrinth App is open, close it when modranth asks.
3. Start the Modrinth App as usual.

<details>
<summary>Windows says "Windows protected your PC"</summary>

The program is not signed. Click **More info**, then **Run anyway**.

</details>

### Linux

1. Close the Modrinth App.
2. Paste this into a terminal, without sudo:

   ```sh
   curl -fLO https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64 && chmod +x modranth-linux-x64 && ./modranth-linux-x64
   ```

   Type `1` and press Enter.

3. Start the Modrinth App from the menu.

Works with the AppImage and the deb. Start the app from the menu, a `modrinth://` link or a `.mrpack` file; started from a terminal or by double-clicking the AppImage, it runs without modranth.

## Features

Click the modranth button (three sliders, above the settings gear) to switch anything on or off.

<img src="docs/images/panel.webp" width="560" alt="The modranth panel with a switch for every feature">

### Gone from the start

- **Ads** and the questions about ad consent. The sidebar gets its normal width.
- **Modrinth+ upgrade links.**
- **Modrinth Hosting**: the button, the server list and the offers. If you rent a server there, tick "Keep Hosting for my own servers".
- **Surveys and campaign banners.**
- **News cards**, if you want. They stay until you switch them off.

### Extras, off until you want them

| | |
|---|---|
| **Themes and accent color** | Color schemes for the whole app, plus an accent color of your choice |
| **Quick search** | `Ctrl+K` from anywhere |
| **Dependencies** | What a project needs, as a list and as an interactive graph |
| **Gallery background** | A project's gallery image behind its header |
| **Project cards** | Monetization, modpacks that include the project, install commands, decompilers |
| **Release activity** | The releases of the last 90 days as a small chart |
| **Compare and decompile** | Links on a version page to read the jar's code or compare it with the previous version |
| **Follow and save** | A button on every card of the browse page |
| **Notifications** | A bell with your unread Modrinth notifications |
| **Card order** | Move or hide the cards in the project sidebar |
| **Translation** | Translates descriptions on your device, where the system's web view has a translator |
| **Snowfall** | It snows. |

| Themes | Project page |
|:---:|:---:|
| ![The same page in four themes](docs/images/themes.webp) | ![A project page with gallery background, dependencies and release activity](docs/images/project.webp) |
| **Dependency graph** | **Quick search** |
| ![The dependency graph of a project](docs/images/dependencies.webp) | ![Quick search with results](docs/images/search.webp) |

## Update, repair, uninstall

Open a new terminal, type `modranth` and press Enter:

```text
  1  Check for updates
  2  Repair
  3  Uninstall
  4  Turn modranth off without uninstalling it
  5  Exit
```

Each has a command too: `modranth update`, `modranth repair`, `modranth uninstall`, `modranth safe-start on`. On Windows you can also uninstall it under Settings, Installed apps. If Linux does not know the command yet, log out and in again once.

When the **Modrinth App** updates itself, you don't have to do anything. modranth checks the new version at the next start and carries on. If an update changed something a feature needs, only that feature switches off, and modranth tells you.

## FAQ

<details>
<summary><b>Does it touch my instances, worlds or account?</b></summary>

Your instances, worlds and login stay as they are. Only two extras can change something in your Modrinth account, and only when you click: "Follow and save", and "Mark as read" in the notifications inbox.
</details>

<details>
<summary><b>How do I get the original app back?</b></summary>

`modranth uninstall`, or "Turn modranth off" in the menu to try it without modranth first. To remove your modranth settings as well, click "Reset all settings" at the end of the panel before you uninstall.
</details>

<details>
<summary><b>The app does not start properly any more</b></summary>

Type `modranth` in a terminal and choose "Turn modranth off without uninstalling it". If the app is fine then, please [open an issue](https://github.com/Fundryi/modranth/issues/new/choose) with the output of `modranth status`.
</details>

<details>
<summary><b>What does it send over the network?</b></summary>

No telemetry. It asks GitHub for a new version only when you tell it to. Some extras load public data and pictures from Modrinth. The notifications inbox and "Follow and save" use your Modrinth login through the app, and change something only when you click.
</details>

<details>
<summary><b>It does not find the app</b></summary>

Tell it once where the app is: `modranth install --app <path>`. On Linux, run `modranth repair` after you moved or renamed the AppImage.
</details>

<details>
<summary><b>It says Smart App Control is on</b></summary>

With Smart App Control on, or in evaluation mode, Windows would refuse to start the app with modranth. So it does not install there.
</details>

## Supported systems

| System | State |
|---|---|
| Windows 11, x64 | Tested |
| Linux x64, AppImage and deb, glibc 2.34 or newer | Tested |
| Windows 10, Linux rpm | Not tested |
| macOS | Planned |
| arm64 | Not available |

Tested with the Modrinth App 0.25.0 and 0.25.1, signed out. The parts that need a Modrinth login (notifications, follow and save, Hosting for your own servers) still need testers.

## Contributing

Bug reports, fixes and new features are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to build modranth and try a change in a few minutes, and [docs/DESIGN.md](docs/DESIGN.md) how it works inside.

## Credits and license

Several extras are based on [modrinth-extras](https://github.com/creeperkatze/modrinth-extras) by creeperkatze, a browser extension for the Modrinth website. [NOTICE](NOTICE) lists every file.

modranth is licensed under [AGPL-3.0-or-later](LICENSE).
