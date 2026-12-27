#!/bin/bash

modranth_setup() {
  set -euo pipefail

  stop() {
    echo "$1" >&2
    exit 1
  }

  tidy() {
    rm -rf "$folder"
  }

  load() {
    "${get[@]}" "$folder/$1" "$from/$1" ||
      stop "Could not download $1 from GitHub. Nothing was installed."
  }

  [ "$(uname)" = Linux ] || stop "This is only for Linux. Other systems: https://modranth.fundryi.de"
  [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, without sudo."

  case $(uname -m) in
    x86_64) name=modranth-linux-x64 ;;
    aarch64) name=modranth-linux-arm64 ;;
    *) stop "Modranth does not run on this processor ($(uname -m)). It needs x86_64 or aarch64." ;;
  esac
  from=https://github.com/Fundryi/modranth/releases/latest/download

  if command -v curl >/dev/null; then
    get=(curl -fsSL --proto '=https' -o)
    pipe="curl -fsSL"
  elif command -v wget >/dev/null; then
    get=(wget -qO)
    pipe="wget -qO-"
  else
    stop "This needs curl or wget. Install one of them and try again."
  fi

  [ "${1:-}" = install ] || [ -n "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ] || stop "There is no screen here for the Modranth window. Nothing was installed.
To install Modranth without it, run this:
$pipe https://modranth.fundryi.de/linux.sh | bash -s install"

  cache=${XDG_CACHE_HOME:-$HOME/.cache}
  mkdir -p "$cache"
  folder=$(mktemp -d "$cache/modranth.XXXXXX")
  trap tidy EXIT

  echo "Downloading Modranth from GitHub."
  load SHA256SUMS
  load "$name.tar.gz"

  sum=$(cd "$folder" && sha256sum "$name.tar.gz")
  grep -qxF "$sum" "$folder/SHA256SUMS" ||
    stop "The download does not match its checksum. Nothing was installed. Please try again."

  tar -xzf "$folder/$name.tar.gz" -C "$folder" "$name" ||
    stop "Could not unpack the download. Nothing was installed."

  if [ "${1:-}" = install ]; then
    "$folder/$name" install </dev/null
    return
  fi

  echo "The Modranth window opens now. You can close this terminal."
  setsid bash -c '"$1/$2" >"$1/said" 2>&1 || cat "$1/said" >&2; rm -rf "$1"' modranth "$folder" "$name" </dev/null &
  trap - EXIT
  wait
}

modranth_setup "$@"
