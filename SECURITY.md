# Security

## Report a problem

Report it privately: [open a security report](https://github.com/Fundryi/modranth/security/advisories/new). Only the maintainers can read it. Please don't open a public issue or pull request for it.

Tell us what someone could do with it, how to reproduce it, and which versions of modranth and the Modrinth App you used. The output of `modranth status` shows both versions. We answer in the report, fix the problem in a new release, and publish the report once that release is out. If you want to be credited, say how.

Only the newest release gets fixes. Please check that the problem is still there in [that one](https://github.com/Fundryi/modranth/releases/latest).

## What counts

A security problem in any of these belongs in a private report:

- the program that installs, repairs and removes modranth
- the update: how a new version is found, downloaded and started
- the library that is loaded into the app (`pdh.dll` on Windows, `libmodranth.so` on Linux)
- the script `modranth.js` and its modules, for example when text from a project page is run as code, or when something gets at your Modrinth login

A feature that stopped working after an app update is a [normal issue](https://github.com/Fundryi/modranth/issues/new/choose). Problems in the Modrinth App itself, without modranth, belong to [Modrinth](https://modrinth.com/legal/security).

## What modranth does on your computer

**Files.** modranth keeps its files in `%LOCALAPPDATA%\modranth` or `~/.local/share/modranth`. On Windows it also puts `pdh.dll` into the app's folder, adds its own folder to your `PATH`, and adds an entry to Installed apps. On Linux it adds two menu entries and the command `~/.local/bin/modranth`, and it may set itself as the program for `modrinth://` links and `.mrpack` files if no other program is set. The app's own files are not changed.

**Rights.** The installer works for your user only and does not ask for administrator rights. On Linux it refuses to run as root.

**In the app.** The library loads `modranth.js` into the app's page each time the app starts, and writes a small log, `hook.log`. The log holds times, version numbers and the path of the app. It is not sent anywhere.

**Background.** There is no service, no scheduled task and nothing in autostart.

**Network.** There is no telemetry. New versions of modranth come from its GitHub releases. Some features load public data and pictures from Modrinth. "Translate descriptions" may ask you to let the web view download a language pack; the text itself is translated on your device. Links to other websites open in your browser when you click them.

**Your Modrinth account.** "Notifications inbox" and "Follow and save" use your login through the app's own client. They change something in your account only when you click. Both are off until you switch them on.

**Your instances and worlds.** modranth does not touch them, or the app's database.

`modranth uninstall` removes the files and entries again. Your modranth settings stay in the app's web storage; "Reset all settings" in the app removes them.

## What you should know before you trust it

- `modranth.js` runs inside the app's page, so it could reach whatever that page can reach, including your login. modranth's own code keeps modules away from the login, but nothing in the system enforces that. Install modranth only from this repository.
- Any program that runs as your user can replace the files in modranth's folder, and the app would load the replacement.
- The programs are not signed.
- Updates are downloaded over HTTPS from this repository's releases. Whoever controls the repository controls the updates.

[docs/DESIGN.md](docs/DESIGN.md) explains how all of this works.
