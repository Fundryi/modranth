#!/usr/bin/env bash
set -euo pipefail

if [ $# -gt 1 ] || [ "${1:-}" = --help ]; then
    echo 'Usage: scripts/package-linux.sh [cargo target folder]
  MODRANTH_BUNDLE=<file>  take this modranth.js instead of building web/ (needs node and npm)'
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
cargo_home=${CARGO_HOME:-$HOME/.cargo}
cd "$root"

build() {
    local package=$1 flags
    shift
    printf -v flags '%s\x1f' "$@" "--remap-path-prefix=$cargo_home=cargo" "--remap-path-prefix=$root=modranth"
    CARGO_ENCODED_RUSTFLAGS=${flags%$'\x1f'} cargo build --release --locked --target "$target" --target-dir "$target_dir" -p "$package"
}

build hook-linux
if [ -z "${MODRANTH_BUNDLE:-}" ]; then
    [ -d web/node_modules ] || npm ci --prefix web
    npm run build --prefix web
fi

built=$target_dir/$target/release
parts=$target_dir/parts
mkdir -p "$parts"
cp "$built/libhook_linux.so" "$parts/hook"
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
build modranth-cli -Ctarget-feature=+crt-static

out=$root/release/$("$built/modranth" --version | cut -d ' ' -f 2)
mkdir -p "$out"
install -m 755 "$built/modranth" "$out/modranth-linux-x64"
install -m 644 "$parts/LICENSES.txt" "$out/LICENSES-linux.txt"
install -m 644 scripts/install.ps1 scripts/install.sh "$out"

for private in "$root" "$HOME" "$cargo_home"; do
    if grep -rlaF -- "$private" "$out"; then
        echo "the files above contain a local path" >&2
        exit 1
    fi
done
(cd "$out" && find . -type f ! -name SHA256SUMS -printf '%P\0' | sort -z | xargs -0 sha256sum) > "$parts/SHA256SUMS"
install -m 644 "$parts/SHA256SUMS" "$out/SHA256SUMS"
echo "The app needs at least $(grep -aoE 'GLIBC_2\.[0-9]+' "$parts/hook" | sort -uV | tail -n 1)."
ls -l "$out"
