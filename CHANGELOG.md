# Changelog

What changed for people who use Modranth, newest version first.

## 1.9.0

Released: 2026-12-31

### New

- **World backups.** Back up a world with one click, on the page of the instance. A backup comes back as a new world beside the others, also when the world itself is gone. The world you have now is never overwritten.
- **Why did it crash?** After a crash, a card says in plain words what happened, shows the line of the log that proves it, and has a button for the next step. A button that would break another mod is not offered. When it is not sure, it says so. The log stays on your computer, and you need no AI for it.
- **A copy on a newer Minecraft.** "Ready for a newer Minecraft?" now also makes the move: one click copies the instance and moves the mods that are ready. The others are turned off in the copy. Your instance stays as it is.
- **Keep your settings when a modpack updates.** An update or a repair of a modpack puts its settings files over yours. Now you see which of yours were replaced, compare them, and take back the ones you want.
- **Make this instance faster.** See which speed mods fit your version and add them together. Safe ones are ticked, risky ones say why they are not. It can also lower the render distance and turn off the shadows under mobs, but not on Minecraft 26.4 yet. One click takes it back, only settings files the new mods made stay.
- **Several at once.** Tick several projects in Discover and install all of them with one click.
- **What is in this modpack.** A new tab shows every mod, resource pack and shader before you install a modpack. Before you switch its version, you see what is new, what is gone and what changes.
- **Find instances by mod.** Type the name of a mod into the search of your library and see every instance that has it.
- **Java and memory help.** The settings of an instance say when it has too little or too much memory, or a Java that Minecraft does not start with. One click changes it. On Windows and Linux, a PC with two graphics cards gets a switch for the strong one. We could not try that switch on such a PC yet, so tell us if it works.
- **Pack order and shader.** Sort your resource packs and pick the shader before the game starts.
- **App size.** Make the whole app bigger or smaller with `Ctrl` and plus or minus, or with `Ctrl` and the mouse wheel. On a Mac it is `Cmd`.
- **Tell me when the game is ready.** See how long the game still loads, and get a message when the main menu is there. The first two starts have no time yet. For Minecraft 1.16 and newer.
- **Open a mod's settings.** The menu of a mod opens its settings file. If a mod has several, up to four are listed by name. With more, their folder opens.
- **Better export.** "Export modpack" remembers your last picks, can leave out what a server does not need, and warns you when a file can hold a login.
- **Quiet in the background, an experiment.** Since September 2026, a new Modrinth App shares the command history between your instances. On Windows, unless you turned on Developer Mode, it then writes to your disk about once a second for as long as it is open, around 20 MB a minute with 10 instances. This stops it, and the history is still shared. It works deep inside the app, so it is marked as experimental and off until you switch it on.
- **All of this is on,** except the experiment, unless you started with "Everything off". Every feature has its own switch on the Modranth page.

### Better

- **A bad start repairs itself.** If the app does not start properly, Modranth turns off what is marked as experimental and tells you. If it happens twice in a row, all features go off. If the page of the app does not come twice in a row, or a third start goes wrong, Modranth steps aside: the app opens without it, and it only looks for an update of its own.
- **Project pages open faster.** The more versions a project has, the more you gain. On our test computer, the page of Just Enough Items opened in 0.4 seconds instead of 1.2, and Sodium in 0.3 instead of 0.4. That is the first time you open them, in the real app on Linux. Small projects you have opened before are as fast as they were.
- **Long lists scroll more smoothly.** Scrolling through 126 mods takes about half the work, and the library about 40 percent less. That is the new feature "Smoother scrolling". We measured it with the pages of the app in a browser, not in the app itself, so it can differ for you.
- **Modranth itself needs less.** Its own part of the work is a quarter of what it was when you scroll a library with 60 instances, and a third less in a list of 126 mods, measured the same way.
- **Check before you play finds more.** Mods made for another loader, and shaders without a shader mod. If there is a file that fits, one click gets it. If a mod is there twice, you can now remove the extra file, not only turn it off.
- **Quick search finds more.** It also finds your instances and the pages of the settings, and opens a Modrinth link you paste. While a window is open, the back and forward buttons of the mouse no longer change the page behind it. It is on from the start now, unless you switched it off yourself or started with "Everything off".
- **Small buttons show their name.** In a narrow window, the buttons above your mods are only icons. Point at one and it opens with its name.

