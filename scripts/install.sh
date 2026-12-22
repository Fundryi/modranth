#!/bin/sh
set -eu

main() {
    releases=https://github.com/Fundryi/modranth/releases/latest/download
    case "$(uname -s)-$(uname -m)" in
        Linux-x86_64) name=modranth-linux-x64 ;;
        *) stop "modranth does not run on this system yet: $(uname -s) $(uname -m)." ;;
    esac
    command -v curl > /dev/null || stop 'Install curl and run this again.'

    folder=$(mktemp -d)
    trap 'rm -rf "$folder"' EXIT
    echo 'Downloading modranth ...'
    for file in "$name" SHA256SUMS; do
        curl -fsSL -o "$folder/$file" "$releases/$file" ||
            stop 'modranth could not be downloaded. Nothing was changed.'
    done
    sum=$(sha256sum "$folder/$name" | cut -d ' ' -f 1)
    grep -qx "$sum  $name" "$folder/SHA256SUMS" ||
        stop 'The download is damaged. Nothing was changed. Try again later.'
    chmod +x "$folder/$name"
    "$folder/$name" install
}

stop() {
    echo "$1" >&2
    exit 1
}

main
