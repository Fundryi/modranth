<h1 align="center">
  <picture>
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/hero-phone.webp">
    <source media="(max-width: 600px)" srcset="docs/images/hero-light-phone.webp">
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero.webp">
    <img src="docs/images/hero-light.webp" width="830" alt="Modranth. The Modrinth App without the ads">
  </picture>
</h1>

<div align="center">

**Crash help, world backups, 39 themes and an MCP server for your AI,<br>inside the [Modrinth App](https://modrinth.com/app) you already have.**

Free and open source, no subscription. 59 features, each with its own switch.

<a href="https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-windows-dark.svg"><img src="docs/images/download-windows-light.svg" alt="Download for Windows"></picture></a>
<a href="https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-linux-dark.svg"><img src="docs/images/download-linux-light.svg" alt="Download for Linux"></picture></a>
<a href="#macos"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-macos-dark.svg"><img src="docs/images/download-macos-light.svg" alt="Download for macOS"></picture></a>

[Website](https://modranth.fundryi.de/) · [Features](#features) · [MCP server](#mcp-server-let-an-ai-help) · [Install](#install) · [Is it safe?](#is-it-safe) · [FAQ](#faq)

[![Release](https://img.shields.io/github/v/release/Fundryi/modranth)](https://github.com/Fundryi/modranth/releases/latest)
[![License](https://img.shields.io/github/license/Fundryi/modranth)](LICENSE)

<sub>Not made by Modrinth · [Linux on ARM](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz) · [For AI programs](docs/AI.md)</sub>

</div>

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/page.webp">
  <img src="docs/images/demo.webp" width="830" alt="Modranth in use, sped up: the ads in the Modrinth App burst and are gone, themes recolor the app, a card says why the game crashed and one click fixes it, the crash finder names the mod that crashes, shaders are shown as large pictures, an AI adds a missing mod after a yes, and at the end all 59 features with their switches">
</picture>
</p>

Modranth is an add-on, not a fork. You keep the app you have with all your instances. It still updates itself, and you can go back at any time.

<a id="you-can-keep-the-ads"></a>

> [!NOTE]
> **You can keep the ads.** Modrinth gives [75% of its ad money](https://modrinth.com/legal/cmp-info) to the people who make the mods. Pick **Default, with ads** when you install, and you get everything else while they keep earning. On Linux the app shows no paid ads, only offers for Modrinth's own servers.

## Features

<p align="center">
<a href="docs/FEATURES.md#look"><picture><source media="(max-width: 600px)" srcset="docs/images/card-themes-phone.webp"><img src="docs/images/card-themes.webp" width="830" alt="39 themes for the whole app, or just your own accent color. One page in themes like Nord, Gruvbox and Cherry Grove"></picture></a>
<a href="docs/FEATURES.md#discover"><img src="docs/images/card-pictures.webp" width="412" alt="Choose by picture: shaders and resource packs, big enough to see. Tick several and install them together"></a>
<a href="docs/FEATURES.md#project-pages"><img src="docs/images/card-inside.webp" width="412" alt="Look inside a modpack: see what is in it, before you install it"></a>
<a href="docs/FEATURES.md#minecraft-itself"><picture><source media="(max-width: 600px)" srcset="docs/images/card-crash-phone.webp"><img src="docs/images/card-crash.webp" width="830" alt="It crashed? It tells you why: one plain sentence, the line of the log, and a button for the next step"></picture></a>
<a href="docs/FEATURES.md#your-mods"><img src="docs/images/card-finder.webp" width="412" alt="It finds the mod that crashes. Nothing in the log? It turns off half of them at a time"></a>
<a href="docs/FEATURES.md#your-mods"><img src="docs/images/card-check.webp" width="412" alt="It checks your mods first: missing, doubled or wrong ones, before you play"></a>
<a href="docs/FEATURES.md#minecraft-itself"><img src="docs/images/card-faster.webp" width="412" alt="Adds speed mods that fit. One click puts them in, one takes them out"></a>
<a href="docs/FEATURES.md#your-mods"><img src="docs/images/card-undo.webp" width="412" alt="Bad update? Undo it. All of it, or only the one mod that broke"></a>
<a href="docs/FEATURES.md#project-pages"><picture><source media="(max-width: 600px)" srcset="docs/images/card-graph-phone.webp"><img src="docs/images/card-graph.webp" width="830" alt="Every dependency at a glance: what a modpack needs, as a map you can drag"></picture></a>
<a href="docs/FEATURES.md#your-instances"><img src="docs/images/card-worlds.webp" width="412" alt="Brings your worlds back: a backup comes back as a new world, never over the one you have"></a>
<a href="docs/FEATURES.md#extras"><img src="docs/images/card-search.webp" width="412" alt="Everything with Ctrl+K: projects, creators, instances and settings"></a>
<a href="docs/FEATURES.md#all-features-of-modranth"><picture><source media="(max-width: 600px)" srcset="docs/images/card-switches-phone.webp"><img src="docs/images/card-switches.webp" width="830" alt="Every feature has its own switch on the Modranth page in the app"></picture></a>
</p>

And a lot more. Click a picture for the details, or read about [all 59 features](docs/FEATURES.md).

<details>
<summary><b>All 59 features</b></summary>
<br>

**Ads and offers**

- **Remove ads**: the ads and the questions about ad consent
- **Remove Modrinth+**: links that ask you to upgrade
- **Remove Hosting**: offers for Modrinth's paid servers
- **Remove surveys**: survey popups and the fundraiser card
- **Remove news**: the news cards below your friends

**Look and speed**

- **Themes**: 39 for the whole app, or your own accent color
- **Gallery image**: a project's picture behind the top of its page
- **App size**: 50 to 200 percent, `Ctrl` with plus or minus
- **Faster pages**: projects, filters and the start screen wait less
- **Smoother scrolling**: long lists need less work
- **Less disk writing**: stops needless writing on some Windows PCs (experiment, off at first)

**Project pages**

- **Dependencies**: as a list and as a graph, and which mods build on this one
- **More details**: popular modpacks with the project, install commands to copy
- **Release activity**: a chart of the last 90 days
- **Changelog tab**: the changes of the newest versions in one place
- **Read the code**: of a mod, or compared with the version before, on modsrc.dev
- **Modpack content**: everything inside a modpack
- **Arrange cards**: move or hide every card in the sidebar

**Your mods**

- **Version check**: marks mods that don't support your Minecraft
- **Problem check**: missing, doubled, wrong loader, conflicts, shaders without a shader mod
- **Undo updates**: all at once or one by one
- **All changelogs**: of every version you skipped
- **Unused libraries**: what no mod needs anymore
- **Crash finder**: half of the mods off until the bad one is found
- **Numbers and sizes**: how many, how big, how many updates
- **More filters**: by author, date, problem, note and more
- **Notes**: why a mod is off
- **Mod settings**: open the settings file from the menu of the mod
- **Old mods**: archived, or without an update for two years
- **Unfreeze**: with one click
- **Needed mods**: asks before you turn off a mod that others need

**Your instances**

- **World backups**: make, list and bring back
- **World tools**: size, seed, a second copy, import a ZIP
- **Recycle bin**: a deleted instance comes back for 14 days
- **Second copy**: the same pack for a second account
- **Instance account**: every instance can play with its own account
- **Newer Minecraft**: see which mods are ready and get a copy on that version
- **Keep your settings**: take back what a modpack update replaced
- **Find by mod**: every instance that has it
- **Compare**: what another instance has and this one does not
- **Collections**: add a whole Modrinth collection, with a warning when mods don't work together
- **Copy and errors**: copy a log or the mod list, jump from error to error
- **Library cards**: playtime and favorites
- **Better export**: remembers your picks, can leave out what a server doesn't need, warns about logins

**Minecraft itself**

- **Crash reason**: why it crashed and what to do
- **Make it faster**: speed mods and settings that fit
- **Java and memory**: says when they are wrong and fixes them
- **Pack order**: sort resource packs, pick the shader
- **Game ready**: how long it still loads, and a message when it is there

**Discover and the rest**

- **Picture view**: large pictures instead of the list
- **Downloads filter**: hide what has few downloads
- **Keep filters**: and your place in the list
- **Installed in Discover**: turn off or remove what you have
- **Several at once**: tick and install together
- **Offline accounts**: a second name next to your real account
- **Notification bell**: your Modrinth notifications (needs a login)
- **Follow and save**: right from the list (needs a login)
- **Quick search**: projects, creators, instances and settings with `Ctrl+K`
- **Snowfall**: it snows

</details>

## MCP server: let an AI help

<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/mcp-still.webp">
  <source media="(max-width: 600px)" srcset="docs/images/mcp-phone.webp">
  <img src="docs/images/mcp.webp" width="830" alt="You write: My game keeps crashing. The AI starts the game, sees that Moth Lamps needs Candle Lib, adds it, and the game runs">
</picture>
</p>

Modranth is also a Modrinth MCP server. With it, Claude, Codex, Cursor and other AI programs can work with your instances:

- **Find out why it crashes.** It reads the logs, starts the game and watches what happens.
- **Fix it.** It updates, adds and turns off mods, and changes settings and Java.
- **Set things up.** Instances, modpacks, worlds and servers, also from CurseForge, Prism and other launchers.
- **Undo it.** You choose what it may do, and **Put back** takes back its changes to mods, scripts and settings.

**Connect it:** on the Modranth page, click **Turn on the MCP server**, then **Copy text for your AI**, and paste that into your AI program. Leave the app open. To start the game, you have to be signed in to Minecraft there.

[What it can do and how to connect each program](https://modranth.fundryi.de/mcp/)

## Install

You need the [Modrinth App](https://modrinth.com/app). Then it takes a minute: start Modranth, pick how to begin, click **Install**.

<img src="docs/images/installer.webp" width="560" alt="The Modranth window: choose Default, Default, with ads or Everything off, then click Install">

### Windows

Download **[modranth-windows.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe)** and double-click it, not as administrator. Windows says "Windows protected your PC", because Modranth is not signed: click **More info**, then **Run anyway**.

Or paste this into PowerShell:

```powershell
irm https://modranth.fundryi.de/windows.ps1 | iex
```

<details>
<summary>Step by step</summary>

1. Download **[modranth-windows.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe)**. It is the same file for x64 and ARM.
2. Double-click the file. Start it the normal way, not as administrator.
   - If Windows says "Windows protected your PC": click **More info**, then **Run anyway**. Windows says that because Modranth is not signed.
3. Pick how to start, then click **Install**. **Default**, **Default, with ads** or **Everything off**. You can change it later in the app.
   - If the window says "Close the Modrinth App": close the app. Modranth goes on by itself.
4. Click **Open the Modrinth App**. The Modranth button is above the settings gear. You can delete the downloaded file.

The command downloads the same file from GitHub, checks it and opens it. [Read the script](docs/site/windows.ps1).

</details>

### Linux

Paste this into a terminal:

```sh
curl -fsSL https://modranth.fundryi.de/linux.sh | bash
```

Or download it for **[x64](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz)** or **[ARM](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz)**, unpack it and double-click the program. From then on, start the app from the menu: from a terminal or the AppImage it runs without Modranth.

<details>
<summary>Step by step</summary>

1. Download **[modranth-linux-x64.tar.gz](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz)**. On ARM, take **[modranth-linux-arm64.tar.gz](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz)**.
2. Unpack it. Click it in your browser's download list. Your file manager unpacks it.
   - If you only see the archive: double-click it. On KDE, click **Extract** first.
3. Double-click the program. The Modranth window opens.
4. Pick how to start, then click **Install**. **Default**, **Default, with ads** or **Everything off**. You can change it later in the app.
   - If the window says "Close the Modrinth App": close the app. Modranth goes on by itself.
5. Click **Open the Modrinth App**. The Modranth button is above the settings gear. You can delete the downloaded files.
6. From now on, start the app from the menu. A `modrinth://` link or a `.mrpack` file usually works too. Started from a terminal or by double-clicking the AppImage, the app runs without Modranth.

If the terminal does not know `curl`: `wget -qO- https://modranth.fundryi.de/linux.sh | bash`

On ARM, the AppImage of the Modrinth App needs a new Linux (glibc 2.43). The deb and the rpm run on older ones too. [Read the script](docs/site/linux.sh).

</details>

### macOS

Open the Modrinth App once and close it again. Then paste this into the Terminal:

```sh
curl -fsSL https://modranth.fundryi.de/mac.sh | bash
```

- macOS says "Possible malware, Paste blocked"? It says that about every command from a website. Click **Paste Anyway**.
- macOS asks for a permission the first time. Switch on **Modranth** under Privacy & Security, App Management.
- Keep Modranth in Applications. You update, repair and uninstall it there.

<details>
<summary>Step by step, or without the Terminal</summary>

1. Open the Modrinth App once. Then close it again.
2. Open the Terminal. Press `Cmd+Space`, type "Terminal" and press Return. You see a window with a line of text. You type commands there.
3. Paste this command into the Terminal. Copy it, click into the Terminal, press `Cmd+V`, then Return.

   ```sh
   curl -fsSL https://modranth.fundryi.de/mac.sh | bash
   ```

   It downloads Modranth from GitHub, checks the download, puts Modranth into Applications and opens it. [Read the script](docs/site/mac.sh).
   - If macOS says "Possible malware, Paste blocked": click **Paste Anyway**. macOS [says that](https://support.apple.com/en-us/127377) about commands copied from a website.
4. Pick how to start, then click **Install**. The Modranth window opens by itself. **Default**, **Default, with ads** or **Everything off**. You can change it later in the app.
   - If the window says "Close the Modrinth App": close the app. Modranth goes on by itself.
5. Click **Continue**. The window says "macOS needs your OK", because macOS protects your apps.
6. Wait for the settings to open. macOS may say that it stopped Modranth. That is normal the first time.
   - If the settings do not open: click **Open Settings** in the Modranth window.
7. Switch on **Modranth**. It is in the list App Management, under Privacy & Security. The install goes on by itself.
   - If macOS offers **Quit & Reopen**: click it. That works too.
8. Click **Open the Modrinth App**. The Modranth button is above the settings gear. Keep Modranth in Applications. You update, repair or remove it there.

**Without the Terminal**

1. Download **[modranth-macos.zip](https://github.com/Fundryi/modranth/releases/latest/download/modranth-macos.zip)**. If your browser does not unpack it, double-click it.
2. Drag **Modranth** into Applications and open it there.
3. macOS refuses to open it. Click **Done**. Never press Return: it clicks **Move to Trash**.
4. Open System Settings, then **Privacy & Security**. Scroll down to "Security" and click **Open Anyway** next to Modranth. The button is there for about an hour.
5. Confirm it and enter your password.
6. Go on with step 4 above.

</details>

<a id="systems"></a>

<sub>Works on Windows 11, Linux (AppImage, deb, rpm) and macOS 26 and 27, on Intel, AMD and ARM, with the Modrinth App 0.25.1. Windows 10 and older macOS are not tested.</sub>

### Update, repair, uninstall

The app tells you when there is a new Modranth, shows what changed and installs it with one click, or by itself if you like. To repair, turn off or uninstall it, open **Modranth** from the Start menu, the app menu or Applications. On a Mac, move Modranth to the Trash after you uninstalled it.

<details>
<summary>What stays after uninstalling</summary>

Your Modranth settings stay in the app. To remove them too, click **Reset all settings** on the Modranth page before you uninstall. Your notes on mods, the history of updates and what is needed to undo a change stay even then. If you switched on the strong graphics card for a Java, switch it off first: that choice is in the Windows settings and stays too.

</details>

<details>
<summary>Commands, if you prefer a terminal</summary>

| Command | What it does |
|---|---|
| `modranth update` | Install a new version now, if there is one |
| `modranth repair` | Put missing or damaged files back |
| `modranth uninstall` | Remove Modranth |
| `modranth safe-start on` | Start the app without Modranth; `off` brings it back |
| `modranth auto-update on` | Install new versions by itself when the app starts; `off` asks you first again |
| `modranth status` | Show versions and the state of every part |
| `modranth ai` | List what an AI program can do in a terminal, with the [MCP server](#mcp-server-let-an-ai-help) switched on |
| `modranth mcp` | The same for AI programs that use MCP. They start it themselves |

`modranth --help` shows the rest. If Linux does not know the command yet, log out and in again once. On macOS there is no short command: type `~/Library/Application\ Support/modranth/Modranth.app/Contents/MacOS/modranth` instead of `modranth`.

</details>

## Is it safe?

- **No telemetry.** It talks to GitHub for updates, to Modrinth for projects and what you search for, and to Azul when you install a Java.
- **Your instances and worlds:** nothing changes by itself, only after your click or when you let your AI do it. The app's database is never touched.
- **The app's files** stay as they are on Windows and Linux. On macOS Modranth changes the app and signs it again on your Mac. The original comes back when you uninstall.
- **Your login:** Modranth runs inside the app, so it could reach it. It keeps away from it, and the source is open, so you can check. Download it only from [our releases](https://github.com/Fundryi/modranth/releases/latest).

Every detail: [SECURITY.md](.github/SECURITY.md)

## FAQ

<details>
<summary><b>The app does not start properly any more</b></summary>

After one bad start, Modranth turns off what is marked as experimental and tells you. After two in a row, it turns off all features. If the page of the app does not come twice in a row, or a third start goes wrong, it steps aside, and the app opens without it. **Repair** or the next version brings it back.

If that does not help, open Modranth from the Start menu, the app menu or Applications and click **Turn off**. If the app is fine then, it was us: click **Copy report** and paste it into [a new issue](https://github.com/Fundryi/modranth/issues/new/choose). Please tell us, not Modrinth. Their support can't fix Modranth.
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

We don't know. Modrinth's [terms](https://modrinth.com/legal/terms) forbid software that "interferes with the proper working of the Service", and they don't say whether hiding an ad in the app counts. Modranth changes only the app on your own computer. It does not pretend that you have Modrinth+.
</details>

<details>
<summary><b>I kept the ads, and one covers part of Quick search</b></summary>

The app draws the ad in a window of its own, above the page. Modranth can't put anything on top of it. The dependency graph has the same problem.
</details>

## Contributing

Found a bug or have an idea? [Tell us](https://github.com/Fundryi/modranth/issues/new/choose). Modranth speaks English so far: [translate it](CONTRIBUTING.md#translate) in your browser. Or [build it](CONTRIBUTING.md) yourself, [DESIGN.md](docs/DESIGN.md) shows how it works inside.

## Credits and license

Many extras and the themes are based on [modrinth-extras](https://github.com/creeperkatze/modrinth-extras) by creeperkatze. Thank you! [NOTICE](NOTICE) lists every file. License: [AGPL-3.0-or-later](LICENSE).

The name is "mod rant" with an h on the end. The rant was about the ads.

<details>
<summary>Projects in the pictures</summary>

The pictures show projects from Modrinth (Fabulously Optimized, Sodium, Entity Culling, BetterEnd, Spectrum, Create and others). They belong to their authors, who have nothing to do with Modranth. The large pictures of shaders are from [MakeUp - Ultra Fast](https://modrinth.com/shader/makeup-ultra-fast-shaders) by KDXavier (LGPL-3.0-or-later), [Noble Shaders](https://modrinth.com/shader/noble) by BelmuTM (GPL-3.0-only), [RenderPearl](https://modrinth.com/shader/renderpearl) by Luracasmus, [Arc](https://modrinth.com/shader/arc-shader) by Null, [Mellow](https://modrinth.com/shader/mellow) by TheCMK, [Miniature Shader](https://modrinth.com/shader/miniature-shader) by ukrech (all MIT) and [VanillAA](https://modrinth.com/shader/vanillaa) by vriska (MPL-2.0).

</details>