### Fixed

- **What you hide in Discover stays hidden.** Quick search, "In modpacks" on project pages and the search of the MCP server still showed projects you had hidden, for example those made with AI.
- **A modpack file or a link is opened once.** In rare cases the app could import it twice, or the page could reload again and again.
- **Forge for Minecraft 1.16.5.** After a crash, the MCP server told the AI to choose Java 8 where only Forge 36.2.26 or newer helps.
- **Going back to an old version.** If you closed the window of the update history right after the click, the old version could still be installed.
- **Two projects opened quickly one after the other.** The second page could stay without its versions. This is a fault of the Modrinth App itself, and "Faster pages" now repairs it.

## 1.8.3

Released: 2026-12-30

### New

- **Faster pages.** A project opens sooner, because it loads as soon as you press on it. In Discover, filters and page numbers react faster. The start screen no longer fades out. You find it under "Speed", with a switch for each part.

### Better

- **Modranth itself needs less.** It does about half the work it did before when you open Discover.

## 1.8.2

Released: 2026-12-30

### Fixed

- **Modranth slowed the app down.** Discover and project pages opened slower than without Modranth, most of all on slower computers, and long lists of mods did not scroll smoothly. Now you hardly notice a difference to the app alone. Everything looks and works as before.

## 1.8.1

Released: 2026-12-28

### New

- **You choose what an AI may do.** The settings of the MCP server list 25 things, from "Mods and packs" to "Delete an instance". Set each to "Always allow", "Ask" or "Never". It counts for all your instances.
- **"Always allow" is in the question too.** For example, let your AI start the game without asking, and still be asked before it touches a world.
- **"Skip the permission question" now skips every question.** Also before an AI deletes an instance, uses your accounts or sets a start command, so think twice. What is on "Never" stays off. If you had it on, the risky things still ask until you switch it on again.
- **Undo only the last change.** Click "Put back only the last", or tell your AI. Until now, "Put back" always took back everything the AI had changed.
- **Your server list.** Your AI adds, changes and removes servers, and tells you if one is online and how many people play there. It does not see the addresses you saved.
- **More settings.** For example the window size, the picture of an instance, the settings of the Modrinth App, your shaders, or the theme of Modranth. It can also write your notes on mods.
- **Your collections on Modrinth.** Ask for a collection with all shaders of an instance, or for news about the projects you follow.
- **Skins and capes.** Your AI changes them and saves the old skin first, so you can go back.
- **Small helpers.** It opens a folder, puts a shortcut to a world on your desktop, renames a settings file, deletes old logs, installs another Java, or stops an installation that hangs.
- **Zip files, if you want.** Your AI can unpack a zip into an instance. This is off until you allow it, because a zip can overwrite many files and bring programs with it. "Put back" brings the old files back.

### Better

- **Data packs and shared resource packs.** Your AI can also turn off, update and remove the data packs of a world, after a backup of the world. Resource packs that several instances share it changes in all of them, or only in one.
- **It warns you and no longer refuses.** For example when you want more than half of your memory for the game, a mod that is not marked for your Minecraft, or an update of a mod you froze. If Modrinth no longer has the old version of a mod, Modranth keeps a copy before the update.

## 1.8.0

Released: 2026-12-28

### New

