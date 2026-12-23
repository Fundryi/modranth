<!-- PICTURE 1, banner: replaces the icon and the heading below -->

<div align="center">

<img src="docs/images/icon.svg" width="96" alt="">

# modranth

**Your Modrinth App without the ads, and with a few things it was missing.**

[![Download for Windows](https://img.shields.io/badge/Download-Windows-73b8ff?style=for-the-badge&labelColor=262b36)](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows-x64.exe)
[![Download for Linux](https://img.shields.io/badge/Download-Linux-73b8ff?style=for-the-badge&labelColor=262b36)](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64)

Not made by Modrinth.

[![Release](https://img.shields.io/github/v/release/Fundryi/modranth)](https://github.com/Fundryi/modranth/releases/latest)
[![License](https://img.shields.io/github/license/Fundryi/modranth)](LICENSE)

[Keep the ads?](#you-can-keep-the-ads) · [Install](#install) · [Features](#features) · [Is it safe?](#is-it-safe) · [FAQ](#faq)

</div>

<!-- PICTURE 2, one wide before/after picture: replaces the table below -->

| Before | After |
|:---:|:---:|
| ![The Modrinth App with an ad in the sidebar, an upgrade link and a Hosting button](docs/images/before.webp) | ![The same page with modranth](docs/images/after.webp) |

modranth is an add-on for the [Modrinth App](https://modrinth.com/app) you already have, not a fork. It stays when the app updates itself, every feature has its own switch, and you can go back to the original at any time.

The name is "mod rant" with an h on the end. The rant was about the ads.

## You can keep the ads

Mod authors earn money with those ads too: Modrinth gives [75% of its ad money](https://modrinth.com/legal/cmp-info) to the people who make the projects. If you want to keep supporting them that way, leave the ads on and use the rest of modranth.

modranth asks you once, when you install it:

| Start with | What you get |
|---|---|
| **Default** | No ads, no offers, no surveys and no news, and most of the extras are on. This one is preselected |
| **Default, with ads** | Exactly the same, but the ads stay |
| **Everything off** | Nothing changes until you switch it on. You only get one button for modranth |

You are not stuck with your answer. Everything can be switched on and off later inside the app, one feature at a time.

## Install

You need the Modrinth App, installed the normal way.

### Windows

1. Download **[modranth-windows-x64.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows-x64.exe)** and double-click it.
2. Choose how you want to start and click **Install**. If the Modrinth App is open, modranth asks you to close it.
3. Start the Modrinth App as usual.

> [!NOTE]
> Windows may say "Windows protected your PC", because the program is not signed. Click **More info**, then **Run anyway**.

### Linux

1. Download **[modranth-linux-x64](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64)**.
2. Right-click the file, open **Properties** and allow it to run as a program. Then double-click it.
3. Choose how you want to start and click **Install**.
4. Start the Modrinth App from the menu.

> [!NOTE]
> Always start the app from the menu, a `modrinth://` link or a `.mrpack` file. Started from a terminal or by double-clicking the AppImage, it runs without modranth.

## Features

Click the modranth button in the app (three sliders, above the settings gear). It opens a page with a switch for every feature.

With "Default", everything below is on except themes, Quick search and Snowfall. "Default, with ads" also leaves "Remove ads" off.

<!-- PICTURE 3, the modranth page in the app: replaces the picture below -->

<img src="docs/images/panel.webp" width="560" alt="The modranth settings with a switch for every feature">

### Ads and offers

| Feature | What it does |
|---|---|
| **Remove ads** | The ads are gone, and so are the questions about ad consent. The sidebar uses the space for its own content |
| **Remove Modrinth+ links** | No more links that ask you to upgrade. The Modrinth+ badge on profiles stays |
| **Remove Modrinth Hosting** | The button, the server list and the offers for Modrinth's paid servers are gone. If you rent a server there, tick "Keep Hosting for my own servers" |
| **Remove surveys and the Pride fundraiser** | No survey popups and no fundraiser card. Announcements and server notices stay |
| **Remove news** | The news cards below your friends are gone, real news about Modrinth included |

### Look

| Feature | What it does |
|---|---|
| **Themes and accent color** | A color theme for the whole app, an accent color, or both |
| **Gallery image behind the project header** | A project's featured gallery image, faded, behind the top of its page |

![The same page in four themes](docs/images/themes.webp)

### Project pages

| Feature | What it does |
|---|---|
| **Dependencies** | What a project needs, can use, includes or does not work with, as a list and as a graph |
| **More project details** | Popular modpacks that include the project, whether it is monetized, and install commands to copy |
| **Release activity** | A small chart of the versions from the last 90 days |
| **Read and compare the code of versions** | Opens the code of a mod or plugin on modsrc.dev, or compares it with the previous version |
| **Arrange sidebar cards** | Move or hide the cards that the first two add to the sidebar |

| Project page | Dependency graph |
|:---:|:---:|
| ![A project page with gallery image, dependencies and release activity](docs/images/project.webp) | ![The dependency graph of a project](docs/images/dependencies.webp) |

### Your account

These two need a Modrinth login.

| Feature | What it does |
|---|---|
| **Notification bell** | Your unread Modrinth notifications, in the title bar |
| **Follow and save from the Discover page** | A button on every project in the list, to follow it or put it into one of your collections |

### Extras

| Feature | What it does |
|---|---|
| **Quick search** | Press `Ctrl+K` on any page to search for projects |
| **Snowfall** | It snows. |

![Quick search with results](docs/images/search.webp)

## Is it safe?

modranth loads its own code into an app that knows your login, so you should ask.

**What it changes on your computer.** modranth keeps its files in `%LOCALAPPDATA%\modranth` on Windows and `~/.local/share/modranth` on Linux. On Windows it also puts one file, `pdh.dll`, into the app's folder and adds itself to the Start menu, to Installed apps and to your `PATH`. On Linux it adds menu entries and the command `~/.local/bin/modranth`, and it opens `modrinth://` links and `.mrpack` files if no other program does. The app's own files are not changed. It needs no administrator rights. There is no service and nothing in autostart; the only thing that runs beside the app is the update check, and it ends by itself.

**What it never touches.** Your instances, your worlds and the app's database. Only two features can change something in your Modrinth account, and only when you click: "Follow and save from the Discover page", and "Mark as read" in the notification bell. Both work through the app's own login.

**What it loads from the internet.** At most once a day it asks GitHub whether there is a new modranth, and downloads it if there is. You can switch that off. Some features load project data and pictures from Modrinth. If you are logged in, the notification bell loads your notifications from there too. What you type into Quick search is sent there to search. There is no telemetry.

**What you have to trust.** The script runs inside the app's page, so it could reach what that page can reach, your login included. modranth's code keeps its features away from the login, but you only have our word and the source for that. So download it only from [the releases of this repository](https://github.com/Fundryi/modranth/releases/latest). GitHub shows a SHA-256 checksum next to every file there. Or [build it yourself](CONTRIBUTING.md#build-the-program).

[SECURITY.md](SECURITY.md) has the longer version, and tells you how to report a security problem privately.

## Update, repair, uninstall

modranth updates itself. When it finds a new version, it uses it from the next start of the app.

For everything else, open **modranth** from the Start menu, or from the app menu on Linux. There you can repair it, turn it off without removing it, or uninstall it. On Windows you can also uninstall it under Settings, Installed apps.

Your modranth settings stay in the app after that. To remove them too, click "Reset all settings" on the modranth page before you uninstall.

When the **Modrinth App** updates itself, you don't have to do anything. modranth checks the new version at the next start and carries on. If an update changed something a feature needs, only that feature switches off, and modranth tells you.

<details>
<summary>Commands, if you prefer a terminal</summary>

| Command | What it does |
|---|---|
| `modranth update` | Look for a new version now |
| `modranth repair` | Put missing or damaged files back |
| `modranth uninstall` | Remove modranth |
| `modranth safe-start on` | Start the app without modranth; `off` brings it back |
| `modranth auto-update off` | Stop modranth from updating itself; `on` allows it again |
| `modranth status` | Show versions and the state of every part |

`modranth --help` shows the rest. If Linux does not know the command yet, log out and in again once.

</details>

## FAQ

<details>
<summary><b>The app does not start properly any more</b></summary>

Open modranth from the Start menu or the app menu and click **Turn off**. If the app is fine then, it was us: click **Copy report** and paste it into [a new issue](https://github.com/Fundryi/modranth/issues/new/choose). Please tell us, not Modrinth. Their support can't fix modranth.
</details>

<details>
<summary><b>It does not find the app</b></summary>

Tell it once where the app is. Open a terminal in the folder with your download and type `./modranth-windows-x64.exe install --app <path>`, or on Linux `./modranth-linux-x64 install --app <path>`. If you moved or renamed the AppImage, open modranth and click **Repair**.
</details>

<details>
<summary><b>It says Smart App Control is on</b></summary>

With Smart App Control on, or in evaluation mode, Windows would refuse to start the app with modranth. So it does not install there.
</details>

<details>
<summary><b>Is Modrinth okay with this?</b></summary>

We don't know. Modrinth's [terms](https://modrinth.com/legal/terms) forbid software that "interferes with the proper working of the Service", and they don't say whether hiding an ad in the app counts. modranth changes only what your own app shows you. It does not pretend that you have Modrinth+.
</details>

<details>
<summary><b>I kept the ads, and one covers part of Quick search</b></summary>

The app draws the ad in a window of its own, above the page. modranth can't put anything on top of it. The dependency graph has the same problem.
</details>

## Systems

| System | State |
|---|---|
| Windows 11, x64 | Works |
| Linux x64, AppImage or deb, glibc 2.34 or newer | Works |
| Windows 10, Linux rpm | Not tested |
| Windows on ARM | Not yet, in the works |
| Linux on ARM | Not yet, in the works |
| macOS | Not yet, in the works |

Tested with the Modrinth App 0.25.0 and 0.25.1, signed out. The parts that need a Modrinth login (Notification bell, Follow and save, Hosting for your own servers) still need testers.

## Contributing

Bug reports, fixes and new features are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to build modranth and try a change in a few minutes, and [docs/DESIGN.md](docs/DESIGN.md) how it works inside.

## Credits and license

Several extras are based on [modrinth-extras](https://github.com/creeperkatze/modrinth-extras) by creeperkatze, a browser extension for the Modrinth website. [NOTICE](NOTICE) lists every file.

modranth is licensed under [AGPL-3.0-or-later](LICENSE). It is not affiliated with or endorsed by Modrinth.
