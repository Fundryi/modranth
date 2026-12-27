#!/bin/bash

modranth_setup() {
  set -euo pipefail

  stop() {
    echo "$1" >&2
    exit 1
  }

  tidy() {
    if [ -e "$folder/old.app" ] && [ ! -e "$app" ]; then
      mv "$folder/old.app" "$app" || {
      echo "The older Modranth is still here: $folder/old.app" >&2
      return
    }
    fi
    rm -rf "$folder"
  }

  load() {
    curl -fsSL --proto '=https' -o "$folder/$1" "https://github.com/Fundryi/modranth/releases/latest/download/$1" ||
      stop "Could not download $1 from GitHub. Nothing was installed."
  }

  [ "$(uname)" = Darwin ] || stop "This is only for macOS. Other systems: https://modranth.fundryi.de"
  [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, without sudo."

  apps=/Applications
  if ! folder=$(mktemp -d "$apps/.modranth.XXXXXX" 2>/dev/null); then
    apps=$HOME/Applications
    mkdir -p "$apps"
    folder=$(mktemp -d "$apps/.modranth.XXXXXX")
  fi
  app=$apps/Modranth.app
  trap tidy EXIT

  echo "Downloading Modranth from GitHub."
  load SHA256SUMS
  load modranth-macos.zip

  sum=$(cd "$folder" && shasum -a 256 modranth-macos.zip)
  grep -qxF "$sum" "$folder/SHA256SUMS" ||
    stop "The download does not match its checksum. Nothing was installed. Please try again."

  ditto -x -k --noqtn "$folder/modranth-macos.zip" "$folder/new" ||
    stop "Could not unpack the download. Nothing was installed."

  if [ -e "$app" ]; then
    mv "$app" "$folder/old.app" ||
      stop "Could not replace the older Modranth in $apps. Move it to the Trash and try again."
  fi
  mv "$folder/new/Modranth.app" "$app" || stop "Could not put Modranth into $apps. Nothing was changed."

  echo "Modranth is in $apps. Its window opens now."
  open "$app" || {
    [ -e "$folder/old.app" ] || stop "macOS did not open Modranth. It is in $apps, try to open it there."
    mv "$app" "$folder/new/Modranth.app" && mv "$folder/old.app" "$app" || {
      trap - EXIT
      stop "macOS did not open the new Modranth, and the older one could not be put back. It is here: $folder/old.app"
    }
    stop "macOS did not open the new Modranth. The older one is back in $apps."
  }
}

modranth_setup