- **Your AI can do much more in the app.** Besides mods, settings and crashes, it now also looks after your accounts, worlds, scripts and Java, and can delete an instance.
- **Help with the login.** If signing in to Minecraft fails, your AI finds out why and opens the sign-in window. You sign in yourself. It can also switch accounts and sign them out. It sees their names, never a password or login key.
- **Other launchers.** It brings instances over from CurseForge, Prism Launcher, MultiMC, ATLauncher and GDLauncher, without their Java and memory settings. It also saves an instance as an `.mrpack` file for others.
- **Worlds and their backups.** It renames and deletes worlds, and brings a backup back as a new world beside the others. Before it deletes a world, it makes a backup.
- **Scripts, Java and your own files.** It changes scripts such as those of KubeJS, sets the Java path and start arguments, and adds mods from a file on your computer. "Put back" undoes that.
- **Single mods of a modpack.** It can update or remove one, but takes the instance out of the modpack first. After that there are no more updates of the modpack, until you use "Put back".
- **Commands for every start.** On Linux it can show your FPS with MangoHud, for example, or use the strong graphics card of your laptop. [Most players never need this](https://modranth.fundryi.de/mcp/#start-commands).

### Better

- **The app asks every time for the risky things,** also when you skip the other questions: deleting an instance, your accounts, closing your game, Java, commands for every start, and files from your computer. A deleted instance is gone for good.
- **Your AI can close your game for a change.** It closes the way you would, so it can save first. Before, you had to close it yourself.

## 1.7.0

Released: 2026-12-28

### New

- **Find a setting by its name.** Your AI finds "render distance" or "auto jump" in the settings files, and sees which keys are bound twice.
- **Ask about stutter.** Your AI looks at memory, render distance, frame limit and lag, and asks you what you see before it changes anything.
- **A copy before a modpack update.** Before an AI updates or repairs a modpack, the app copies the instance. You can delete the copy later.

### Better

- **The crash reader finds the cause more often.** It also blames the wrong mod less often.
- **The search for the mod that crashes checks its result once more.** If the answers do not fit together, it names no mod.
- **Tests where it crashed.** If the game crashed in a world or on a server, your AI tests it there and not only in the main menu.
- **More stays hidden from the AI.** Modranth now also replaces the passwords, tokens and server addresses it recognizes in logs, not only in settings files.

### Fixed

- **"Put back" touches only what the AI left.** What you or the game changed later stays, and the app tells you what it left alone.
- **Stop means stop.** If you stop your AI or switch the MCP server off, it changes nothing more. Only what the app has already begun is finished.
- **Updates that were cut off are finished.** Before, an interrupted update of Modranth could leave its features off.

## 1.6.1

Released: 2026-12-27

### Better

- **One page for the settings.** The settings of Modranth are in "Overview" now, the first entry on the Modranth page. Before, they had their own entry at the bottom of the list.
- **The MCP server has its real name.** It was called "AI helper" before. It stands near the top of "Overview" now, and you switch it on with "Turn on the MCP server".

### Fixed

- **Macs with an Intel processor.** Modranth starts there now. The versions 1.1.0 to 1.6.0 did not start on them and cannot update themselves, so please download this version once by hand. Macs with an Apple chip were not affected.

## 1.6.0

Released: 2026-12-27

### New

- **Your AI can set up whole instances.** It makes a new one, installs a modpack, copies one, and changes the name, memory, Minecraft version or loader. It can also update a modpack, repair an instance and install the Java it needs.
- **The MCP server has its own page.** [What it can do and how to connect your AI](https://modranth.fundryi.de/mcp/).
- **Settings files.** Your AI can read and change the settings of the game and of your mods. Scripts, such as those of KubeJS, it can only read.
- **More than mods.** It also adds resource packs, shaders and data packs, updates everything at once, and keeps a mod at its version if you want.
- **Find problems before you play.** It sees which mods are missing, don't work together, don't fit or are not needed, and what is different between two instances.
- **Test right in a world or on a server.** It can also make a backup of a world first.

### Better

- **"Put back" covers more.** It also brings back settings files, the name, the memory, and the Minecraft, loader or modpack version. What you or the game changed since then stays.
- **Passwords stay hidden.** In settings files, Modranth replaces the passwords, keys and tokens it recognizes before an AI sees them. In logs it also replaces the address of a server you joined.
- **A question for new instances.** The app asks you once before an AI makes, copies or installs any.
- **"Skip the permission question"** is the new name of the option to not be asked. The overview tells you when it is on.

## 1.5.0

Released: 2026-12-26

### New

- **Let an AI help when your game crashes.** An AI program on your computer, for example Claude, Codex or Cursor, can read the logs, tell you the cause, start the game to test it, and fix your mods.
- **Off until you switch it on.** It is on the Modranth page, under "Modranth itself". Click "Copy text for your AI" and paste it into your AI program to connect it.
- **The app asks you first.** Before an AI starts or changes an instance, you say yes or no in the app. Your yes counts for that instance until you close the app.
- **Put back.** One click undoes what an AI changed in the mods of an instance.
- **Modranth uploads nothing.** Your AI program may send what it reads to the company behind it. Modranth replaces login data, your names and IP addresses in the logs where it recognizes them.

## 1.4.0

Released: 2026-12-26

### New

- **More filters in the mod list.** "Add filter" also has "Author", "Added" (today, last 7 days, last 30 days) and "Tag". With "Tag" you see only the mods that don't fit your instance, have something to fix, are needed by others, may be left over, are old or have a note.
- **More than one picture in Discover.** In the picture view you see all pictures of a project: point at one and click the arrows, swipe, or use the left and right keys.

### Better

- **Projects without a main picture** show the first picture of their gallery in the picture view, not an empty pattern.
- **The filter below the dependency graph is easy to read.** What you see is colored and has a border, what is hidden is gray. "Only" is gone: click the other two away.

## 1.3.1

Released: 2026-12-26

### Fixed

- **Windows: the Modrinth App set to "Run as administrator".** Modranth can open the app again. Windows asks you for the rights, as with a double-click.
- **Windows: updates with that setting.** Modranth never updated itself when the app ran as administrator. Now it does. If you use this setting, open Modranth once and click Update to get this version.
- In "Compare" and the other windows of the mod list, a mod or an instance without a picture shows a cube, not an empty square.

## 1.3.0

Released: 2026-12-26

### New

- **Picture view in Discover.** A button next to the sorting switches between the list and large pictures. Every kind of project remembers its own view, so shaders can have pictures and mods the list.
- **Discover remembers where you were.** Filters, sorting and "Hide already installed" stay when you change the tab or come back, and "Back" returns to the same place in the list.
- **Compare two instances.** You see what another instance has and this one does not, and add it with one click, together with what it needs.
- **Add a whole collection.** Paste the link of a Modrinth collection or pick one of yours, and everything that fits goes into your instance.
- **Numbers in the mod list.** How many of each kind you have, how many updates wait and how big every file is. You can sort by size.
- **Copy logs and mod lists** without uploading them. In a log, two arrows jump from error to error.
- **Changelog on project pages.** A tab shows the changes of the newest versions, one below the other.
- **Playtime and favorites in the library.** The cards show how long and when you last played. A star puts an instance into your favorites.
- **Unfreeze with one click.** The lock of a frozen project is a button now. A filter shows only the frozen ones, and "Update all" says how many it leaves out.
- **Modranth can be translated.** It follows the language of the Modrinth App. Only English is there so far, [help with yours](https://github.com/Fundryi/modranth/blob/main/CONTRIBUTING.md#translate).
- All of this is on with "Default" and "Default, with ads".

### Better

- The Modranth page sorts the features for your instances into three groups: "Your mods", "Your instances" and "Discover".
- The buttons above the mod list, such as "History" and "Find a crash", are small icons in most window sizes, because "Compare" and "Copy list" are next to them now. Point at one to read what it does.

## 1.2.0

Released: 2026-12-26

### New

- **Version check for mods.** Mods and data packs that don't support the Minecraft version of your instance get a tag in its content list, like "Only for 26.3".
- **"Update all" shows what is disabled**, and which updates support your version. You can turn the disabled ones on in the same step, one by one or all at once.
- **Go back after an update.** One click brings back the versions you had before, for all mods or for one. "History" above the mod list shows your earlier updates.
- **Check before you play.** A line above the mod list tells you when a mod is missing, turned off but needed, installed twice or doesn't work with another one. A button fixes it.
- **Find the mod that crashes.** Modranth turns half of your mods off and you say if the game still crashes. After a few rounds one mod is left, and everything is put back as it was.
- **Ready for a newer Minecraft?** Pick a version and see which of your mods and data packs are ready for it.
- **What changed since your version.** The update windows show the changes of every version you skipped, not only of the newest one.
- **Turn off and remove in Discover.** Projects you already have in your instance get both buttons, in the list and on their page.
- **Libraries nobody needs.** You see how many of your mods need a library. The ones that may be left over can be turned off or deleted.
- **Your own notes on mods**, for example why one is off. They stay on your computer.
- **Old and archived mods get a tag**, with the date of their last version.
- All of this is on with "Default" and "Default, with ads". Every feature has its own switch.

## 1.1.1

Released: 2026-12-25

### Better

- **Themes come off at once.** "Everything off" also takes the color theme off, and switching themes off no longer needs a reload. Snowfall switches without a reload too.
- **"Default" and "Default, with ads" keep the theme you picked.** Until now they switched it off.
- **Switches that are off are easy to see**, in the app's own colors and in all 39 themes. They have the same shape as on the website, and the knob gives way when you press it.
- **Quick search and the dependency graph close softly** instead of vanishing, and the release chart draws itself in. If your system is set to reduce motion, nothing moves.
- With the keyboard you now see which theme tile you are on.
- The Modranth window, the app and the website now use the same words for the three starting points.

## 1.1.0

Released: 2026-12-24

### New: macOS

- Modranth now runs on macOS, on Macs with an Apple chip or an Intel processor. Every feature is there, and it stays when the Modrinth App updates itself.
- One command in the Terminal installs it. If you download it with the browser instead, macOS refuses to open it the first time. The [readme](https://github.com/Fundryi/modranth#macos) shows both ways.
- On a Mac, Modranth has to change the Modrinth App itself. macOS allows that once you switch on Modranth under App Management. The window opens that page for you and goes on by itself. Modranth keeps the original and puts it back when you uninstall.

## 1.0.1

Released: 2026-12-24

### New

- **Filter in the dependency graph**: click "Required", "Optional" or "Embedded" below the graph to hide or show those lines. Point at the number next to a name and click "Only" to see just that type. The list on the right follows.

### Fixed

- The first theme you pick shows at once. Before, the app had to reload.
- "Notification bell" and "Follow and save" now say that you need to sign in to Modrinth. Before, they said "On and working" while you were signed out.
- Quick search with "All" says which page it opens.
- After an update, the Modranth window shows the new version at the bottom.
- If you choose a wrong file as the Modrinth App, the message no longer ends with "(product name: unknown)".
- On Linux, an install that was stopped very early no longer leaves empty folders behind.

## 1.0.0

Released: 2026-12-24

The first public version, for the Modrinth App 0.25.

### Installing

- One window installs, updates, repairs and removes Modranth, and can turn it off without removing it. You don't need a terminal.
- You choose how to start. **Default** has no ads, offers or news and most extras on. **Default, with ads** is the same, but the ads stay. With **Everything off** you switch on what you want.
- It runs on Windows 11 (x64 and ARM) and on Linux with the deb, the rpm or the AppImage (x64 and ARM). macOS is not ready yet and comes in a later version.
- Modranth looks for a new version once a day and uses it from the next start of the app. It compares every download with the checksum of the release. You can switch the automatic update off.
- When the Modrinth App updates itself, Modranth stays. If a feature no longer fits the new version, only that feature switches off, and Modranth tells you.

### The Modranth page in the app

- A full page with a switch and an explanation for every feature. The button is above the settings gear.
- Export your settings as text and import them on another computer.
- Copy a report for an issue. It has no file paths or account name in it.
- Start the app once without Modranth, to see where a problem comes from.

### Ads and offers

- **Remove ads**, and the questions about ad consent.
- **Remove Modrinth+ links** that ask you to upgrade.
- **Remove Modrinth Hosting**: the button, the server list and the offers. You can keep the button and the list if you rent a server.
- **Remove surveys and the Pride fundraiser**.
- **Remove news**.

### Look

- **Themes and accent color**: 39 color themes for the whole app, an accent color, or both.
- **Gallery image behind the project header**.

### Project pages

- **Dependencies**: what a project needs, can use, includes or does not work with, as a list and as a graph.
- **More project details**: popular modpacks that include the project, whether it is monetized, and install commands to copy.
- **Release activity**: a small chart of the versions from the last 90 days.
- **Read and compare the code of versions** on modsrc.dev.
- **Arrange sidebar cards**: move or hide the cards that "Dependencies" and "More project details" add.

### Your account

- **Notification bell**: your unread Modrinth notifications in the title bar.
- **Follow and save from the Discover page**: a button on every project in the list.

### Extras

- **Quick search**: press `Ctrl+K` on any page.
- **Snowfall**.

### Good to know

- Windows warns you the first time you open Modranth, because it is not signed with a paid certificate. The [readme](https://github.com/Fundryi/modranth#install) shows what to click.
- Modranth does not install while Smart App Control is on or in evaluation mode.
- On Linux, start the app from the menu. From a terminal or with a double-click on the AppImage it runs without Modranth.
