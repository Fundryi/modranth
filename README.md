<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
    <img src="docs/images/banner-light.svg" width="1280" alt="Modranth. The Modrinth App without the ads">
  </picture>
</h1>

<div align="center">

**A free add-on for the Modrinth App, the launcher for Minecraft mods. It removes the ads, adds a few things that were missing, and has an MCP server, so your AI can find out why a modpack crashes. No payment, no subscription.**

<a href="https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-windows-dark.svg"><img src="docs/images/download-windows-light.svg" alt="Download for Windows"></picture></a>
<a href="https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-linux-dark.svg"><img src="docs/images/download-linux-light.svg" alt="Download for Linux"></picture></a>
<a href="#macos"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-macos-dark.svg"><img src="docs/images/download-macos-light.svg" alt="Download for macOS"></picture></a>

Also for [Linux on ARM](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz).

Not made by Modrinth.

[![Release](https://img.shields.io/github/v/release/Fundryi/modranth)](https://github.com/Fundryi/modranth/releases/latest)
[![License](https://img.shields.io/github/license/Fundryi/modranth)](LICENSE)

[Website](https://modranth.fundryi.de/) · [Keep the ads?](#you-can-keep-the-ads) · [Install](#install) · [Features](#features) · [MCP server](#mcp-server-let-an-ai-help) · [Is it safe?](#is-it-safe) · [FAQ](#faq)

</div>

<img src="docs/images/before-after.webp" alt="The right side of the Modrinth App. Before: an upgrade link and an ad below the filters. After: more filters in their place.">

Modranth is not a fork. You keep the [Modrinth App](https://modrinth.com/app) you have, Modranth stays when the app updates itself, every feature has its own switch, and you can go back to the original at any time.

The name is "mod rant" with an h on the end. The rant was about the ads.

## You can keep the ads

Mod authors earn money with those ads too: Modrinth gives [75% of its ad money](https://modrinth.com/legal/cmp-info) to the people who make the projects. If you want to keep supporting them that way, leave the ads on and use the rest of Modranth. On Windows and macOS the ad space then stays as Modrinth ships it.

On Linux the app has no paid ads, only a picture for Modrinth's own servers in that place. Keeping it earns mod authors nothing.

Modranth asks you once, when you install it:

| Start with | What you get |
|---|---|
| **Default** | No ads, offers, surveys or news. Most extras are on. This one is preselected |
| **Default, with ads** | The same, but the ads stay. They pay mod authors too |
| **Everything off** | The app stays as it is. You switch on what you want |

You are not stuck with your answer. Everything can be switched on and off later inside the app, one feature at a time.

## Install

You need the Modrinth App, installed the normal way. The same steps with pictures are on [the website](https://modranth.fundryi.de/#install).

### Windows

1. Download **[modranth-windows.exe](https://github.com/Fundryi/modranth/releases/latest/download/modranth-windows.exe)**. It is the same file for x64 and ARM.
2. Double-click the file. Start it the normal way, not as administrator.
   - If Windows says "Windows protected your PC": click **More info**, then **Run anyway**. Windows says that because Modranth is not signed.
3. Pick how to start, then click **Install**. **Default**, **Default, with ads** or **Everything off**. You can change it later in the app.
   - If the window says "Close the Modrinth App": close the app. Modranth goes on by itself.
4. Click **Open the Modrinth App**. The Modranth button is above the settings gear. You can delete the downloaded file.

Or with a command instead of steps 1 and 2: open PowerShell from the Start menu, paste this and press Enter.

```powershell
irm https://modranth.fundryi.de/windows.ps1 | iex
```

It downloads Modranth from GitHub, checks the download, opens the Modranth window and deletes the download when you close it. [Read the script](docs/site/windows.ps1).

<img src="docs/images/installer.webp" width="642" alt="The Modranth window on Windows. At the top a drawing of the Modrinth App without ads, in front of floating islands in the End. Below it are the choices Default, Default, with ads and Everything off, and the Install button">

### Linux

1. Download **[modranth-linux-x64.tar.gz](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-x64.tar.gz)**. On ARM, take **[modranth-linux-arm64.tar.gz](https://github.com/Fundryi/modranth/releases/latest/download/modranth-linux-arm64.tar.gz)**.
2. Unpack it. Click it in your browser's download list. Your file manager unpacks it.
   - If you only see the archive: double-click it. On KDE, click **Extract** first.
3. Double-click the program. The Modranth window opens.
4. Pick how to start, then click **Install**. **Default**, **Default, with ads** or **Everything off**. You can change it later in the app.
   - If the window says "Close the Modrinth App": close the app. Modranth goes on by itself.
5. Click **Open the Modrinth App**. The Modranth button is above the settings gear. You can delete the downloaded files.
6. From now on, start the app from the menu. A `modrinth://` link or a `.mrpack` file usually works too. Started from a terminal or by double-clicking the AppImage, the app runs without Modranth.

Or with a command instead of steps 1 to 3: open a terminal, paste this and press Enter.

```sh
curl -fsSL https://modranth.fundryi.de/linux.sh | bash
```

If the terminal says that it does not know `curl`, as on a new Ubuntu:

```sh
wget -qO- https://modranth.fundryi.de/linux.sh | bash
```

It finds the right file for your computer, downloads it from GitHub, checks it, opens the Modranth window and deletes the download when you close it. [Read the script](docs/site/linux.sh).

### macOS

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

<details>
<summary>Without the Terminal</summary>

1. Download **[modranth-macos.zip](https://github.com/Fundryi/modranth/releases/latest/download/modranth-macos.zip)**. If your browser does not unpack it, double-click it.
2. Drag **Modranth** into Applications and open it there.
3. macOS refuses to open it. Click **Done**. Never press Return: it clicks **Move to Trash**.
4. Open System Settings, then **Privacy & Security**. Scroll down to "Security" and click **Open Anyway** next to Modranth. The button is there for about an hour.
5. Confirm it and enter your password.
6. Go on with step 4 above.

</details>

## Features

Click the Modranth button in the app (three sliders, above the settings gear). It opens a page with a switch for every feature.

With "Default", everything below is on except themes, Snowfall and the experiment "Quiet in the background". "Default, with ads" also leaves "Remove ads" off.

Modranth speaks only English for now. Every text can be translated, and it then follows the language you picked in the Modrinth App. [Help translate](CONTRIBUTING.md#translate), you don't have to program for it.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/page.webp">
  <img src="docs/images/demo.webp" alt="Modranth in use, sped up: the ads in the Modrinth App burst and are gone, themes recolor the app, a card says why the game crashed and one click fixes it, the crash finder names the mod that crashes, shaders are shown as large pictures, an AI adds a missing mod after a yes, and at the end all 52 features with their switches">
</picture>

<sub>The demo is sped up, waiting times are cut.</sub>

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
| **App size** | Makes the whole app bigger or smaller, from 50 to 200 percent: `Ctrl` with plus or minus, or `Ctrl` with the mouse wheel. `Ctrl+0` goes back to 100. On macOS it is `Cmd` |

![The same page in four themes](docs/images/themes.webp)

### Speed

| Feature | What it does |
|---|---|
| **Faster pages** | A project loads as soon as you press on it, and its page no longer waits for the changelogs of all its versions. In Discover, filters and page numbers no longer wait a fixed 0.2 seconds. The start screen goes as soon as your library is there. Each part has its own switch |
| **Smoother scrolling** | Long lists, such as the mods of an instance, scroll more smoothly, because your computer has less to do. The letters on and beside links can look a little different |
| **Quiet in the background** | An experiment, off at first. While the app on Windows shares the command history between your instances, it writes to your disk about once a second. This stops it, and the history is still shared. If the app does not start properly, Modranth turns it off again |

### Project pages

| Feature | What it does |
|---|---|
| **Dependencies** | What a project needs, can use, includes or does not work with, as a list and as a graph. Below the graph you choose which kinds you see |
| **More project details** | Popular modpacks that include the project, whether it is monetized, and install commands to copy |
| **Release activity** | A small chart of the versions from the last 90 days |
| **Changelog on project pages** | A tab with the changes of the newest versions, one below the other. When you come from an instance, it shows only the versions that fit it |
| **Read and compare the code of versions** | Opens the code of a mod or plugin on modsrc.dev, or compares it with the previous version |
| **What is in this modpack** | A tab with every mod, resource pack and shader of a modpack, before you install it. When you switch its version, you see what is new, what is gone and what changes |
| **Arrange sidebar cards** | Move or hide the cards that the first two add to the sidebar |

![The page of the modpack Fabulously Optimized with gallery image, release activity, dependencies and the tab with everything inside it](docs/images/project.webp)

![The dependency graph of a project](docs/images/dependencies.webp)

### Your mods

| Feature | What it does |
|---|---|
| **Version check for mods** | Marks mods and data packs that don't support the Minecraft version of your instance. When you update everything at once, you see which ones are disabled and can turn them on in the same step |
| **Check before you play** | Finds mods that are missing, turned off but needed, installed twice, made for another loader or don't work together, and shaders without a shader mod. If there is a fix, a button does it or shows the missing mod |
| **Go back after an update** | Remembers the versions from before an update and brings them back, all at once or one by one. Your worlds and settings stay as they are |
| **What changed since your version** | The update windows show the changes of up to 20 versions you skipped, not only of the newest one |
| **Libraries nobody needs** | Shows how many of your mods need a library, and which libraries may be left over. You can turn those off or delete them |
| **Find the mod that crashes** | Turns half of your mods off, and you say if the game still crashes. After a few rounds one mod is left, or a few that need each other. If your answers do not fit together, it names none. At the end you put everything back |
| **Numbers in the mod list** | Shows how many mods, resource packs and so on you have, how many updates wait and how big every file is. You can sort by size |
| **More filters in the mod list** | "Add filter" also filters by author and by when you added a mod. The other features here add their tags to the same menu: not for this instance, something to fix, needed by other mods, may be left over, archived, old, with a note |
| **Your own notes on mods** | A short note on a mod, for example why it is off. It survives updates of the mod |
| **Open a mod's settings** | A new entry in the menu of a mod opens its settings file in the editor of the app. A mod with several files has an entry for each, with more than four the folder opens. It is only there when Modranth finds a file |
| **Old and archived mods** | Marks what is archived on Modrinth or had no new version for two years or more. Many of them still work fine |
| **Unfreeze with one click** | The lock of a frozen project is a button that unfreezes it. A filter shows only the frozen ones, and the window for all updates says how many it leaves out |

![The mod list of an instance: an update that can be undone, a mod that needs another one, libraries that may be left over, sizes, tags and notes](docs/images/instance.webp)

### Your instances

| Feature | What it does |
|---|---|
| **World backups** | Backs up a world with one click, shows its backups and brings one back as a new world, also when the world itself is gone. It never overwrites a world. Every backup is a full copy, so big worlds take space |
| **Ready for a newer Minecraft?** | Pick a newer Minecraft version and see which of your mods and data packs are ready for it. One click makes a copy of the instance on that version. Mods that are not ready or not from Modrinth are turned off in the copy. Your instance stays as it is |
| **Keep your settings at a modpack update** | An update or a repair of a modpack puts its settings files over yours. This keeps yours, shows what was replaced, and brings back the ones you pick |
| **Find instances by mod** | Type the name of a mod into the search of your library and see every instance that has it. Resource packs, shaders and data packs count too |
| **Compare two instances** | Shows what another instance has and this one does not, and adds it together with what it needs. Files that are not from Modrinth are only shown |
| **Add a whole collection** | Adds the projects of a Modrinth collection to an instance, as far as they fit. Paste the link of a public one, or pick one of yours if you are signed in |
| **Copy logs and mod lists** | Copies a log or your mod list and uploads nothing. In a log, two arrows jump from error to error |
| **Playtime and favorites in the library** | Every card shows how long and when you last played. A star puts the instance into your favorites |
| **Better export** | "Export modpack" remembers what you picked last time. "For a server" leaves out what only a player needs. It warns you when a file can hold a login |

![The backups of a world with date and size, each with a button that brings it back as a new world](docs/images/worlds.webp)

![The library, searched for the mod Sodium: every card shows which version of it is inside, how long and when it was last played, and two have a star](docs/images/library.webp)

### Minecraft itself

| Feature | What it does |
|---|---|
| **Why did it crash?** | After a crash, a card says in plain words what happened, shows the line of the log that proves it, and has a button for the next step. When it is not sure, it says so |
| **Make this instance faster** | Shows the speed mods that fit your version. Safe ones are ticked, risky ones are not and say why. It can also lower the render distance and turn off the shadows under mobs, but not yet on Minecraft 26.4. One click takes it back, only settings files the new mods made stay |
| **Java and memory help** | Says when an instance has too little or too much memory, or a Java that Minecraft does not start with, and changes it with one click. If your PC has two graphics cards, a switch lets the game use the strong one, on Windows and Linux |
| **Pack order and shader** | Put your resource packs in order and pick the shader before the game starts. The shader needs Iris, Oculus or OptiFine |
| **Tell me when the game is ready** | Shows how long the game still loads and tells you when the main menu is there. The time comes from earlier starts, so the first two have none. For Minecraft 1.16 and newer |

![After a crash, a card says that Traveler's Backpack needs a newer Fabric API, shows the line of the log and has a button that updates it](docs/images/crash.webp)

![The window Make this instance faster: safe speed mods are ticked, a risky one is not and says why](docs/images/faster.webp)

### Discover

| Feature | What it does |
|---|---|
| **Picture view in Discover** | A button next to the sorting shows large pictures instead of the list, for every kind of project on its own. If a project has more pictures, arrows or a swipe show the next one. Good for shaders and resource packs |
| **Discover remembers where you were** | Filters, sorting and "Hide already installed" stay when you change the tab or come back. "Back" returns to the same place in the list |
| **Turn off and remove in Discover** | Projects you already have get buttons to turn them off or remove them, in Discover and on their page, when you come from an instance |
| **Several at once** | Tick several projects and add all of them to your instance with one click, together with what they need |

![Shaders in Discover with large pictures, and a button that clears all filters](docs/images/discover.webp)

### Your account

These two need a Modrinth login.

| Feature | What it does |
|---|---|
| **Notification bell** | Your unread Modrinth notifications, in the title bar |
| **Follow and save from the Discover page** | A button on every project in the list, to follow it or put it into one of your collections |

### Extras

| Feature | What it does |
|---|---|
| **Quick search** | Press `Ctrl+K` (`Cmd+K` on macOS) on any page to find projects, your instances and the pages of the settings, or paste a Modrinth link to open it. While a window is open, the back and forward buttons of the mouse no longer change the page behind it |
| **Snowfall** | It snows. |

![Quick search for "memory": one of your instances, a page of the settings, and projects from Modrinth](docs/images/search.webp)

## MCP server: let an AI help

Modranth has an MCP server for the Modrinth App. MCP is the way AI programs such as Claude, Codex or Cursor use other programs. Your game crashes and you don't know why? Tell your AI: "My game crashes, can you help me?" Then it can:

- **Find the cause.** It reads the logs of the crash and tells you what went wrong and, where the logs show it, which mod it was.
- **Try the game.** It starts the game, watches if it gets to the main menu, or into the world or onto the server where it crashed, and can close it again.
- **Fix your mods.** It turns mods on or off, and adds, updates or removes them, also from a file on your computer. It does the same with resource packs, shaders and the data packs of a world. For a single mod of a modpack it has to take the instance out of the modpack first. The mods stay, but there are no more updates of the modpack.
- **Search when the logs say nothing.** It turns half of your mods off and tests, until one mod is left, or a few that need each other, and checks that once more. If the answers do not fit together, it names none. At the end all mods are on again.
- **Set up instances.** It makes a new one, installs or updates a modpack, copies, repairs or deletes one, or changes name, memory, Java, Minecraft or loader. It also puts a shortcut on your desktop, opens a folder, deletes old logs or stops an installation that hangs.
- **Work with other launchers.** It brings instances over from CurseForge, Prism Launcher, MultiMC, ATLauncher and GDLauncher, without their Java and memory settings. It also saves an instance as an `.mrpack` file, which Prism Launcher, MultiMC and ATLauncher open.
- **Look after worlds.** It backs up, renames and deletes them, and brings a backup back as a new world beside the others. Before it deletes a world, it makes a backup.
- **Look after your server list.** It adds, changes and removes servers and tells you if one is online. It does not see the addresses you saved.
- **Help with the login.** It finds out why signing in fails, opens the sign-in window, switches accounts and signs them out. You sign in yourself.
- **Use your accounts.** It changes your collections and follows on Modrinth, reads the news about projects you follow, and changes your skin and cape.
- **Change settings and scripts.** It finds, reads and changes settings of the game, the mods, the shaders, the Modrinth App and Modranth, and scripts such as those of KubeJS, and sees which keys are bound twice.
- **Set a start command.** That is something your computer does by itself every time you start an instance, or after you close the game. Most players never need one. You could say: "Show my FPS in the game with MangoHud" or "Use the strong graphics card of my laptop" (both on Linux), or "Copy my worlds to my other disk before every start". In the app these are the launch hooks and environment variables.

**Put back** undoes what it changed in mods, scripts and settings, all of it or only the last change. What you or the game changed since then stays. A deleted instance is gone for good. All eighteen tools and the setup for the common AI programs are on [the page of the MCP server](https://modranth.fundryi.de/mcp/).

The MCP server is off until you switch it on:

1. In the Modrinth App, open the Modranth page and switch on **Turn on the MCP server**.
2. Click **Copy text for your AI** and paste it into your AI program. The text tells it how to connect. If that does not work, pick your program below the button and do what it says there.
3. Leave the Modrinth App open and tell the AI what is wrong. To start the game, you have to be signed in to Minecraft in the app.

**The app asks you first.** Before an AI starts or changes an instance, a question appears in the app. Your yes counts for that one instance, until you close the app. Only what the app shares between instances, such as the settings of the game or resource packs, and a Java it installs reach your other instances too. Before it makes new instances, it asks once, and so it does for the settings of the app and for the features of Modranth. Looking needs no question: the AI sees your instances, mods, worlds, servers, logs, scripts and settings files, and of your accounts the names, skins, collections, follows and news, never a password or login key.

**You choose what it may do.** Under **What an AI may do**, in the same place, are 25 things. Set each to always allow, ask or never, for all your instances. At first they ask, and only unpacking zip files and making folders is off.

**For the risky things it asks every time,** until you always allow them: deleting an instance, opening the sign-in window, switching or signing out an account, closing a game you started, changing the Java path or start arguments, setting a start command or environment variables, lowering the protection around the game, adding a file from your computer, exporting files with passwords in them, unpacking zip files and making folders once you have allowed that, and changing your Modrinth collections, what you follow, your skin or your cape. A start command then runs at every start, and **Put back** removes it but does not undo what it did. Mods, scripts and commands are code, so allow only what you trust.

**Think twice before you stop the questions.** With **Always allow** for a risky thing, or with **Skip the permission question** for everything at once, an AI can delete an instance with all its worlds and backups, and nothing brings them back. It can switch your accounts or sign them out. It can set a start command, a program that can do anything on your computer that you can. Only what is set to never stays off.

**What leaves your computer.** Modranth uploads none of your files. Modrinth sees what the AI searches for and which mods it checks. But most AI programs send what they read to the company behind them, and here that is the names of your accounts, instances, mods, worlds, servers, collections and skins, the projects you follow, and parts of your logs, scripts and settings files. Modranth replaces login data, the name of your computer user, your Minecraft name and IP addresses in these files where it recognizes them, and also passwords, keys, tokens and the addresses of your servers. It cannot recognize every one, so look at what you typed into the settings of a mod if it must stay secret.

An AI can be wrong, and so can the crash reader. Before you play a world you care about with changed mods, make a backup of it. Before an AI updates or repairs a modpack, the app copies the instance, so the settings files you changed are not lost.

## Is it safe?

Modranth loads its own code into an app that knows your login, so you should ask.

**What it changes on your computer.** Modranth keeps its files in `%LOCALAPPDATA%\modranth` on Windows, usually `~/.local/share/modranth` on Linux and `~/Library/Application Support/modranth` on macOS. On Windows it also puts one file, `pdh.dll`, into the app's folder and adds itself to the Start menu, to Installed apps and to your `PATH`. On Linux it adds menu entries, an icon and the command `~/.local/bin/modranth`, and it opens `modrinth://` links and `.mrpack` files if no other program does. On Windows and Linux the app's own files are not changed, and Modranth needs no administrator rights. There is no service and nothing in autostart. The update check runs beside the app for a moment and ends by itself. Some features start Modranth's own program for a moment in the same way: to read the logs after a crash, to look into your mod files, to list the names of files, to see which graphics cards your PC has, to list the backups of your worlds, to check the free space for a world, to bring a world back, and to copy the settings files an update of a modpack is about to replace. If you connect an AI program, that program starts `modranth mcp`, which ends together with it.

**One Windows setting.** If you switch on "Use the strong graphics card", Modranth writes that choice for this Java into your own part of the Windows registry, the place where Windows keeps it too. It counts for every program that uses this Java. It stays when you turn the feature off or uninstall Modranth, so switch it off there first.

**On macOS it does change the app.** It adds an entry to the app's program that loads Modranth. That breaks Modrinth's signature, so Modranth signs the app again, locally on your Mac. macOS may then ask once more for permissions you gave the app before. The original is kept, about 112 MB, and comes back when you uninstall. If Modranth can't find the app then, or the app has another version, it keeps the original instead of deleting it. Other users of the same Mac start the changed app too, but without Modranth.

**What it changes in your instances.** Nothing by itself. These features change something, and only after you click:

- **Version check for mods** turns disabled mods and data packs on after an update, but only the ones marked "Turns on" in the update window. If you use the switch there for all of them, the window remembers that for the next update.
- **Go back after an update** brings the old versions back.
- **Check before you play** fixes a problem it found: it turns a mod on or off, removes a file that is there twice after asking again, gets the file for your loader or adds a shader mod.
- **Why did it crash?** updates a mod or turns it on or off.
- **Libraries nobody needs** turns off or deletes the libraries you pick.
- **Find the mod that crashes** turns mods off and on again while you search, and at the end you put everything back.
- **Turn off and remove in Discover** turns off or removes that one project.
- **Compare two instances**, **Add a whole collection** and **Several at once** add the projects you choose and what they need.
- **Make this instance faster** adds the speed mods you tick and what they need, and changes the render distance and the shadows under mobs in the settings of the game. "Undo" removes only what it added. Settings files these mods made stay.
- **Java and memory help** changes the memory or the Java of that one instance, and lets the app install a Java it does not have. On Linux the choice of the graphics card is kept in environment variables of the instance.
- **Pack order and shader** changes the list of resource packs in `options.txt` and the shader in the settings of Iris, Oculus or OptiFine, nothing else in these files. If instances share their packs, the app gives the new order to all of them.
- **Keep your settings at a modpack update** writes the settings files back that you pick. You can undo that.
- **World backups** puts a backup into the folder `backups` of the instance, brings one back as a new world, or deletes the backup you pick. It never overwrites or deletes a world.
- **Ready for a newer Minecraft?** makes a copy of the instance with its worlds and changes only the copy.
- **Unfreeze with one click** unfreezes that one project.
- **Playtime and favorites in the library** puts the instance into your favorites or takes it out.

**App size** changes no instance, but one setting of the app: its zoom.

If you switch on the [MCP server](#mcp-server-let-an-ai-help), an AI program can do more after you said yes in the app or chose to always allow it: start and close your game, make, import, export and delete instances, and change mods, settings, scripts, worlds, servers and Java. For the risky things the app asks every time, unless you always allow them. It can also change the settings of the app and of Modranth, with a permission for each.

Modranth uses the app's own functions for all of it, with two exceptions: a world you bring back is unpacked by Modranth itself, and a zip that you let an AI unpack is copied into the instance by Modranth.

**What it remembers.** The history of updates stays on your computer, and so do your notes on mods, unless an AI reads them through the MCP server. When an update or a repair of a modpack starts, "Keep your settings" copies its settings files into Modranth's folder and keeps those you may have changed. They stay on your computer too, and go when you have decided, when you delete the instance or when you uninstall Modranth.

**What is in a copied log.** The app takes your login data out of a live log before Modranth gets it. Modranth also replaces login data, the name of your computer user, your Minecraft name and IP addresses where it recognizes them. Nothing is uploaded. Still, look over a log before you post it.

**What it never touches.** The app's database.

**Your worlds.** No feature changes, overwrites or deletes a world you have. "World backups" copies one or adds one from a backup, and "Ready for a newer Minecraft?" copies them with the instance, each after your click. Mods you add, remove or update can still change a world when you play it, so make a backup first. With the MCP server more is possible: if you allow it, an AI can start the game in a world, change its data packs, change the settings mods keep in it, back it up, bring a backup back beside it, rename it, and delete it after a backup.

**Your Modrinth account.** Only two features can change something there, and only when you click: "Follow and save from the Discover page", and "Mark as read" in the notification bell. Both work through the app's own login. With the MCP server, an AI can also switch or sign out an account, and change your collections, your follows and your skin, if you allow it.

**What it loads from the internet.** When the app starts it asks GitHub whether there is a new Modranth, and loads the list of changes if there is. It downloads the new version when you click "Update and restart", or by itself if you switched on "Install updates automatically". The Modranth window also asks when you open it. Many features load project data, lists of versions and pictures from Modrinth, and the Modranth page says for each one what it loads. For that, Modrinth sees which mods they ask about. "Pack order" also loads a small part of a file, the description of a resource pack, while its window is open. If you are logged in, the notification bell loads your notifications from there too, "Follow and save" loads what you follow and your collections, and "Add a whole collection" loads your collections when you open it. What you type into Quick search is sent there to search. With "Find instances by mod" the same is true for the search of your library. So is what an AI searches for through the MCP server and which mods it checks. Mods, Minecraft and Java are downloaded by the app, after your click, and Java comes from Azul. There is no telemetry.

**What you have to trust.** The script runs inside the app's page, so it could reach what that page can reach, your login included. Modranth's code keeps its features away from the login, but you only have our word and the source for that. So download it only from [the releases of this repository](https://github.com/Fundryi/modranth/releases/latest). GitHub shows a SHA-256 checksum next to every file there. Or [build it yourself](CONTRIBUTING.md#build-the-program).

Modranth compares every update with the SHA-256 checksum in the same GitHub release and refuses a file that does not match. That catches damaged downloads. It does not protect you if someone takes over our GitHub account, because the updates come from there. You decide about each update, unless you switch on "Install updates automatically". The install commands check your first download too. If you download the file yourself, take it from the right place.

The command for macOS also skips Apple's check of downloaded programs, which Modranth cannot pass without a paid Apple account.

[SECURITY.md](.github/SECURITY.md) has the longer version, and tells you how to report a security problem privately.

## Update, repair, uninstall

When there is a new version, the app tells you. **See what's new** shows what changed, and **Update and restart** does the rest. You can also look yourself: **Check for updates** on the Modranth page, under Updates.

If you switch on **Install updates automatically** there, it happens by itself when the app starts. It counts down before the restart, and **Later** stops it. The app never restarts while a game is running.

For everything else, open **Modranth** from the Start menu, from the app menu on Linux, or from Applications on macOS. There you find **Repair**, **Turn off** (it stays installed, but the app starts without it) and **Uninstall**. On Windows you can also uninstall it under Settings, Installed apps. On macOS, move Modranth from Applications to the Trash after you uninstalled it.

Uninstalling leaves your Modranth settings in the app. To remove them too, use "Reset all settings" on the Modranth page before you uninstall. Only your notes on mods, the history of updates, ignored problems, an unfinished crash search and what is needed to undo a change stay: for "Put back", for the speed mods and for the graphics card.

When the **Modrinth App** updates itself, you don't have to do anything. Modranth checks the new version at the next start and carries on, or asks you first if you chose that. If an update changed something a feature needs, only that feature switches off, and Modranth tells you. Only if you replace the app by hand on a Mac, open Modranth and click **Repair**.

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

## Systems

| System | State |
|---|---|
| Windows 11, x64 and ARM | Works, same download for both |
| Linux x64: AppImage, deb and rpm | Works |
| Linux on ARM: AppImage, deb and rpm | Works, own download |
| macOS 26 on Intel, macOS 26 and 27 on Apple chip | Works, same download for both |
| Windows 10, macOS 15 and older | Not tested |

Earlier ARM versions for Windows and Linux were tested on GitHub's machines. Modrinth's own AppImage for ARM needs glibc 2.43, which Ubuntu 26.04 has. On an older system, use their deb or rpm.

Tested with the Modrinth App 0.25.1, the features against ads and offers also with 0.25.0, and always signed out of Modrinth. The parts that need a Modrinth login (Notification bell, Follow and save, your own collections, Hosting for your own servers) still need testers. So does the switch for the strong graphics card, which needs a PC with two.

## Contributing

Bug reports, fixes, new features and translations are welcome. You can [translate Modranth](CONTRIBUTING.md#translate) right in the browser, without programming. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to build Modranth and try a change in a few minutes, and [docs/DESIGN.md](docs/DESIGN.md) how it works inside.

## Credits and license

The extras and the color themes are based on [modrinth-extras](https://github.com/creeperkatze/modrinth-extras) by creeperkatze, a browser extension for the Modrinth website. [NOTICE](NOTICE) lists every file.

The pictures show projects from Modrinth (Fabulously Optimized, Sodium, Entity Culling, BetterEnd, Spectrum, Create and others). They belong to their authors, who have nothing to do with Modranth. The large pictures of shaders are from [MakeUp - Ultra Fast](https://modrinth.com/shader/makeup-ultra-fast-shaders) by KDXavier (LGPL-3.0-or-later), [Noble Shaders](https://modrinth.com/shader/noble) by BelmuTM (GPL-3.0-only), [RenderPearl](https://modrinth.com/shader/renderpearl) by Luracasmus, [Arc](https://modrinth.com/shader/arc-shader) by Null, [Mellow](https://modrinth.com/shader/mellow) by TheCMK, [Miniature Shader](https://modrinth.com/shader/miniature-shader) by ukrech (all MIT) and [VanillAA](https://modrinth.com/shader/vanillaa) by vriska (MPL-2.0).

Modranth is licensed under [AGPL-3.0-or-later](LICENSE). It is not affiliated with or endorsed by Modrinth.
