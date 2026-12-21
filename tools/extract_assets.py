import argparse
import hashlib
import json
import struct
import sys
from pathlib import Path

try:
    import brotli
    import pefile
except ImportError as err:
    sys.exit(f"Missing Python package: {err.name}. Install with: python -m pip install pefile brotli")

ENTRY = struct.Struct("<QQQQ")
MAX_ASSET = 50_000_000


class AssetTableNotFound(RuntimeError):
    pass


class Image:
    def __init__(self, path):
        self.pe = pefile.PE(str(path), fast_load=True)
        if self.pe.OPTIONAL_HEADER.Magic != 0x20B:
            raise AssetTableNotFound("not a 64-bit PE file; only x64 and arm64 builds are supported")
        self.data = Path(path).read_bytes()
        self.base = self.pe.OPTIONAL_HEADER.ImageBase
        self.sections = [(s.Name.rstrip(b"\0").decode(errors="replace"), s.VirtualAddress, s.PointerToRawData, s.SizeOfRawData) for s in self.pe.sections]
        rdata = next((s for s in self.sections if s[0] == ".rdata"), None)
        if rdata is None:
            raise AssetTableNotFound("no .rdata section")
        self.r0, self.r1 = rdata[2], rdata[2] + rdata[3]

    def va_to_offset(self, va):
        rva = va - self.base
        for _, vaddr, raw, size in self.sections:
            if vaddr <= rva < vaddr + size:
                return raw + rva - vaddr
        return None

    def offset_to_va(self, offset):
        for _, vaddr, raw, size in self.sections:
            if raw <= offset < raw + size:
                return self.base + vaddr + offset - raw
        return None

    def entry(self, offset):
        key_ptr, key_len, value_ptr, value_len = ENTRY.unpack_from(self.data, offset)
        key_off, value_off = self.va_to_offset(key_ptr), self.va_to_offset(value_ptr)
        if key_off is None or value_off is None or not 1 <= key_len < 512 or not 0 <= value_len < MAX_ASSET:
            return None
        key = self.data[key_off:key_off + key_len]
        if not key.startswith(b"/") or not all(32 <= c < 127 for c in key):
            return None
        return key.decode(), value_off, value_len


def find_table(image):
    needle = b"/index.html"
    hit = image.data.find(needle, image.r0, image.r1)
    while hit != -1:
        pair = struct.pack("<QQ", image.offset_to_va(hit), len(needle))
        slot = image.data.find(pair, image.r0, image.r1)
        while slot != -1:
            if image.entry(slot):
                start = slot
                while start - ENTRY.size >= image.r0 and image.entry(start - ENTRY.size):
                    start -= ENTRY.size
                end = slot
                while end + ENTRY.size <= image.r1 and image.entry(end):
                    end += ENTRY.size
                return start, (end - start) // ENTRY.size
            slot = image.data.find(pair, slot + 1, image.r1)
        hit = image.data.find(needle, hit + 1, image.r1)
    raise AssetTableNotFound("no embedded asset table with an /index.html entry in .rdata; the build format changed")


def extract(exe, out_dir):
    image = Image(exe)
    start, count = find_table(image)
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for i in range(count):
        key, value_off, value_len = image.entry(start + ENTRY.size * i)
        blob = image.data[value_off:value_off + value_len]
        try:
            raw, compression = brotli.decompress(blob), "brotli"
        except brotli.error:
            raw, compression = blob, "none"
        target = out_dir.joinpath(*key.lstrip("/").split("/"))
        if out_dir.resolve() not in target.resolve().parents:
            raise AssetTableNotFound(f"asset key leaves the output folder: {key}")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        rows.append({"key": key, "stored": value_len, "size": len(raw), "comp": compression, "sha256": hashlib.sha256(raw).hexdigest()[:16]})
    rows.sort(key=lambda r: r["key"])
    return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description="Extract the embedded UI files from a Windows Modrinth App.exe (Tauri build).")
    parser.add_argument("exe", type=Path)
    parser.add_argument("out", type=Path, help="output folder for the UI files")
    parser.add_argument("--table", type=Path, help="also write the asset table as JSON to this file")
    args = parser.parse_args(argv)
    try:
        rows = extract(args.exe, args.out)
    except AssetTableNotFound as err:
        sys.exit(f"Asset table not found in {args.exe.name}: {err}")
    if args.table:
        args.table.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    total = sum(r["size"] for r in rows)
    print(f"{len(rows)} files, {total} bytes, written to {args.out}")


if __name__ == "__main__":
    main()
