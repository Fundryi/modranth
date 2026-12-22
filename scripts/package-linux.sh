#!/usr/bin/env bash
set -euo pipefail

usage='Usage: scripts/package-linux.sh [cargo target folder]
  MODRANTH_BUNDLE=<file>  take this modranth.js instead of building web/ (needs node and npm)
  MODRANTH_HOOK=<file>    take this library instead of building crates/hook-linux'
if [ $# -gt 1 ] || [ "${1:-}" = --help ]; then
    echo "$usage"
    exit 2
fi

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

build modranth-cli -Ctarget-feature=+crt-static
built=$target_dir/$target/release
packages=(-p modranth-cli)

if [ -n "${MODRANTH_HOOK:-}" ]; then
    hook=$MODRANTH_HOOK
    echo "hook: given file, not built here"
else
    build hook-linux
    hook=$built/libhook_linux.so
    packages+=(-p hook-linux)
fi

if [ -n "${MODRANTH_BUNDLE:-}" ]; then
    bundle=$MODRANTH_BUNDLE
    echo "bundle: given file, not built here"
else
    [ -d web/node_modules ] || npm ci --prefix web
    npm run build --prefix web
    bundle=web/dist/modranth.js
fi

version=$("$built/modranth" --version | cut -d' ' -f2)
out=$root/release/modranth-$version-linux-x64
mkdir -p "$out"
install -m 755 "$built/modranth" "$out/modranth"
install -m 644 "$hook" "$out/libmodranth.so"
install -m 644 "$bundle" "$out/modranth.js"
install -m 644 LICENSE "$out/LICENSE.txt"
if [ -f NOTICE ]; then install -m 644 NOTICE "$out/NOTICE.txt"; fi
install -m 644 "$(rustc --print sysroot)/share/doc/rust/COPYRIGHT-library.html" "$out/RUST-LIBRARY-NOTICES.html"
sed "s/{version}/$version/g" crates/cli/release-readme-linux.txt > "$out/README.txt"

crates=$(cargo tree --locked --target "$target" -e normal --prefix none --format '{p}|{l}' "${packages[@]}")
{
    printf 'modranth and libmodranth.so contain code from the projects below.\n\n'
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
    echo 'Rust standard library: see RUST-LIBRARY-NOTICES.html'
} > "$out/THIRD-PARTY-NOTICES.txt"

for private in "$root" "$HOME" "$cargo_home"; do
    if grep -rlaF -- "$private" "$out"; then
        echo "the files above contain a local path" >&2
        exit 1
    fi
done
glibc=$(grep -aoE 'GLIBC_2\.[0-9]+' "$out/libmodranth.so" | sort -uV | tail -n 1 || true)
echo "libmodranth.so needs at least: ${glibc:-no versioned glibc symbol}"
ls -l "$out"
