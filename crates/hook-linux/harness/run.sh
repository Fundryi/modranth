#!/bin/bash
set -eu
library=$1 work=$2 layout=$3 preload=$4
shift 4
here=$(cd "$(dirname "$0")" && pwd)

mkdir -p "$work/ours" "$work/app/usr/bin"
cp "$library" "$work/ours/libmodranth.so"
cp "$here/probe.js" "$work/ours/modranth.js"
gcc -O1 -Wno-deprecated-declarations -o "$work/app/usr/bin/ModrinthApp" "$here/harness.c" \
  $(pkg-config --cflags --libs webkit2gtk-4.1)

export MODRANTH_TEST_PRELOAD=$preload
start=(env "LD_PRELOAD=$work/ours/libmodranth.so")
case $layout in
  system)
    exec unshare -rm bash -c '
      mount -t overlay overlay -o "lowerdir=$1/app/usr/bin:/usr/bin" /usr/bin
      shift
      exec "$@"' - "$work" "${start[@]}" /usr/bin/ModrinthApp "$@" ;;
  appimage)
    export APPDIR="$work/app"
    exec "${start[@]}" "$work/app/usr/bin/ModrinthApp" "$@" ;;
  other)
    exec "${start[@]}" "$work/app/usr/bin/ModrinthApp" "$@" ;;
esac
