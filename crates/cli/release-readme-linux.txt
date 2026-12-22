modranth {version} for Linux (x64)

Optional patches for the Modrinth App you already have installed, as AppImage
or as deb package. They remove ads and other promotion from the app's window.
Twelve more add features, such as themes and a quick search; they are off until
you switch them on.

modranth is not affiliated with or endorsed by Modrinth.


INSTALL

1. Unpack the whole archive into a folder of your choice.
2. Close the Modrinth App.
3. Open a terminal in the unpacked folder and run this, without sudo:

     ./modranth install

   If the terminal says "Permission denied", run "chmod +x modranth" first.
   If the app is not found, name its file:

     ./modranth install --app ~/Applications/Modrinth.AppImage

4. Start the Modrinth App from the menu.

To update modranth, unpack the new version and run the same command again.
Updates of the Modrinth App itself keep working and keep modranth. If you move
or rename the AppImage, run the install command again.


WHICH STARTS HAVE THE PATCHES

  With patches:     the menu entry, modrinth:// links and .mrpack files
                    (as long as no other program is set to open them)
  Without patches:  a start from a terminal, and a double-click on the
                    AppImage file itself

"./modranth status" shows this for your system.


COMMANDS

  ./modranth status           what is installed and in which state
  ./modranth safe-start on    start the app without patches
  ./modranth safe-start off   start it with the patches again
  ./modranth uninstall        remove modranth
  ./modranth --help           all options

If the app does not start properly, run "safe-start on" and start it again.


SETTINGS

Every patch has its own switch inside the app: open the modranth entry in the
app's left bar. The settings are stored in the app's own web storage, under
names that start with "modranth:". Nothing else of the app's data is touched.


UNINSTALL

Close the Modrinth App, then run:

  ./modranth uninstall

The app is stock again at once. The stored settings stay behind and do nothing.
To remove them too, do this instead:

1. ./modranth uninstall --forget-settings
2. Start the Modrinth App once from the menu, wait for its start page, close it.
3. ./modranth uninstall


WHAT IS PLACED WHERE

  ~/.local/share/modranth/
      the patches, the library that loads them, a small log file, a record of
      the installation, and for an AppImage a copy of its icon
  ~/.local/share/applications/Modrinth App.desktop
      the menu entry that starts the app with the library
  ~/.local/share/applications/modranth-mrpack.desktop
      the same for .mrpack files, not shown in the menu
  ~/.config/mimeapps.list
      up to two lines that open modrinth:// links and .mrpack files with
      these entries, only where no other program is set

"uninstall" removes all of it and keeps your own changes to these files. No
file of the Modrinth App is changed, and nothing runs in the background.


LIMITS

The menu entry replaces an LD_PRELOAD of your session (MangoHud, for example)
for the Modrinth App.


LICENCE

AGPL-3.0-or-later, see LICENSE.txt. Included third-party code: see
THIRD-PARTY-NOTICES.txt.
