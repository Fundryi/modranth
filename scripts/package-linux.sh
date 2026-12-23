#!/usr/bin/env bash
set -euo pipefail

if [ $# -gt 1 ] || [ "${1:-}" = --help ]; then
    echo 'Usage: scripts/package-linux.sh [cargo target folder]
  MODRANTH_BUNDLE=<file>   take this modranth.js instead of building web/ (needs node and npm)
  MODRANTH_PROGRAM=<file>  build nothing and pack this program
Building needs zig and cargo-zigbuild, so that the program also starts on older systems.'
    exit 2
fi
for name in MODRANTH_TEST_RELEASES MODRANTH_TEST_VERSION; do
    if [ -n "${!name+set}" ]; then
        echo "$name is set. It builds a test version. Remove the variable and run this again." >&2
        exit 1
    fi
done

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
target_dir=$(realpath -m "${1:-$root/target/package-linux}")
target=x86_64-unknown-linux-gnu
built_for=2.28
oldest_app_system=2.39
asset=modranth-linux-x64
cargo_home=${CARGO_HOME:-$HOME/.cargo}
cd "$root"

highest_glibc() {
    grep -aoE 'GLIBC_2\.[0-9]+' "$1" | sort -uV | tail -n 1 | cut -d_ -f2
}

check() {
    local file=$1 needs private
    needs=$(highest_glibc "$file")
    if [ "$(printf '%s\n' "$needs" "$oldest_app_system" | sort -V | tail -n 1)" != "$oldest_app_system" ]; then
        echo "$file needs glibc $needs, the Modrinth App runs from $oldest_app_system on" >&2
        exit 1
    fi
    for private in "$root" "$HOME" "$cargo_home"; do
        if grep -qaF -- "$private" "$file"; then
            echo "$file contains a local path" >&2
            exit 1
        fi
    done
    echo "$(basename "$file") needs at least glibc $needs."
}

pack() {
    local folder=$target_dir/pack archive=$root/release/$asset.tar.gz
    check "$1"
    mkdir -p "$folder" "$root/release"
    install -m 755 "$1" "$folder/$asset"
    tar -C "$folder" --owner=0 --group=0 --numeric-owner -cf - "$asset" | gzip -9n > "$archive"
    ls -l "$archive"
}

if [ -n "${MODRANTH_PROGRAM:-}" ]; then
    pack "$MODRANTH_PROGRAM"
    exit
fi

for tool in zig cargo-zigbuild; do
    if ! command -v "$tool" > /dev/null; then
        echo "$tool is missing. CONTRIBUTING.md says how to get it." >&2
        exit 1
    fi
done

build() {
    local command=$1 triple=$2 package=$3 flags
    printf -v flags '%s\x1f' "--remap-path-prefix=$cargo_home=cargo" "--remap-path-prefix=$root=modranth"
    CARGO_ENCODED_RUSTFLAGS=${flags%$'\x1f'} cargo "$command" --release --locked --target "$triple" --target-dir "$target_dir" -p "$package"
}

build build "$target" hook-linux
if [ -z "${MODRANTH_BUNDLE:-}" ]; then
    [ -d web/node_modules ] || npm ci --prefix web
    npm run build --prefix web
fi

built=$target_dir/$target/release
parts=$target_dir/parts
mkdir -p "$parts"
cp "$built/libhook_linux.so" "$parts/hook"
check "$parts/hook"
cp "${MODRANTH_BUNDLE:-web/dist/modranth.js}" "$parts/modranth.js"
packages=(-p modranth-cli -p hook-linux)

crates=$(cargo tree --locked --target "$target" -e normal --prefix none --format '{p}|{l}' "${packages[@]}")
{
    cat LICENSE
    printf '\n\n'
    cat NOTICE
    printf '\n\nThe Linux program contains code from the projects below.\n\n'
    while IFS='|' read -r package license; do
        read -r name number rest <<< "$package"
        if [[ $rest == *"($root"* ]]; then continue; fi
        folder=$(find "$cargo_home/registry/src" -mindepth 2 -maxdepth 2 -type d -name "$name-${number#v}" -print -quit)
        files=$(find "$folder" -maxdepth 1 -type f \( -iname 'licen[sc]e*' -o -iname 'copyright*' -o -iname 'notice*' \) | sort)
        if [ -z "$files" ]; then
            echo "no licence file found for $name" >&2
            exit 1
        fi
        printf '%s\n%s %s (%s)\n\n' "$(printf '=%.0s' {1..72})" "$name" "${number#v}" "$license"
        while read -r file; do
            printf -- '--- %s\n' "$(basename "$file")"
            cat "$file"
            printf '\n\n'
        done <<< "$files"
    done < <(sed 's/ (\*)$//; /^$/d' <<< "$crates" | sort -u)
    printf 'The licences of the Rust standard library follow as HTML.\n\n'
    cat "$(rustc --print sysroot)/share/doc/rust/COPYRIGHT-library.html"
} > "$parts/LICENSES.txt"

export MODRANTH_PARTS=$parts
build zigbuild "$target.$built_for" modranth-cli
pack "$built/modranth"
