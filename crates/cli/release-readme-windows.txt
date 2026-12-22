modranth {version} for Windows (x64)

Optional patches for the Modrinth App you already have installed. They remove
ads and other promotion from the app's window. Twelve more add features, such as
themes and a quick search; they are off until you switch them on.

modranth is not affiliated with or endorsed by Modrinth.


INSTALL

1. Unpack the whole archive into a folder of your choice, not into the folder
   of the Modrinth App.
2. Close the Modrinth App.
3. Right-click an empty spot in the unpacked folder, choose "Open in Terminal",
   type this and press Enter:

     .\modranth.exe install

4. Start the Modrinth App as usual.

To update modranth, unpack the new version and run the same command again.
Updates of the Modrinth App itself keep working and keep modranth.


COMMANDS

  .\modranth.exe status           what is installed and in which state
  .\modranth.exe safe-start on    start the app without patches
  .\modranth.exe safe-start off   start it with the patches again
  .\modranth.exe uninstall        remove modranth
  .\modranth.exe --help           all options

If the app does not start properly, run "safe-start on" and start it again.


SETTINGS

Every patch has its own switch inside the app: open the modranth entry in the
app's left bar. The settings are stored in the app's own web storage, under
names that start with "modranth:". Nothing else of the app's data is touched.


UNINSTALL

Close the Modrinth App, then run:

  .\modranth.exe uninstall

The app is stock again at once. The stored settings stay behind and do nothing.
To remove them too, do this instead:

1. .\modranth.exe uninstall --forget-settings
2. Start the Modrinth App once, wait for its start page, close it.
3. .\modranth.exe uninstall


WHAT IS PLACED WHERE

  pdh.dll       into the folder of the Modrinth App. It loads the patches.
  modranth.js   into %LOCALAPPDATA%\modranth, next to a small log file and
                a record of the installation.

No file of the Modrinth App is changed, and nothing runs in the background.


LIMITS

The files are not signed. When Smart App Control is on or in evaluation mode,
Windows would refuse to start the app with them, so "install" stops and says so.


LICENCE

AGPL-3.0-or-later, see LICENSE.txt. Included third-party code: see
THIRD-PARTY-NOTICES.txt.
