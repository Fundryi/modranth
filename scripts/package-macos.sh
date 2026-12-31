#!/usr/bin/env bash
set -euo pipefail

if [ $# -gt 1 ] || [ "${1:-}" = --help ]; then
    echo 'Usage: scripts/package-macos.sh [cargo target folder]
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
target_dir=${1:-$root/target/package-macos}
parts=$target_dir/parts
cargo_home=${CARGO_HOME:-$HOME/.cargo}
export MACOSX_DEPLOYMENT_TARGET=10.15
mkdir -p "$parts" "$root/release"
parts=$(cd "$parts" && pwd)
target_dir=$(dirname "$parts")
cd "$root"
rustup target add aarch64-apple-darwin x86_64-apple-darwin

build() {
    local package=$1 file=$2 out=$3 flags target
    printf -v flags '%s\x1f%s\x1f%s' "--remap-path-prefix=$cargo_home=cargo" "--remap-path-prefix=$root=modranth" "--remap-path-prefix=$target_dir=target"
    for target in aarch64-apple-darwin x86_64-apple-darwin; do
        CARGO_ENCODED_RUSTFLAGS=$flags cargo build --release --locked --target "$target" --target-dir "$target_dir" -p "$package"
    done
    lipo -create "$target_dir"/{aarch64,x86_64}-apple-darwin/release/"$file" -output "$out"
}
sign() {
    codesign --force --sign - --identifier io.github.fundryi.modranth "$@"
}

build hook-macos libhook_macos.dylib "$parts/hook"
install_name_tool -id libmodranth.dylib "$parts/hook"
sign "$parts/hook"
if [ -z "${MODRANTH_BUNDLE:-}" ]; then
    [ -d web/node_modules ] || npm ci --prefix web
    npm run build --prefix web
fi
cp "${MODRANTH_BUNDLE:-web/dist/modranth.js}" "$parts/modranth.js"

rust_texts=$(rustc --print sysroot)/share/doc/rust
crates=$(cargo tree --locked --target aarch64-apple-darwin -e normal --prefix none --format '{p}|{l}|{r}' -p modranth-cli -p hook-macos)
{
    cat LICENSE
    printf '\n\n'
    cat NOTICE
    printf '\n\nThe macOS program contains code from the projects below.\n\n'
    standard_texts=
    first_uses=$(mktemp -d)
    while IFS='|' read -r package license repository; do
        read -r crate number rest <<< "$package"
        if [[ $rest == *"($root"* ]]; then continue; fi
        folder=$(find "$cargo_home/registry/src" -mindepth 2 -maxdepth 2 -type d -name "$crate-${number#v}" -print -quit)
        files=$(find "$folder" -maxdepth 2 -type f \( -path "$folder/LICENSES/*" -o -path "$folder/*" ! -path "$folder/*/*" \( -iname 'licen[sc]e*' -o -iname 'copyright*' -o -iname 'notice*' \) \) | sort)
        printf '%s\n%s %s (%s)\n%s\n\n' "$(printf '=%.0s' {1..72})" "$crate" "${number#v}" "$license" "$repository"
        if [ -z "$files" ]; then
            found=
            for id in Apache-2.0 MIT; do
                if [[ " ${license//\// } " == *" $id "* ]]; then found="$found $id"; fi
            done
            if [ -z "$found" ]; then
                echo "no licence text found for $crate ($license)" >&2
                exit 1
            fi
            standard_texts="$standard_texts$found"
            printf 'The text of the licence is at the end:%s\n\n' "$found"
            continue
        fi
        while read -r file; do
            printf -- '--- %s\n' "$(basename "$file")"
            sum=$(shasum -a 256 < "$file")
            first_use=$first_uses/${sum%% *}
            if [ -f "$first_use" ]; then
                printf 'The same text as in %s above.\n\n' "$(cat "$first_use")"
                continue
            fi
            printf '%s' "$crate ${number#v}" > "$first_use"
            cat "$file"
            printf '\n\n'
        done <<< "$files"
    done < <(sed 's/ (\*)$//; /^$/d' <<< "$crates" | sort -u)
    rm -rf "$first_uses"
    printf '%s\nSchibsted Grotesk (OFL-1.1)\nhttps://github.com/schibsted/schibsted-grotesk\n\n' "$(printf '=%.0s' {1..72})"
    cat crates/cli/src/window/ui/fonts/OFL.txt
    printf '\n\n'
    for id in $(tr ' ' '\n' <<< "$standard_texts" | sort -u); do
        printf '%s\n%s\n\n' "$(printf '=%.0s' {1..72})" "$id"
        cat "$rust_texts/licenses/$id.txt"
        printf '\n\n'
    done
    printf 'The licences of the Rust standard library follow as HTML.\n\n'
    cat "$rust_texts/COPYRIGHT-library.html"
} > "$parts/LICENSES.txt"

export MODRANTH_PARTS=$parts
app=$target_dir/Modranth.app
file=$app/Contents/MacOS/modranth
archive=$root/release/modranth-macos.zip
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
build modranth-cli modranth "$file"
for private in "$root" "$HOME" "$cargo_home" "$target_dir"; do
    if grep -qaF -- "$private" "$file"; then
        echo "$file contains a local path" >&2
        exit 1
    fi
done
lipo -archs "$file"

cp crates/cli/modranth.icns "$app/Contents/Resources/modranth.icns"
version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml)
cat > "$app/Contents/Info.plist" << END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleExecutable</key>
	<string>modranth</string>
	<key>CFBundleIconFile</key>
	<string>modranth</string>
	<key>CFBundleIdentifier</key>
	<string>io.github.fundryi.modranth</string>
	<key>CFBundleName</key>
	<string>Modranth</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>$version</string>
	<key>CFBundleVersion</key>
	<string>$version</string>
	<key>LSMinimumSystemVersion</key>
	<string>$MACOSX_DEPLOYMENT_TARGET</string>
	<key>NSAppBundlesUsageDescription</key>
	<string>Modranth adds itself to the Modrinth App.</string>
	<key>NSHighResolutionCapable</key>
	<true/>
</dict>
</plist>
END
sign --requirements '=designated => identifier "io.github.fundryi.modranth"' "$app"
codesign --verify --strict "$app"
rm -f "$archive"
ditto -c -k --norsrc --noextattr --keepParent "$app" "$archive"
ls -l "$file" "$archive"
