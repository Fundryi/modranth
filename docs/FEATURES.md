# All features of Modranth

Click the Modranth button in the app (three sliders, above the settings gear). It opens a page with a switch for every feature.

With "Default", everything below is on except themes, Snowfall and the experiment "Less disk writing". "Default, with ads" also leaves "Remove ads" off.

Modranth speaks only English for now. Every text can be translated, and it then follows the language you picked in the Modrinth App. [Help translate](../CONTRIBUTING.md#translate), you don't have to program for it.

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

![The same page in four themes](images/themes.webp)

### Speed

| Feature | What it does |
|---|---|
| **Faster pages** | A project loads as soon as you press on it, and its page no longer waits for the changelogs of all its versions. In Discover, filters and page numbers no longer wait a fixed 0.2 seconds. The start screen goes as soon as your library is there. Each part has its own switch |
| **Smoother scrolling** | Long lists, such as the mods of an instance, scroll more smoothly, because your computer has less to do. The letters on and beside links can look a little different |
| **Less disk writing** | An experiment, off at first. While the app on Windows shares the command history between your instances, it writes to your disk about once a second. This stops it, and the history is still shared. If the app does not start properly, Modranth turns it off again |

### Project pages

| Feature | What it does |
|---|---|
| **Dependencies** | What a project needs, can use, includes or does not work with, as a list and as a graph. When you come from an instance, it is the version that fits it. Below the graph you choose which kinds you see. The last line of the card says how many mods build on this one, and a click lists them in Discover |
| **More project details** | Popular modpacks that include the project, whether it is monetized, and install commands to copy |
| **Release activity** | A small chart of the versions from the last 90 days |
| **Changelog on project pages** | A tab with the changes of the newest versions, one below the other. When you come from an instance, it shows only the versions that fit it |
| **Read and compare the code of versions** | Opens the code of a mod or plugin on modsrc.dev, or compares it with the previous version |
| **What is in this modpack** | A tab with every mod, resource pack and shader of a modpack, before you install it. When you switch its version, you see what is new, what is gone and what changes |
| **Arrange sidebar cards** | Move or hide every card in the sidebar, the app's own too. Your order applies to every project page |

![The page of the modpack Fabulously Optimized with gallery image, release activity, dependencies and the tab with everything inside it](images/project.webp)

![The dependency graph of a project](images/dependencies.webp)

### Your mods

| Feature | What it does |
|---|---|
| **Version check for mods** | Marks mods and data packs that don't support the Minecraft version of your instance. When you update everything at once, you see which ones are disabled and can turn them on in the same step |
| **Check before you play** | Finds mods that are missing, turned off but needed, installed twice, made for another loader or don't work together, and shaders without a shader mod. If there is a fix, a button does it or shows the missing mod |
| **Go back after an update** | Remembers the versions from before an update and brings them back, all at once or one by one. Your worlds and settings stay as they are |
| **What changed since your version** | The update windows show the changes of up to 20 versions you skipped, not only of the newest one |
| **Libraries nobody needs** | Shows how many of your mods need a library, and which libraries may be left over. You can turn those off or delete them |
| **Needed mods** | Turn off a mod that others need, and you see which ones and can turn them off together |
| **Find the mod that crashes** | Turns half of your mods off, and you say if the game still crashes. After a few rounds one mod is left, or a few that need each other. If your answers do not fit together, it names none. At the end you put everything back |
| **Numbers in the mod list** | Shows how many mods, resource packs and so on you have, how many updates wait and how big every file is. You can sort by size |
| **More filters in the mod list** | "Add filter" also filters by author and by when you added a mod. The other features here add their tags to the same menu: not for this instance, something to fix, needed by other mods, may be left over, archived, old, with a note |
| **Your own notes on mods** | A short note on a mod, for example why it is off. It survives updates of the mod |
| **Open a mod's settings** | A new entry in the menu of a mod opens its settings file in the editor of the app. A mod with several files has an entry for each, with more than four the folder opens. It is only there when Modranth finds a file |
| **Old and archived mods** | Marks what is archived on Modrinth or had no new version for two years or more. Many of them still work fine |
| **Unfreeze with one click** | The lock of a frozen project is a button that unfreezes it. A filter shows only the frozen ones, and the window for all updates says how many it leaves out |

![The mod list of an instance: an update that can be undone, a mod that needs another one, libraries that may be left over, sizes, tags and notes](images/instance.webp)

### Your instances

| Feature | What it does |
|---|---|
| **World backups** | Backs up a world with one click, shows its backups and brings one back as a new world, also when the world itself is gone. It never overwrites a world. Every backup is a full copy, so big worlds take space |
| **World tools** | Every world shows its size. Its menu copies the seed or makes a second copy of the world, and a ZIP file with a world comes in with one click. It never overwrites a world |
| **Recycle bin** | A deleted instance stays for 30 days with its worlds, mods and settings, and comes back with one click. Its playtime then starts at zero. Until the 30 days are over it takes up space, and you can empty the bin at any time. Uninstalling Modranth leaves the bin in the folder `profiles/.modranth-bin` of the app, so empty it first if you don't need it |
| **Second copy** | A second copy of an instance for another account, so that both can play the same pack at the same time. Worlds, screenshots, backups and logs come along only if you tick them |
| **Instance account** | Pick the Minecraft account an instance always plays with, or one just for the next start. Your usual account stays the one it was. When you start two games, the second waits until the first has loaded, because two that load together can crash |
| **Ready for a newer Minecraft?** | Pick a newer Minecraft version and see which of your mods and data packs are ready for it. One click makes a copy of the instance on that version. Mods that are not ready or not from Modrinth are turned off in the copy. Your instance stays as it is |
| **Keep your settings at a modpack update** | An update or a repair of a modpack puts its settings files over yours. This keeps yours, shows what was replaced, and brings back the ones you pick |
| **Find instances by mod** | Type the name of a mod into the search of your library and see every instance that has it. Resource packs, shaders and data packs count too |
| **Compare two instances** | Shows what another instance has and this one does not, and adds it together with what it needs. Mods that don't work with one you have are marked, and "Add all" leaves them out. Files that are not from Modrinth are only shown |
| **Add a whole collection** | Adds the projects of a Modrinth collection to an instance, as far as they fit. Paste the link of a public one, or pick one of yours if you are signed in. Mods that don't work together are marked before you add them |
| **Copy logs and mod lists** | Copies a log or your mod list and uploads nothing. In a log, two arrows jump from error to error |
| **Playtime and favorites in the library** | Every card shows how long and when you last played. A star puts the instance into your favorites |
| **Better export** | "Export modpack" remembers what you picked last time. "For a server" leaves out what only a player needs. It warns you when a file can hold a login |

![The backups of a world with date and size, each with a button that brings it back as a new world](images/worlds.webp)

![The library, searched for the mod Sodium: every card shows which version of it is inside, how long and when it was last played, and two have a star](images/library.webp)

### Minecraft itself

| Feature | What it does |
|---|---|
| **Why did it crash?** | After a crash, a card says in plain words what happened, shows the line of the log that proves it, and has a button for the next step. When it is not sure, it says so |
| **Make this instance faster** | Shows the speed mods that fit your version. Safe ones are ticked, risky ones are not and say why. It can also lower the render distance and turn off the shadows under mobs, but not yet on Minecraft 26.4. One click takes it back, only settings files the new mods made stay |
| **Java and memory help** | Says when an instance has too little or too much memory, or a Java that Minecraft does not start with, and changes it with one click. If your PC has two graphics cards, a switch lets the game use the strong one, on Windows and Linux. On Windows that choice stays after you uninstall Modranth, so switch it off first |
| **Pack order and shader** | Put your resource packs in order and pick the shader before the game starts. The shader needs Iris, Oculus or OptiFine |
| **Tell me when the game is ready** | Shows how long the game still loads and tells you when the main menu is there. The time comes from earlier starts, so the first two have none. For Minecraft 1.16 and newer |

![After a crash, a card says that Traveler's Backpack needs a newer Fabric API, shows the line of the log and has a button that updates it](images/crash.webp)

![The window Make this instance faster: safe speed mods are ticked, a risky one is not and says why](images/faster.webp)

### Discover

| Feature | What it does |
|---|---|
| **Picture view in Discover** | A button next to the sorting shows large pictures instead of the list, for every kind of project on its own. If a project has more pictures, arrows or a swipe show the next one. Good for shaders and resource packs |
| **Discover remembers where you were** | Filters, sorting and "Hide already installed" stay when you change the tab or come back. "Back" returns to the same place in the list |
| **Turn off and remove in Discover** | Projects you already have get buttons to turn them off or remove them, in Discover and on their page, when you come from an instance |
| **Filter by downloads** | A menu next to the sorting hides everything below 1,000, 10,000, 100,000 or 1 million downloads. It is green while it is on, because it also hides good new projects, and off again after a restart |
| **Several at once** | Tick several projects and add all of them to your instance with one click, together with what they need. It warns you when two of them don't work together |

![Shaders in Discover with large pictures, and only those with 100,000 downloads or more](images/discover.webp)

### Your account

The bell and "Follow and save" need a Modrinth login, offline accounts need a Minecraft account that is signed in.

| Feature | What it does |
|---|---|
| **Offline accounts** | Adds a name you can play with next to your real account, for example for a second player on the same PC. It works in single player, in LAN worlds and on servers that don't check accounts |
| **Notification bell** | Your unread Modrinth notifications, in the title bar |
| **Follow and save from the Discover page** | A button on every project in the list, to follow it or put it into one of your collections |

### Extras

| Feature | What it does |
|---|---|
| **Quick search** | Press `Ctrl+K` (`Cmd+K` on macOS) on any page to find projects, the people who make them, your instances and the pages of the settings, or paste a Modrinth link to open it. While a window is open, the back and forward buttons of the mouse no longer change the page behind it |
| **Snowfall** | It snows. |

![Quick search for "memory": one of your instances, a page of the settings, and projects from Modrinth](images/search.webp)
