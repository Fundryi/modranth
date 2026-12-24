<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
    <img src="docs/images/banner-light.svg" width="1280" alt="Modranth. The Modrinth App without the ads">
  </picture>
</h1>

<div align="center">

**An add-on for the Modrinth App, the launcher for Minecraft mods. It removes the ads and adds a few things that were missing.**

<a href="https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-windows-dark.svg"><img src="docs/images/download-windows-light.svg" alt="Download for Windows"></picture></a>
<a href="https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-linux-dark.svg"><img src="docs/images/download-linux-light.svg" alt="Download for Linux"></picture></a>
<a href="#macos"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-macos-dark.svg"><img src="docs/images/download-macos-light.svg" alt="Download for macOS"></picture></a>

Also for [Linux on ARM](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz).

Not made by Modrinth.

[![Release](https://img.shields.io/github/v/release/Fundryi/modranth)](https://github.com/Fundryi/modranth/releases/latest)
[![License](https://img.shields.io/github/license/Fundryi/modranth)](LICENSE)

[Website](https://modranth.fundryi.de/) · [Keep the ads?](#you-can-keep-the-ads) · [Install](#install) · [Features](#features) · [Is it safe?](#is-it-safe) · [FAQ](#faq)

</div>

<img src="docs/images/before-after.webp" alt="The right side of the Modrinth App. Before: an upgrade link and an ad below the filters. After: more filters in their place.">

Modranth is not a fork. You keep the [Modrinth App](https://modrinth.com/app) you have, Modranth stays when the app updates itself, every feature has its own switch, and you can go back to the original at any time.

The name is "mod rant" with an h on the end. The rant was about the ads.

## You can keep the ads

Mod authors earn money with those ads too: Modrinth gives [75% of its ad money](https://modrinth.com/legal/cmp-info) to the people who make the projects. If you want to keep supporting them that way, leave the ads on and use the rest of Modranth. The ad space then stays exactly as Modrinth ships it.

On Linux the app has no paid ads, only a picture for Modrinth's own servers in that place. Keeping it earns mod authors nothing.

Modranth asks you once, when you install it:

| Start with | What you get |
|---|---|
| **Default** | No ads, offers, surveys or news. Most extras are on. This one is preselected |
| **Default, with ads** | The same, but the ads stay |
| **Everything off** | The app stays as it is, plus one button for Modranth. You switch on what you want |

You are not stuck with your answer. Everything can be switched on and off later inside the app, one feature at a time.

## Install

You need the Modrinth App, installed the normal way.

### Windows

1. Download **[modranth-windows.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe)** and double-click it. Windows may say "Windows protected your PC", because the program is not signed. Click **More info**, then **Run anyway**. Don't start it as administrator, it doesn't need that.
2. Pick **Default**, **Default, with ads** or **Everything off** and click **Install**. If the window says **Close the Modrinth App**, do that, and it goes on by itself.
3. Click **Open the Modrinth App**. You can delete the downloaded file.

<img src="docs/images/installer.webp" width="642" alt="The Modranth window on Windows. At the top a drawing of the Modrinth App without ads, in front of floating islands in the End. Below it are the choices Default, Default, with ads and Everything off, and the Install button">

### Linux

1. Download **[modranth-linux-x64.tar.gz](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz)**, or **[modranth-linux-arm64.tar.gz](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz)** for ARM.
2. Click it in your browser's download list. Your file manager unpacks it. If it only shows the archive, double-click that. On KDE, press **Extract** first.
3. Double-click the program. Pick **Default**, **Default, with ads** or **Everything off** and click **Install**.
4. Click **Open the Modrinth App**. You can delete the downloaded files.

> [!NOTE]
> From then on, start the app from the menu, a `modrinth://` link or a `.mrpack` file. Started from a terminal or by double-clicking the AppImage, it runs without Modranth.

### macOS

Open the Modrinth App at least once before you begin.

1. Open the Terminal: press `Cmd+Space`, type "Terminal" and press Return. Paste this line and press Return:

   ```sh
   curl -fsSL https://modranth.fundryi.de/mac.sh | bash
   ```

   It downloads Modranth from the releases here, compares the checksum, puts Modranth into Applications and opens it. [This is the script](docs/site/mac.sh).

   If you rarely use the Terminal, macOS stops you with "Possible malware, Paste blocked". It [does that](https://support.apple.com/en-us/127377) with commands copied from a website, because scammers use them too. If you trust this one, click **Paste Anyway**.
2. Pick **Default**, **Default, with ads** or **Everything off** and click **Install**. If the window says **Close the Modrinth App**, do that, and it goes on by itself.
3. macOS asks for your OK, because Modranth has to change the Modrinth App. Click **Continue**. macOS says that Modranth was prevented from modifying apps, and the right page of the settings opens (**Privacy & Security**, **App Management**). Switch on **Modranth** there. If macOS wants to quit and reopen Modranth, agree. The install goes on by itself.
4. Click **Open the Modrinth App**. Keep Modranth in Applications to update, repair or remove it later.

<details>
<summary>Without the Terminal: download it with the browser</summary>

> [!WARNING]
> macOS refuses to open Modranth the first time. Don't press Return then. The blue button is **Move to Trash**, and Return clicks it.

1. Download **[modranth-macos.zip](https://github.com/Fundryi/modranth/releases/latest/download/modranth-macos.zip)**. If your browser does not unpack it, double-click it. Drag **Modranth** into Applications and open it there.
2. macOS refuses, because Modranth is not signed with a paid Apple account. Click **Done** in that message.
3. Open System Settings, then **Privacy & Security**. Scroll down to "Security" and click **Open Anyway** next to Modranth. The button is there for about an hour.
4. Confirm it and enter your password. Then go on with step 2 above.

</details>

## Features

Click the Modranth button in the app (three sliders, above the settings gear). It opens a page with a switch for every feature.

With "Default", everything below is on except themes, Quick search and Snowfall. "Default, with ads" also leaves "Remove ads" off.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/page.webp">
  <img src="docs/images/demo.webp" alt="Modranth in use, sped up: picking a theme recolors the app, Quick search finds a project, and its dependencies open as a graph">
</picture>

<sub>The demo is sped up, waiting times are cut. Themes and Quick search were already switched on.</sub>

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
| **Themes and accent color** | 39 color themes for the whole app, an accent color, or both |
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

![The page of the modpack Fabulously Optimized with gallery image, release activity and dependencies](docs/images/project.webp)

![The dependency graph of a project](docs/images/dependencies.webp)

### Your account

These two need a Modrinth login.

| Feature | What it does |
|---|---|
| **Notification bell** | Your unread Modrinth notifications, in the title bar |
| **Follow and save from the Discover page** | A button on every project in the list, to follow it or put it into one of your collections |

### Extras

| Feature | What it does |
|---|---|
| **Quick search** | Press `Ctrl+K` (`Cmd+K` on macOS) on any page to search for projects |
| **Snowfall** | It snows. |

![Quick search with results](docs/images/search.webp)

## Is it safe?

Modranth loads its own code into an app that knows your login, so you should ask.

**What it changes on your computer.** Modranth keeps its files in `%LOCALAPPDATA%\modranth` on Windows, `~/.local/share/modranth` on Linux and `~/Library/Application Support/modranth` on macOS. On Windows it also puts one file, `pdh.dll`, into the app's folder and adds itself to the Start menu, to Installed apps and to your `PATH`. On Linux it adds menu entries, an icon and the command `~/.local/bin/modranth`, and it opens `modrinth://` links and `.mrpack` files if no other program does. On Windows and Linux the app's own files are not changed, and Modranth needs no administrator rights. There is no service and nothing in autostart. The update check runs beside the app for a moment and ends by itself.

**On macOS it does change the app.** It adds an entry to the app's program that loads Modranth. That breaks Modrinth's signature, so Modranth signs the app again, locally on your Mac. macOS may then ask once more for permissions you gave the app before. The original is kept, about 112 MB, and comes back when you uninstall. If Modranth can't find the app then, it keeps the original instead of deleting it. Other users of the same Mac start the changed app too, but without Modranth.

**What it never touches.** Your instances, your worlds and the app's database. Only two features can change something in your Modrinth account, and only when you click: "Follow and save from the Discover page", and "Mark as read" in the notification bell. Both work through the app's own login.

**What it loads from the internet.** At most once a day it asks GitHub whether there is a new Modranth, and downloads it if there is. You can switch that off, on the Modranth page or in the Modranth window. Some features load project data and pictures from Modrinth. If you are logged in, the notification bell loads your notifications from there too. What you type into Quick search is sent there to search. There is no telemetry.

**What you have to trust.** The script runs inside the app's page, so it could reach what that page can reach, your login included. Modranth's code keeps its features away from the login, but you only have our word and the source for that. So download it only from [the releases of this repository](https://github.com/Fundryi/modranth/releases/latest). GitHub shows a SHA-256 checksum next to every file there. Or [build it yourself](CONTRIBUTING.md#build-the-program).

Modranth compares every update with the SHA-256 checksum in the same GitHub release and refuses a file that does not match. That catches damaged downloads. It does not protect you if someone takes over our GitHub account, because the updates come from there. If you would rather decide each time, switch off "Update Modranth automatically". Only the command for macOS checks your first download too. With every other way, take it from the right place.

The command for macOS also skips Apple's check of downloaded programs, which Modranth cannot pass without a paid Apple account.

[SECURITY.md](.github/SECURITY.md) has the longer version, and tells you how to report a security problem privately.

## Update, repair, uninstall

Modranth updates itself. When it finds a new version, it uses it from the next start of the app.

For everything else, open **Modranth** from the Start menu, from the app menu on Linux, or from Applications on macOS. There you find **Repair**, **Turn off** (it stays installed, but the app starts without it) and **Uninstall**. On Windows you can also uninstall it under Settings, Installed apps. On macOS, move Modranth from Applications to the Trash after you uninstalled it.

Uninstalling leaves your Modranth settings in the app. To remove them too, click "Reset all settings" on the Modranth page before you uninstall.

When the **Modrinth App** updates itself, you don't have to do anything. Modranth checks the new version at the next start and carries on. If an update changed something a feature needs, only that feature switches off, and Modranth tells you. Only if you replace the app by hand on a Mac, open Modranth and click **Repair**.

<details>
<summary>Commands, if you prefer a terminal</summary>

| Command | What it does |
|---|---|
| `modranth update` | Look for a new version now |
| `modranth repair` | Put missing or damaged files back |
| `modranth uninstall` | Remove Modranth |
| `modranth safe-start on` | Start the app without Modranth; `off` brings it back |
| `modranth auto-update off` | Stop Modranth from updating itself; `on` allows it again |
| `modranth status` | Show versions and the state of every part |

`modranth --help` shows the rest. If Linux does not know the command yet, log out and in again once. On macOS there is no short command: type `~/Library/Application\ Support/modranth/Modranth.app/Contents/MacOS/modranth` instead of `modranth`.

</details>

## FAQ

<details>
<summary><b>The app does not start properly any more</b></summary>

Open Modranth from the Start menu, the app menu or Applications and click **Turn off**. If the app is fine then, it was us: click **Copy report** and paste it into [a new issue](https://github.com/Fundryi/modranth/issues/new/choose). Please tell us, not Modrinth. Their support can't fix Modranth.
</details>

<details>
<summary><b>It says "Modrinth App not found"</b></summary>

Click **Choose the app** and show it where the app is. On Windows, that is the folder with `Modrinth App.exe` in it. The same helps after you moved or renamed the AppImage, or the app on a Mac.
</details>

<details>
<summary><b>It says "Smart App Control blocks Modranth"</b></summary>

With Smart App Control on, or in evaluation mode, Windows would refuse to start the app with Modranth. So it does not install there.
</details>

<details>
<summary><b>Is Modrinth okay with this?</b></summary>

We don't know. Modrinth's [terms](https://modrinth.com/legal/terms) forbid software that "interferes with the proper working of the Service", and they don't say whether hiding an ad in the app counts. Modranth changes only what your own app shows you. It does not pretend that you have Modrinth+.
</details>

<details>
<summary><b>I kept the ads, and one covers part of Quick search</b></summary>

The app draws the ad in a window of its own, above the page. Modranth can't put anything on top of it. The dependency graph has the same problem.
</details>

## Systems

| System | State |
|---|---|
| Windows 11, x64 and ARM | Works, same download for both |
| Linux x64: AppImage, deb and rpm | Works |
| Linux on ARM: AppImage, deb and rpm | Works, own download |
| macOS 26 and 27, Intel and Apple chip | Works, same download for both |
| Windows 10, macOS 15 and older | Not tested |

The ARM versions for Windows and Linux were tested on GitHub's machines. Modrinth's own AppImage for ARM needs glibc 2.43, which Ubuntu 26.04 has. On an older system, use their deb or rpm.

Tested with the Modrinth App 0.25.0 and 0.25.1, on Linux on ARM only with 0.25.1, and always signed out. The parts that need a Modrinth login (Notification bell, Follow and save, Hosting for your own servers) still need testers.

## Contributing

Bug reports, fixes and new features are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to build Modranth and try a change in a few minutes, and [docs/DESIGN.md](docs/DESIGN.md) how it works inside.

## Credits and license

Several extras are based on [modrinth-extras](https://github.com/creeperkatze/modrinth-extras) by creeperkatze, a browser extension for the Modrinth website. [NOTICE](NOTICE) lists every file.

The pictures show projects from Modrinth (Fabulously Optimized, BetterEnd, Spectrum, Create and others). They belong to their authors, who have nothing to do with Modranth.

Modranth is licensed under [AGPL-3.0-or-later](LICENSE). It is not affiliated with or endorsed by Modrinth.
