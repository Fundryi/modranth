#!/usr/bin/env bash
set -euo pipefail

if [ $# -gt 1 ] || [ "${1:-}" = --help ]; then
    echo 'Usage: scripts/package-linux.sh [cargo target folder]
  MODRANTH_ARCH=arm64      build for ARM instead of x64 (needs rustup target add aarch64-unknown-linux-gnu)
  MODRANTH_BUNDLE=<file>   take this modranth.js instead of building web/ (needs node and npm)
  MODRANTH_PROGRAM=<file>  build nothing and pack this program
The first run loads zig and cargo-zigbuild into the target folder. With them the program also starts on
older systems.'
    exit 2
fi
for name in MODRANTH_TEST_RELEASES MODRANTH_TEST_VERSION MODRANTH_TEST_KEYS; do
    if [ -n "${!name+set}" ]; then
        echo "$name is set. It builds a test version. Remove the variable and run this again." >&2
        exit 1
    fi
done

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
target_dir=$(realpath -m "${1:-$root/target/package-linux}")
arch=${MODRANTH_ARCH:-x64}
case $arch in
    x64) target=x86_64-unknown-linux-gnu ;;
    arm64) target=aarch64-unknown-linux-gnu ;;
    *)
        echo "MODRANTH_ARCH is $arch. Use x64 or arm64." >&2
        exit 2
        ;;
esac
asset=modranth-linux-$arch
built_for=2.28
oldest_app_system=2.39
packages=https://files.pythonhosted.org/packages
zig=59/e3/2a34676370a11c36b7cd04ffb2439c1089c0530cf4b01408c77cf7f8d9c3/ziglang-0.17.1-py3-none-manylinux_2_12_x86_64.manylinux2010_x86_64.musllinux_1_1_x86_64.whl
zig_sha256=ea6cc5d87b033cf0aedfbc8f9549a908cae6c50ac31f1698188fa48a74524b54
zigbuild=42/67/e710130e2dee4b73f6016585025eb41aa6076cd68cd20a5bc6ea3ce97a92/cargo_zigbuild-0.25.1-py3-none-manylinux1_x86_64.manylinux_2_5_x86_64.whl
zigbuild_sha256=629980ec64a07528b21e0493efe88780fe7faec40a473e25fcbfcff65261b76d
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
    for private in "$root" "$HOME" "$cargo_home" "$target_dir"; do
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
    tar -C "$folder" --mtime="@${SOURCE_DATE_EPOCH:-0}" --owner=0 --group=0 --numeric-owner -cf - "$asset" | gzip -9n > "$archive"
    ls -l "$archive"
}

if [ -n "${MODRANTH_PROGRAM:-}" ]; then
    pack "$MODRANTH_PROGRAM"
    exit
fi

if [ "$(uname -m)" != x86_64 ]; then
    echo 'Run this on an x64 system. MODRANTH_ARCH=arm64 builds for ARM there.' >&2
    exit 1
fi

load() {
    local path=$1 sha256=$2 folder=$target_dir/tools/$2
    if [ ! -d "$folder" ]; then
        mkdir -p "$target_dir/tools"
        curl --fail --silent --show-error --location --output "$folder.whl" "$packages/$path"
        echo "$sha256  $folder.whl" | sha256sum --check --quiet
        python3 -m zipfile -e "$folder.whl" "$folder.new"
        rm "$folder.whl"
        mv "$folder.new" "$folder"
    fi
}

load "$zig" "$zig_sha256"
load "$zigbuild" "$zigbuild_sha256"
export CARGO_ZIGBUILD_ZIG_PATH=$target_dir/tools/$zig_sha256/ziglang/zig
cargo_zigbuild=$(find "$target_dir/tools/$zigbuild_sha256" -type f -name cargo-zigbuild)
chmod +x "$CARGO_ZIGBUILD_ZIG_PATH" "$cargo_zigbuild"

build() {
    local flags
    printf -v flags '%s\x1f' "--remap-path-prefix=$cargo_home=cargo" "--remap-path-prefix=$root=modranth" "--remap-path-prefix=$target_dir=target"
    CARGO_ENCODED_RUSTFLAGS=${flags%$'\x1f'} "$cargo_zigbuild" zigbuild --release --locked --target "$target.$built_for" --target-dir "$target_dir" -p "$1"
}

build hook-linux
if [ -z "${MODRANTH_BUNDLE:-}" ]; then
    [ -d web/node_modules ] || npm ci --prefix web
    npm run build --prefix web
fi

built=$target_dir/$target/release
parts=$target_dir/parts-$arch
mkdir -p "$parts"
cp "$built/libhook_linux.so" "$parts/hook"
check "$parts/hook"
cp "${MODRANTH_BUNDLE:-web/dist/modranth.js}" "$parts/modranth.js"

crates=$(cargo tree --locked --target "$target" -e normal --prefix none --format '{p}|{l}|{r}' -p modranth-cli -p hook-linux)
rust_texts=$(rustc --print sysroot)/share/doc/rust
declare -A standard_texts=() first_use=()
{
    cat LICENSE
    printf '\n\n'
    cat NOTICE
    printf '\n\nThe Linux program contains code from the projects below.\n\n'
    while IFS='|' read -r package license repository; do
        read -r crate number rest <<< "$package"
        if [[ $rest == *"($root"* ]]; then continue; fi
        folder=$(find "$cargo_home/registry/src" -mindepth 2 -maxdepth 2 -type d -name "$crate-${number#v}" -print -quit)
        files=$(find "$folder" -maxdepth 2 -type f \( -path "$folder/LICENSES/*" -o -path "$folder/*" ! -path "$folder/*/*" \( -iname 'licen[sc]e*' -o -iname 'copyright*' -o -iname 'notice*' \) \) | sort)
        printf '%s\n%s %s (%s)\n%s\n\n' "$(printf '=%.0s' {1..72})" "$crate" "${number#v}" "$license" "$repository"
        if [ -z "$files" ]; then
            found=
            for id in Apache-2.0 MIT; do
                if [[ " ${license//\// } " == *" $id "* ]]; then
                    standard_texts[$id]=1
                    found="$found $id"
                fi
            done
            if [ -z "$found" ]; then
                echo "no licence text found for $crate ($license)" >&2
                exit 1
            fi
            printf 'The text of the licence is at the end:%s\n\n' "$found"
            continue
        fi
        while read -r file; do
            printf -- '--- %s\n' "$(basename "$file")"
            sum=$(sha256sum < "$file")
            if [ -n "${first_use[$sum]:-}" ]; then
                printf 'The same text as in %s above.\n\n' "${first_use[$sum]}"
                continue
            fi
            first_use[$sum]="$crate ${number#v}"
            cat "$file"
            printf '\n\n'
        done <<< "$files"
    done < <(sed 's/ (\*)$//; /^$/d' <<< "$crates" | sort -u)
    printf '%s\nSchibsted Grotesk (OFL-1.1)\nhttps://github.com/schibsted/schibsted-grotesk\n\n' "$(printf '=%.0s' {1..72})"
    cat crates/cli/src/window/ui/fonts/OFL.txt
    printf '\n\n'
    for id in "${!standard_texts[@]}"; do
        printf '%s\n%s\n\n' "$(printf '=%.0s' {1..72})" "$id"
        cat "$rust_texts/licenses/$id.txt"
        printf '\n\n'
    done
    printf 'The licences of the Rust standard library follow as HTML.\n\n'
    cat "$rust_texts/COPYRIGHT-library.html"
} > "$parts/LICENSES.txt"

export MODRANTH_PARTS=$parts
build modranth-cli
pack "$built/modranth"
