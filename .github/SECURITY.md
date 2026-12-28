# Security

## Report a problem

Report it privately: [open a security report](https://github.com/Fundryi/modranth/security/advisories/new). Only you and the maintainers can read it. Please don't open a public issue or pull request for it.

Tell us what someone could do with it and how to reproduce it. Add the text from **Copy report**, on the Modranth page in the app or in the Modranth window. We answer in the report, fix the problem in a new release, and publish the report once that release is out. If you want to be credited, say how.

Only the newest release gets fixes. Please check that the problem is still there in [that one](https://github.com/Fundryi/modranth/releases/latest).

## What counts

A security problem in any of these belongs in a private report:

- the program that installs, repairs and removes Modranth
- the update: how a new version is found, downloaded, checked and put in place
- the library that is loaded into the app (`pdh.dll` on Windows, `libmodranth.so` on Linux, `libmodranth.dylib` on macOS)
- the script `modranth.js` and its features, for example when text from a project page is run as code, or when something gets at your Modrinth login
- the MCP server: when a web page, another computer or another user of your computer can use it, when it starts or changes something without the question in the app, when it does more than you said yes to, when it does something that has to be asked every time without asking, or when a password, a login key or your names get out through a log

A feature that stopped working after an app update is a [normal issue](https://github.com/Fundryi/modranth/issues/new/choose). Problems in the Modrinth App itself, without Modranth, belong to [Modrinth](https://modrinth.com/legal/security).

## What Modranth changes on your computer

| | Its own folder | Outside that folder |
|---|---|---|
| Windows | `%LOCALAPPDATA%\modranth` | `pdh.dll` in the app's folder, an entry in the Start menu, one in Installed apps, and its folder on your `PATH` |
| Linux | usually `~/.local/share/modranth` | three menu entries (the Modrinth App with Modranth, one for `.mrpack` files, and Modranth itself), the icon `~/.local/share/icons/hicolor/scalable/apps/modranth.svg` and the command `~/.local/bin/modranth`. If no other program opens `modrinth://` links and `.mrpack` files, two lines in `~/.config/mimeapps.list` set Modranth for them |
| macOS | `~/Library/Application Support/modranth` | the Modrinth App itself, see below |

On Windows and Linux the app's own files are not changed.

**On Linux an AppImage has to run to tell its version.** Modranth lets the file unpack itself for that. It does so only with the AppImage it is installed for, with one you chose, or after you clicked Install, Update or Repair, or typed one of these commands. Finding a file by its name does not start it, and `--dry-run` doesn't either.

**On macOS the app is changed.** Modranth adds an entry to the app's program that loads the library. That breaks Modrinth's signature, so the app is signed again, locally on your Mac and in nobody's name. When the app updates itself, Modranth checks that the new version is signed by Modrinth and changes it again. The original is kept in Modranth's folder and comes back when you uninstall. If the app is gone then or has another version, Modranth keeps the original and says where it is.

If the app is in the Applications folder of the Mac, all its users share it, so the others start the changed app too. For them it runs without Modranth, because the library is in your own folder.

**Rights.** Modranth works for your user only and needs no administrator rights. If you start it as administrator on Windows, or as root on Linux and macOS, it says so and changes nothing. If you have set the Modrinth App itself to run as administrator, the daily update of Modranth gives these rights up before it starts. If User Account Control is switched off in Windows, every program has these rights, and Modranth runs with them too. On macOS you have to allow Modranth to change other apps (System Settings, Privacy & Security, App Management). macOS has no permission for a single app, so this one covers all your apps. Modranth changes only the Modrinth App. You can switch it off after the install, but then Modranth cannot get back in after an update of the app, and you need it again to repair or uninstall.

**Background.** There is no service, no scheduled task and nothing in autostart. The update check starts with the app and ends by itself. If you connect an AI program to the MCP server, that program starts `modranth mcp`, which ends together with it.

**Log.** Each start of the app adds a few lines to `hook.log` in Modranth's folder: times, version numbers, the paths of the app and of the system's web view, and details for finding a fault, such as process numbers, memory addresses and error codes. A path can contain your user name. The file is not sent anywhere.

**Uninstall** removes all of this, with few exceptions. On Windows a running program cannot delete itself. If you uninstall with the installed Modranth (from Installed apps, the Start menu or a terminal), it stays in your temporary folder as `modranth-old-<number>-modranth.exe`. You can delete that file, and the next install does it too. On macOS you move Modranth from Applications to the Trash yourself. If an AI removed mods that are not from Modrinth, their copies in `ai/kept` stay too, and Modranth says where they are. Your Modranth settings stay in the app until you use "Reset all settings" on the Modranth page. Your notes on mods, the history of updates, ignored problems, an unfinished crash search and what "Put back" needs stay even then. The last one can hold the old text of settings files an AI changed. "Put back" clears what it has put back.

## What it does in the app

If you install it with "Default", 33 of the 36 features are on. Themes, Quick search and Snowfall are off. "Default, with ads" leaves "Remove ads" off too, and "Everything off" starts with none. The MCP server is off with all three.

**Your Modrinth account.** Two features need your login, and both are on with "Default": "Notification bell" and "Follow and save from the Discover page". They work through the app's own login. The bell loads your notifications by itself when you are logged in. Your account changes only when you click: "Mark as read", follow, or save to a collection. "Add a whole collection" also works without a login. If you are logged in, it loads the list of your collections when you open it, and changes nothing in them.

**Your instances.** Some features change which mods of an instance are on, which version they have, or add or remove them: turning mods on after an update, going back to old versions, fixing a problem, unused libraries, the crash finder, the buttons in Discover, adding a collection, and adding what another instance has. Two more change a mark: unfreezing a project, and putting an instance into your favorites. They do that only when you click, and only through the app itself. Notes and the history of updates stay on your computer.

**Copied logs.** The app takes your login data out of a live log before Modranth gets it. Modranth also replaces login data, the name of your computer user, your Minecraft name and IP addresses where it recognizes them. The text goes to your clipboard and is not uploaded. A mod can write anything into a log, so look over it before you post it.

**Your worlds and the app's database.** Modranth never touches the database. It touches worlds only through the MCP server, see below. Adding, switching or removing an account is done by the app itself. Missing or older mods can still damage a world when you play it, so the crash finder and going back tell you to use a copy or make a backup. The same is true for mods an AI changed.

**The MCP server.** With it, an AI program on your computer can work with the app, while you have it switched on. Only you can switch it on, in the app: Modranth has no command for it.

- **The way in** is a pipe on Windows and a socket on Linux and macOS, not a network port. It is open only while the app runs and the MCP server is on. Other users of your computer cannot open it, and whoever connects needs a secret that is new each time it opens. It is in the folder `ai` in Modranth's folder.
- **It can read** your instances with their mods, the names of worlds and servers, the logs and crash reports of the game, the settings files of the game and the mods, scripts, and the Java path, start arguments, start commands and environment variables of an instance, with the same replacing of passwords as in settings files. It can also read the names of your Minecraft and Modrinth accounts and whether their login has expired, and the names of the instances in other launchers. It asks nobody for that. Modranth also looks into the mod files to find the mod behind a crash, but the files stay on your computer. It can also open the Modrinth App when it is closed.
- **After your yes in the app** it can start the game, also on a server or, from Minecraft 1.20 on, in a world, and close a game it started. It can turn on, turn off, add, update, freeze and remove mods and other content, change settings files and scripts, change the name, memory, Minecraft, loader or modpack version, take the instance out of its modpack, repair it, save it as an `.mrpack` file, let the app install the Java it needs, which then counts for all instances that need it, and back up, restore, rename and delete worlds. The yes counts for one instance until you close the app or its page reloads.
- **Two more questions.** One before it makes new instances, copies yours, installs modpacks or imports from another launcher. One before it switches features of Modranth on or off. An instance it made new or from a modpack is not asked about again until you close the app or its page reloads. A copy of yours is asked about like the original.
- **After a no** it cannot ask about the same thing for five minutes, or until the page of the app reloads. If you switch on "Skip the permission question", it does all of this without a question.
- **Asked every time,** also when you skip the other questions: deleting an instance, opening the sign-in window, switching or signing out an account, closing a game you started or another AI program started, changing the Java path or start arguments, setting a start command or environment variables, adding a file from your computer, and exporting files in which Modranth recognizes passwords or keys. The question names what it is about and shows the exact path, arguments, command or variables, the files, or the worlds that are deleted. Your yes counts for this one action, once. A no counts for this action for five minutes.
- **Your accounts.** You sign in yourself, in the window of Microsoft or in your browser at Modrinth. The AI gets the name and the id of an account, whether it is active and whether its login has expired. Passwords never reach Modranth. The app hands the login keys to its page, and there Modranth cuts them out of the answer: they never leave the page.
- **Closing your game.** On Windows Modranth closes the window of the game, on Linux and macOS it sends the signal to end. So the game can save first. If it is still open after 25 seconds, the AI is told so and nothing is forced.
- **Settings files** are the text files in `config`, `defaultconfigs` and the `serverconfig` folder of a world, and `options.txt`, `optionsshaders.txt` and `optionsof.txt`. It can also read and change code there and in `kubejs` and `scripts`, which the game runs. It opens no other file of the instance for this, follows no links, and reads nothing outside the instance.
- **Shared game settings.** If the Modrinth App shares the settings of the game between your instances, a change in `options.txt` reaches all of them, as when you change it in the game. The question for one instance says so. "Put back" reaches all of them too.
- **In a world** it can change the settings mods keep there, add data packs and change its name. A backup comes back as a new world beside the others and replaces nothing. Before a world is deleted, the app makes a backup of it, and without that backup nothing is deleted. The game itself changes a world that it opens, as always.
- **What can run programs.** Mods and scripts are code, and so is whatever a Java path or start argument points to. An AI that may add mods or change scripts decides which code runs in your game, with your rights on this computer. After your yes to a new Java path, the app starts that program once to see if it is Java. The MCP server has no way to open the app's database.
- **Start commands and environment variables** can run any program too. The app calls the commands launch hooks: one runs before every start of the instance, one around the game, one after the game closed without an error. The app asks you when an AI wants to set one, not when it runs. After your yes it runs again at every start, until it is taken out. "Put back" takes it out, but does not undo what it did.
- **Other launchers.** An import copies an instance from CurseForge, Prism Launcher, MultiMC, ATLauncher or GDLauncher and changes nothing there. The Java and memory settings are not taken over. An export never overwrites a file. Files in which Modranth recognizes passwords or keys stay out, unless the AI names them and you say yes to exactly these files. It cannot recognize every one, so look into the file before you publish it. Mods that are not from Modrinth are inside it.
- **"Put back"** undoes what it changed in content, settings, the Java path and start arguments, start commands and environment variables, settings files, scripts and the names of worlds, and links an instance to its modpack again, unless you or the game changed it again since then. Before a mod that is not from Modrinth is removed, Modranth copies it to `ai/kept` in its own folder, and "Put back" takes it from there. A copy that is no longer needed is deleted. A shared game setting that had no value before stays too. Settings files of your own that an update of a modpack overwrote are in the copy of the instance that the app makes before; what the app shares between instances is not. New and imported instances, copies, exported files, repairs, an installed Java, restored and deleted worlds, and what the game, a mod or a start command did while it ran stay.
- **What cannot be undone.** A deleted instance is gone, with its worlds and their backups. An account that was signed out has to sign in again. An instance without its modpack gets no more updates of it, until "Put back" links it again.
- **Logs, scripts and settings files** go through the same replacing of names, login data and IP addresses as copied logs, with the same limits. Passwords, tokens, keys, webhooks and logins in links are replaced too, by the name of the setting and by their shape. A secret under a name that says nothing can slip through. The AI cannot change a line in which something was replaced, and cannot write a file with such a line anew. It can only remove the whole file, and that can be put back. The addresses of your servers are replaced too, as far as Modranth recognizes them. Modranth gives the text to your AI program and uploads nothing. The AI program may send it to the company behind it.
- **Text written by strangers.** Logs and descriptions of mods can hold sentences that try to give the AI orders. Modranth tells the AI to treat them as data, but cannot make sure that it does. The question in the app and "Put back" are there for that case too.

## What goes over the network

- **GitHub:** once a day, when you start the app, Modranth asks for the number of its newest version. GitHub sees your IP address, the time and the name "modranth", nothing about you, your computer or the app. If there is a newer version, it is downloaded from there. You can switch this off on the Modranth page or in the Modranth window. The window also looks when you open it.
- **Modrinth:** some features load project data and pictures. What you type into Quick search is sent to Modrinth to search, and so is what an AI searches for through the MCP server and which mods it checks. When an AI looks at your Modrinth accounts, the app asks Modrinth for their names. What an AI adds or installs is downloaded, almost all of it by the app itself. Every feature on the Modranth page says what it loads.
- **Other websites** open in your browser, and only when you click a link.

There is no telemetry.

## Who controls the updates

Whoever controls the GitHub account of this project controls the updates. Modranth takes them only from the releases of this repository, over HTTPS, and only if the version number is higher. It compares each download with the SHA-256 checksum in the same release and refuses a file that does not match. That catches damaged and incomplete downloads. It does not protect you from someone who took over the account, because they could change the checksum too.

Modranth installs updates by itself. If you would rather decide each time, switch off "Update Modranth automatically" on the Modranth page or in the Modranth window.

## What you have to trust

- `modranth.js` runs inside the app's page, so it could reach whatever that page can reach, including your login. Modranth's own code keeps its features away from the login, but nothing in the system enforces that.
- Any program that runs as your user can replace the files in Modranth's folder, and the app would load the replacement. Such a program could also switch the MCP server on and use it. The secret keeps out other users, not your own programs.
- On macOS, permissions you give the Modrinth App, for example for the microphone or a folder, also count for what is loaded into it: Modranth, and whatever replaces Modranth's library. With Modranth's local signature, another program that signs itself with the app's identifier may count as the app too. The app as Modrinth ships it also allows other libraries to be loaded, so some of this may be possible without Modranth. The permission to change other apps, which you may give Modranth, is tied to its name in the same way. We have not tested any of this.
- An update can change everything Modranth does, and it comes from whoever controls the project's GitHub account.
- The programs are not signed with a paid certificate, so Windows and macOS cannot tell you who made them.
- The command that installs Modranth on macOS skips Apple's check of downloaded programs, which Modranth cannot pass without a paid Apple account. Browsers mark a download for that check, `curl` does not. [The script](https://github.com/Fundryi/modranth/blob/main/docs/site/mac.sh) compares the program with the SHA-256 checksum in the same release, with the same limits as for updates. The script itself comes from our website, which is published from this repository.

[The design document](https://github.com/Fundryi/modranth/blob/main/docs/DESIGN.md) explains how all of this works.
