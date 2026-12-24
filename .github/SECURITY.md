# Security

## Report a problem

Report it privately: [open a security report](https://github.com/Fundryi/modranth/security/advisories/new). Only you and the maintainers can read it. Please don't open a public issue or pull request for it.

Tell us what someone could do with it and how to reproduce it. Add the text from **Copy report**, on the modranth page in the app or in the modranth window. We answer in the report, fix the problem in a new release, and publish the report once that release is out. If you want to be credited, say how.

Only the newest release gets fixes. Please check that the problem is still there in [that one](https://github.com/Fundryi/modranth/releases/latest).

## What counts

A security problem in any of these belongs in a private report:

- the program that installs, repairs and removes modranth
- the update: how a new version is found, downloaded, checked and put in place
- the library that is loaded into the app (`pdh.dll` on Windows, `libmodranth.so` on Linux, `libmodranth.dylib` on macOS)
- the script `modranth.js` and its features, for example when text from a project page is run as code, or when something gets at your Modrinth login

A feature that stopped working after an app update is a [normal issue](https://github.com/Fundryi/modranth/issues/new/choose). Problems in the Modrinth App itself, without modranth, belong to [Modrinth](https://modrinth.com/legal/security).

## What modranth changes on your computer

Releases are for Windows and Linux. macOS is not ready yet and comes in a later version; what this page says about it describes the code that is already here.

| | Its own folder | Outside that folder |
|---|---|---|
| Windows | `%LOCALAPPDATA%\modranth` | `pdh.dll` in the app's folder, an entry in the Start menu, one in Installed apps, and its folder on your `PATH` |
| Linux | `~/.local/share/modranth` | three menu entries (the Modrinth App with modranth, one for `.mrpack` files, and modranth itself), the icon `~/.local/share/icons/hicolor/scalable/apps/modranth.svg` and the command `~/.local/bin/modranth`. If no other program opens `modrinth://` links and `.mrpack` files, two lines in `~/.config/mimeapps.list` set modranth for them |
| macOS | `~/Library/Application Support/modranth` | the Modrinth App itself, see below |

On Windows and Linux the app's own files are not changed.

**On Linux an AppImage has to run to tell its version.** modranth lets the file unpack itself for that. It does so only with the AppImage it is installed for, with one you chose, or after you clicked Install, Update or Repair, or typed one of these commands. Finding a file by its name does not start it, and `--dry-run` doesn't either.

**On macOS the app is changed.** modranth adds an entry to the app's program that loads the library. That breaks Modrinth's signature, so the app is signed again, locally on your Mac and in nobody's name. When the app updates itself, modranth checks that the new version is signed by Modrinth and changes it again. The original is kept in modranth's folder and comes back when you uninstall.

If the app is in the Applications folder of the Mac, all its users share it, so the others start the changed app too. For them it runs without modranth, because the library is in your own folder.

**Rights.** modranth works for your user only and needs no administrator rights. If you start it as administrator on Windows, or as root on Linux and macOS, it says so and changes nothing. If User Account Control is switched off in Windows, every program has these rights, and modranth runs with them too. macOS may ask you to allow modranth to change other apps.

**Background.** There is no service, no scheduled task and nothing in autostart. The update check starts with the app and ends by itself.

**Log.** Each start of the app adds a few lines to `hook.log` in modranth's folder: times, version numbers, the paths of the app and of the system's web view, and details for finding a fault, such as process numbers, memory addresses and error codes. A path can contain your user name. The file is not sent anywhere.

**Uninstall** removes all of this, with one exception on Windows: a running program cannot delete itself. If you uninstall with the installed modranth (from Installed apps, the Start menu or a terminal), it stays in your temporary folder as `modranth-old-<number>-modranth.exe`. You can delete that file, and the next install does it too. Your modranth settings stay in the app until you click "Reset all settings" on the modranth page.

## What it does in the app

If you install it with "Default", 13 of the 16 features are on. Themes, Quick search and Snowfall are off. "Default, with ads" leaves "Remove ads" off too, and "Everything off" starts with none.

**Your Modrinth account.** Two features need your login, and both are on with "Default": "Notification bell" and "Follow and save from the Discover page". They work through the app's own login. The bell loads your notifications by itself when you are logged in. Your account changes only when you click: "Mark as read", follow, or save to a collection.

**Your instances and worlds.** modranth does not touch them, or the app's database.

## What goes over the network

- **GitHub:** once a day, when you start the app, modranth asks for the number of its newest version. GitHub sees your IP address, the time and the name "modranth", nothing about you, your computer or the app. If there is a newer version, it is downloaded from there. You can switch this off on the modranth page or in the modranth window. The window also looks when you open it.
- **Modrinth:** some features load project data and pictures. What you type into Quick search is sent to Modrinth to search. Every feature on the modranth page says what it loads.
- **Other websites** open in your browser, and only when you click a link.

There is no telemetry.

## Who controls the updates

Whoever controls the GitHub account of this project controls the updates. modranth takes them only from the releases of this repository, over HTTPS, and only if the version number is higher. It compares each download with the SHA-256 checksum in the same release and refuses a file that does not match. That catches damaged and incomplete downloads. It does not protect you from someone who took over the account, because they could change the checksum too.

modranth installs updates by itself. If you would rather decide each time, switch off "Update modranth automatically" on the modranth page or in the modranth window.

## What you have to trust

- `modranth.js` runs inside the app's page, so it could reach whatever that page can reach, including your login. modranth's own code keeps its features away from the login, but nothing in the system enforces that.
- Any program that runs as your user can replace the files in modranth's folder, and the app would load the replacement.
- On macOS, permissions you give the Modrinth App, for example for the microphone or a folder, also count for what is loaded into it: modranth, and whatever replaces modranth's library. With modranth's local signature, another program that signs itself with the app's identifier may count as the app too. The app as Modrinth ships it also allows other libraries to be loaded, so some of this may be possible without modranth. We have not tested either.
- An update can change everything modranth does, and it comes from whoever controls the project's GitHub account.
- The programs are not signed with a paid certificate, so Windows and macOS cannot tell you who made them.

[The design document](https://github.com/Fundryi/modranth/blob/main/docs/DESIGN.md) explains how all of this works.
