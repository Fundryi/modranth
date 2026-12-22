import argparse
import difflib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP_REPO = "modrinth/code"
EXTRAS_REPO = "creeperkatze/modrinth-extras"
MANIFEST_URL = "https://launcher-files.modrinth.com/updates.json"
COMPARE_FILE_CAP = 300
SOURCE_SUBDIRS = ("apps/app-frontend", "packages", "apps/app")
TEXT_SUFFIXES = {".js", ".mjs", ".cjs", ".ts", ".vue", ".json", ".css", ".scss", ".html", ".rs", ".toml", ".svg"}
BUNDLE_ONLY = "bundle only: checked with --bundle"
CHUNK_KINDS = {"ipc", "component", "text"}
EAGER = "files listed in index.html"
SKIP_DIRS = {"node_modules", ".git", "target", "dist", ".turbo"}


class GhError(RuntimeError):
    pass


def parse_pins(agents_md):
    section = re.search(r"^## Upstream pins[ \t]*\n(.*?)(?=^## |\Z)", agents_md, re.M | re.S)
    if not section:
        raise ValueError("AGENTS.md has no '## Upstream pins' section")
    pins = {}
    for line in section.group(1).splitlines():
        cells = [c.strip().strip("`") for c in line.strip().strip("|").split("|")]
        if len(cells) >= 3 and re.fullmatch(r"[0-9a-f]{40}", cells[2]):
            pins[cells[0]] = {"path": cells[1], "commit": cells[2], "date": cells[3] if len(cells) > 3 else ""}
    if not pins:
        raise ValueError("the Upstream pins table has no rows with a 40-character commit")
    return pins


def glob_regex(glob):
    out, i = "", 0
    while i < len(glob):
        if glob.startswith("**/", i):
            out, i = out + "(?:.*/)?", i + 3
        elif glob.startswith("**", i):
            out, i = out + ".*", i + 2
        elif glob[i] == "*":
            out, i = out + "[^/]*", i + 1
        elif glob[i] == "?":
            out, i = out + "[^/]", i + 1
        else:
            out, i = out + re.escape(glob[i]), i + 1
    return re.compile(out + r"\Z")


def glob_prefix(glob):
    parts = []
    for part in glob.split("/"):
        if "*" in part or "?" in part:
            break
        parts.append(part)
    return "/".join(parts)


def files_in_groups(groups, files):
    result = {name: [] for name in groups}
    for name, group in groups.items():
        patterns = [glob_regex(g) for g in group["globs"]]
        for f in files:
            paths = [f["filename"]] + ([f["previous_filename"]] if f.get("previous_filename") else [])
            if any(p.match(path) for p in patterns for path in paths):
                result[name].append(f)
    return result


def merge_compare_pages(pages):
    commits, files = [], {}
    for page in pages:
        commits.extend(page.get("commits") or [])
        for f in page.get("files") or []:
            files[f["filename"]] = f
    first = pages[0]
    return {
        "status": first.get("status"),
        "ahead_by": first.get("ahead_by", 0),
        "behind_by": first.get("behind_by", 0),
        "total_commits": first.get("total_commits", len(commits)),
        "commits": commits,
        "files": list(files.values()),
        "truncated": len(files) >= COMPARE_FILE_CAP,
    }


def new_changelog_lines(old, new):
    added = [line[2:] for line in difflib.ndiff(old.splitlines(), new.splitlines()) if line.startswith("+ ")]
    return [line for line in added if line.strip()]


def version_tuple(version):
    return tuple(int(x) for x in re.findall(r"\d+", version)[:3])


def text(value):
    return [[("text", value)]]


def media_split(query):
    m = re.fullmatch(r"\((min|max)-(width|height):\s*(\d+)px\)", query)
    if not m:
        return None
    side, axis, number = m.groups()
    return [("re", rf"{side}-{axis}:\s*\$\{{\s*[\w.$]+\s*\}}px"), ("re", rf"[\w$]+\s*=\s*{number}\b")]


def anchor_needles(anchor, tree):
    needles = plain_needles(anchor, tree)
    if tree == "source" or anchor["kind"] not in CHUNK_KINDS:
        return needles
    return [[[(*p, anchor.get("chunk") or EAGER) for p in alt] for alt in needle] for needle in needles]


def plain_needles(anchor, tree):
    kind, value = anchor["kind"], anchor["value"]
    if kind == "component":
        if tree == "source":
            return [[[("file", f"{value}.vue")], [("text", f"name: '{value}'")]]]
        return [[[("text", f"__name:{q}{value}{q}")] for q in "\"'`"]]
    if kind == "provide":
        key = value.split(":", 1)[1] if value.startswith("modrinth:") else value
        stem = key[:-len("Context")] if key.endswith("Context") else key
        return [[[("text", key)], [("text", stem[:1].upper() + stem[1:] + "Context")]]] + [text(f) for f in anchor.get("fields", [])]
    if kind == "selector":
        classes = re.findall(r"\.(-?[_a-zA-Z][\w-]*)", value)
        return [text(c) for c in classes] or [text(value)]
    if kind == "media":
        split = media_split(value)
        return [[[("text", value)]] + ([split] if split else [])]
    return [text(value)]


def applies(anchor, tree):
    return tree == "bundle" or not anchor.get("bundleOnly")


def needle_patterns(anchors, tree):
    return {p for a in anchors if applies(a, tree) for needle in anchor_needles(a, tree) for alt in needle for p in alt if p[0] != "file"}


def check_anchor(anchor, tree, found, file_names):
    if not applies(anchor, tree):
        return None
    missing = []
    for needle in anchor_needles(anchor, tree):
        if not any(all(p[1] in file_names if p[0] == "file" else p in found for p in alt) for alt in needle):
            missing.append(needle[0][0][1])
    return missing


def result_cell(missing):
    if missing is None:
        return BUNDLE_ONLY
    return "missing: " + ", ".join(f"`{m}`" for m in missing) if missing else "found"


def pattern_in(pattern, text_value):
    return pattern[1] in text_value if pattern[0] == "text" else re.search(pattern[1], text_value) is not None


def eager_files(dirs):
    names = set()
    for top in dirs:
        index = Path(top, "index.html")
        if index.is_file():
            names.update(re.findall(r"[\w.-]+\.js(?=[\"'])", index.read_text(encoding="utf-8")))
    return names


def read_by_loader(pattern, filename, eager):
    if len(pattern) < 3:
        return True
    if pattern[2] == EAGER:
        return not eager or filename in eager
    return re.fullmatch(re.escape(pattern[2]) + r"-[\w-]{8}\.js", filename) is not None


def scan_tree(dirs, needles):
    pending, found, names, eager = set(needles), set(), set(), eager_files(dirs)
    for top in dirs:
        for dirpath, dirnames, filenames in os.walk(top):
            dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
            for filename in filenames:
                names.add(filename)
                if not pending or Path(filename).suffix.lower() not in TEXT_SUFFIXES:
                    continue
                try:
                    content = Path(dirpath, filename).read_text(encoding="utf-8", errors="ignore")
                except OSError:
                    continue
                hits = {n for n in pending if read_by_loader(n, filename, eager) and pattern_in(n, content)}
                found |= hits
                pending -= hits
    return found, names


def load_anchors(root):
    manifests = sorted((root / "web" / "modules").glob("*/manifest.json"))
    if not manifests:
        raise ValueError("no module manifest in web/modules")
    anchors, verified = [], []
    for path in manifests:
        manifest = json.loads(path.read_text(encoding="utf-8"))
        verified += manifest.get("verifiedOn", [])
        for strategy in manifest["strategies"]:
            for a in strategy["anchors"]:
                value = next(a[k] for k in ("command", "id", "path", "name", "css", "value", "key", "query") if k in a)
                anchors.append({"module": manifest["id"], "strategy": strategy["id"], "kind": a["kind"], "value": value,
                                "fields": a.get("fields", []), "bundleOnly": a.get("bundleOnly", False), "chunk": a.get("chunk")})
    return anchors, verified


def parse_cargo(cargo_toml, cargo_lock):
    def search(pattern, text):
        m = re.search(pattern, text, re.M | re.S)
        return m.group(1) if m else None

    facts = {
        "tauri version": search(r'^tauri\s*=\s*"=?([^"]+)"', cargo_toml),
        "tauri git rev": search(r'^tauri\s*=\s*\{[^}]*?rev\s*=\s*"([0-9a-f]+)"', cargo_toml),
        "updater fork rev": search(r'^tauri-plugin-updater\s*=\s*\{[^}]*?rev\s*=\s*"([0-9a-f]+)"', cargo_toml),
    }
    for crate in ("wry", "tauri-runtime-wry", "tao", "webview2-com", "webkit2gtk"):
        facts[f"{crate} (lock)"] = search(rf'\[\[package\]\]\r?\nname = "{re.escape(crate)}"\r?\nversion = "([^"]+)"', cargo_lock)
    return facts


def gh_api(path, raw=False):
    cmd = ["gh", "api", path]
    if raw:
        cmd += ["-H", "Accept: application/vnd.github.raw"]
    result = subprocess.run(cmd, capture_output=True, timeout=180)
    if result.returncode != 0:
        raise GhError(f"gh api {path}: {result.stderr.decode('utf-8', 'replace').strip()[:300]}")
    out = result.stdout.decode("utf-8", "replace")
    return out if raw else json.loads(out)


def gh_raw_or_empty(repo, path, ref):
    try:
        return gh_api(f"repos/{repo}/contents/{path}?ref={ref}", raw=True)
    except GhError as err:
        if "404" in str(err) or "Not Found" in str(err):
            return ""
        raise


def compare(repo, base, head):
    pages, page = [], 1
    while True:
        data = gh_api(f"repos/{repo}/compare/{base}...{head}?per_page=100&page={page}")
        pages.append(data)
        got = sum(len(p.get("commits") or []) for p in pages)
        if got >= data.get("total_commits", 0) or not data.get("commits") or page >= 30:
            return merge_compare_pages(pages)
        page += 1


def commit_date(repo, sha):
    return gh_api(f"repos/{repo}/commits/{sha}")["commit"]["committer"]["date"]


def commits_touching(repo, path, head, since, allowed):
    items = gh_api(f"repos/{repo}/commits?path={path}&sha={head}&since={since}&per_page=100")
    return [c for c in items if c["sha"] in allowed]


def subject(commit):
    return commit["commit"]["message"].splitlines()[0][:100]


def vendor_files(vendor_dir):
    try:
        out = subprocess.run(["git", "-C", str(vendor_dir), "ls-files"], capture_output=True, timeout=120, check=True)
        return out.stdout.decode("utf-8", "replace").splitlines()
    except (OSError, subprocess.CalledProcessError):
        return [str(p.relative_to(vendor_dir)).replace("\\", "/") for p in vendor_dir.rglob("*") if p.is_file()]


class Report:
    def __init__(self):
        self.lines, self.verdict, self.todo = [], [], []

    def add(self, *lines):
        self.lines.extend(lines)

    def section(self, title, fn):
        self.add("", f"## {title}", "")
        try:
            fn()
        except (GhError, OSError, ValueError, KeyError, subprocess.SubprocessError) as err:
            self.add(f"**Section failed:** {err}")
            self.verdict.append(f"- {title}: check failed ({err.__class__.__name__}), see the section")


def section_releases(rep, verified):
    newest_verified = max(verified, key=version_tuple)
    releases = gh_api(f"repos/{APP_REPO}/releases?per_page=50")
    tags = [(r["tag_name"].lstrip("v"), r["published_at"][:10]) for r in releases
            if r["tag_name"].startswith("v") and not r["prerelease"] and not r["draft"]]
    newer = [t for t in tags if version_tuple(t[0]) > version_tuple(newest_verified)]
    rep.add(f"Verified on: {', '.join(verified)} (newest {newest_verified}).",
            f"Newest GitHub release: {tags[0][0]} ({tags[0][1]})." if tags else "No v* releases found.")
    try:
        req = urllib.request.Request(MANIFEST_URL, headers={"User-Agent": "modranth-upstream-check"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            manifest = json.loads(resp.read().decode("utf-8"))
        win = manifest.get("platforms", {}).get("windows-x86_64", {}).get("url", "none")
        rep.add(f"Updater manifest: {manifest.get('version')} ({str(manifest.get('pub_date', ''))[:10]}), windows-x86_64 payload {win}.")
    except (OSError, ValueError) as err:
        rep.add(f"Updater manifest: fetch failed ({err}).")
    if newer:
        rep.add("", "| Version | Published |", "|---|---|", *[f"| {v} | {d} |" for v, d in newer])
        rep.verdict.append(f"- App releases: {len(newer)} newer than {newest_verified}: {', '.join(v for v, _ in newer)}")
        rep.todo.append(f"New app release {newer[0][0]}: follow docs/UPSTREAM.md step 3a (installer, extract, anchor check with --bundle, VM tests).")
    else:
        rep.add("", "No release newer than the verified version.")
        rep.verdict.append(f"- App releases: none newer than {newest_verified}")


def section_app(rep, base, groups, vendor_dir):
    repo_info = gh_api(f"repos/{APP_REPO}")
    head = repo_info["default_branch"]
    head_sha = gh_api(f"repos/{APP_REPO}/commits/{head}")["sha"]
    since = commit_date(APP_REPO, base)
    cmp = compare(APP_REPO, base, head)
    rep.add(f"Range: `{base[:10]}` ({since[:10]}) to `{head}` `{head_sha[:10]}`: status {cmp['status']}, "
            f"{cmp['total_commits']} commits, {len(cmp['files'])} files in the compare list.")
    known = vendor_files(vendor_dir)
    dead = [(g, glob) for g, grp in groups.items() for glob in grp["globs"] if not any(glob_regex(glob).match(p) for p in known)]
    if dead:
        rep.add("", f"**Watch globs that match no file in `{vendor_dir.name}` (file moved or removed, fix tools/upstream_watch.json):**",
                *[f"- {g}: `{glob}`" for g, glob in dead])
        rep.todo.append("Fix the watch globs that match nothing (listed in the modrinth/code section).")
        print(f"WARNING: {len(dead)} watch glob(s) match no file", file=sys.stderr)
    by_group = files_in_groups(groups, cmp["files"])
    if cmp["truncated"]:
        rep.add("", f"**The compare file list is capped at {COMPARE_FILE_CAP} files and is truncated.** "
                    "Watch groups below are filled from per-path commit listings instead.")
        allowed = {c["sha"] for c in cmp["commits"]}
        for name, group in groups.items():
            for prefix in sorted({glob_prefix(g) for g in group["globs"]}):
                hits = commits_touching(APP_REPO, prefix, head_sha, since, allowed)
                if hits and prefix not in {f["filename"] for f in by_group[name]}:
                    by_group[name].append({"filename": prefix, "status": f"{len(hits)} commits: " + "; ".join(subject(c) for c in hits[:5])})
    rep.add("", "| Watch group | Changed files |", "|---|---|")
    for name, changed in by_group.items():
        cell = "<br>".join(f"`{f['filename']}` ({f['status']})" for f in changed) if changed else "no change"
        rep.add(f"| {name} | {cell} |")
    watched = {f["filename"] for fs in by_group.values() for f in fs}
    other = [f for f in cmp["files"] if f["filename"] not in watched]
    rep.add("", f"Changed files outside every watch group: {len(other)}" + (" (of the capped list)." if cmp["truncated"] else "."))
    if cmp["commits"]:
        rep.add("", "Commits (newest last, first 40):", "", *[f"- `{c['sha'][:10]}` {subject(c)}" for c in cmp["commits"][:40]])
    changed_groups = [n for n, fs in by_group.items() if fs]
    for name, changed in by_group.items():
        rep.verdict.append(f"- {name}: " + ("changed: read " + ", ".join(f"`{f['filename']}`" for f in changed[:8])
                                            + (" ..." if len(changed) > 8 else "") if changed else "no change"))
    for name in changed_groups:
        rep.todo.append(f"{name}: {groups[name]['action']}.")
    if changed_groups:
        rep.todo.append(f"Read a watched diff: `gh api repos/{APP_REPO}/compare/{base[:12]}...{head_sha[:12]} --jq '.files[] | select(.filename==\"<path>\") | .patch'` (capped list: `gh api repos/{APP_REPO}/commits/<sha>` per commit).")


def section_anchors(rep, anchors, source, bundle):
    rep.add(f"Anchors from `web/modules/*/manifest.json`. Source tree: `{source}`" + (f"; bundle: `{bundle}`." if bundle else "; no bundle given (use --bundle)."))
    trees = [("source", [str(Path(source, s)) for s in SOURCE_SUBDIRS])]
    if bundle:
        trees.append(("bundle", [str(bundle)]))
    results = {}
    for tree, dirs in trees:
        missing_dirs = [d for d in dirs if not Path(d).is_dir()]
        if missing_dirs:
            raise OSError(f"{tree} folder not found: {', '.join(missing_dirs)}")
        found, names = scan_tree(dirs, needle_patterns(anchors, tree))
        results[tree] = [check_anchor(a, tree, found, names) for a in anchors]
    header = "| Module | Strategy | Kind | Value | " + " | ".join(t for t, _ in trees) + " |"
    rep.add("", header, "|" + "---|" * (4 + len(trees)))
    for i, a in enumerate(anchors):
        cells = [result_cell(results[t][i]) for t, _ in trees]
        rep.add(f"| {a['module']} | {a['strategy']} | {a['kind']} | `{a['value']}` | " + " | ".join(cells) + " |")
    for tree, _ in trees:
        n = sum(1 for r in results[tree] if r)
        skipped = results[tree].count(None)
        rep.verdict.append(f"- Anchors ({tree}): {len(anchors) - n - skipped} found, {skipped} bundle only, {n} missing")
        if n:
            rep.todo.append(f"Anchors missing in the {tree}: decide per anchor whether the value moved (update it) or the control point is gone (change the strategy); docs/UPSTREAM.md step 3b.")


def scope_folders(scope_md):
    return set(re.findall(r"^\|\s*`([^`/]+)`\s*\|", scope_md, re.M))


def section_extras(rep, base):
    head = gh_api(f"repos/{EXTRAS_REPO}")["default_branch"]
    head_sha = gh_api(f"repos/{EXTRAS_REPO}/commits/{head}")["sha"]
    since = commit_date(EXTRAS_REPO, base)
    cmp = compare(EXTRAS_REPO, base, head_sha)
    rep.add(f"Range: `{base[:10]}` ({since[:10]}) to `{head}` `{head_sha[:10]}`: {cmp['total_commits']} commits, {len(cmp['files'])} files.")

    def feature_dirs(ref):
        try:
            return {e["name"] for e in gh_api(f"repos/{EXTRAS_REPO}/contents/src/features?ref={ref}") if e["type"] == "dir"}
        except GhError:
            return set()

    before, after = feature_dirs(base), feature_dirs(head_sha)
    touched = {f["filename"].split("/")[2] for f in cmp["files"] if f["filename"].startswith("src/features/") and f["filename"].count("/") >= 3}
    scoped = scope_folders((ROOT / "docs" / "SCOPE.md").read_text(encoding="utf-8"))
    allowed = {c["sha"] for c in cmp["commits"]}
    rows = []
    for name in sorted(touched | (after ^ before)):
        state = "new" if name not in before else "removed" if name not in after else "changed"
        subjects = "; ".join(subject(c) for c in commits_touching(EXTRAS_REPO, f"src/features/{name}", head_sha, since, allowed)[:5])
        rows.append(f"| `{name}` | {state} | {'yes' if name in scoped else '**no row**'} | {subjects or '-'} |")
    if rows:
        rep.add("", "| Feature folder | State | Row in SCOPE.md | Commits |", "|---|---|---|---|", *rows)
    else:
        rep.add("", "No feature folder changed.")
    unscoped_all = sorted(after - scoped)
    if unscoped_all:
        rep.add("", "Feature folders at head with no row in docs/SCOPE.md: " + ", ".join(f"`{n}`" for n in unscoped_all) + ".")
    new_lines = new_changelog_lines(gh_raw_or_empty(EXTRAS_REPO, "CHANGELOG.md", base), gh_raw_or_empty(EXTRAS_REPO, "CHANGELOG.md", head_sha))
    rep.add("", f"New CHANGELOG.md lines: {len(new_lines)}.", *(["", "```text", *new_lines[:60], "```"] if new_lines else []))
    rep.verdict.append(f"- modrinth-extras: {cmp['total_commits']} commits, {len(rows)} feature folders touched, {len(unscoped_all)} folders without a SCOPE row")
    if rows or unscoped_all:
        rep.todo.append("modrinth-extras: review the touched feature folders; add a SCOPE.md row with a verdict for every folder marked **no row** (docs/UPSTREAM.md step 3c).")


def section_tauri(rep, base):
    head_sha = gh_api(f"repos/{APP_REPO}/commits/{gh_api(f'repos/{APP_REPO}')['default_branch']}")["sha"]
    at_base = parse_cargo(gh_api(f"repos/{APP_REPO}/contents/Cargo.toml?ref={base}", raw=True), gh_api(f"repos/{APP_REPO}/contents/Cargo.lock?ref={base}", raw=True))
    at_head = parse_cargo(gh_api(f"repos/{APP_REPO}/contents/Cargo.toml?ref={head_sha}", raw=True), gh_api(f"repos/{APP_REPO}/contents/Cargo.lock?ref={head_sha}", raw=True))
    recon08 = (ROOT / "docs" / "recon" / "08-start-hook.md").read_text(encoding="utf-8")
    documented = {
        "tauri git rev": (re.search(r"Tauri at the pinned rev `([0-9a-f]+)`", recon08) or [None, None])[1],
        "updater fork rev": (re.search(r"fork rev `([0-9a-f]+)`", recon08) or [None, None])[1],
    }
    rep.add("Documented revisions are read from docs/recon/08-start-hook.md.", "", "| Item | In docs | At base | At head | Result |", "|---|---|---|---|---|")
    changed = []
    for item in at_head:
        doc = documented.get(item)
        ref_value = doc or at_base[item]
        same = at_head[item] is not None and ref_value is not None and (at_head[item].startswith(ref_value) or ref_value.startswith(at_head[item]))
        if not same:
            changed.append(item)
        rep.add(f"| {item} | {doc or '-'} | {at_base[item] or '-'} | {at_head[item] or '-'} | {'same' if same else '**changed**'} |")
    rep.verdict.append("- Tauri pins: " + ("same" if not changed else "changed: " + ", ".join(changed)))
    if changed:
        rep.todo.append("Tauri pins moved: re-read the recon claims listed in docs/UPSTREAM.md step 3d at the new revisions.")


def main(argv=None):
    parser = argparse.ArgumentParser(description="On-demand upstream check for modranth. Read-only against upstream.")
    parser.add_argument("--base", help="modrinth/code commit to compare from (default: the pin in AGENTS.md)")
    parser.add_argument("--out", help="also write the report to this file")
    parser.add_argument("--source", default=str(ROOT / "vendor" / "modrinth-code"), help="modrinth/code source tree for the anchor check")
    parser.add_argument("--bundle", help="extracted app bundle folder for the anchor check")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    if not shutil.which("gh"):
        print("The GitHub CLI `gh` is not on PATH. Install it from https://cli.github.com and run `gh auth login`.", file=sys.stderr)
        return 2
    if subprocess.run(["gh", "auth", "status"], capture_output=True, timeout=60).returncode != 0:
        print("`gh` is not logged in. Run `gh auth login` (read-only use is enough).", file=sys.stderr)
        return 2

    pins = parse_pins((ROOT / "AGENTS.md").read_text(encoding="utf-8"))
    app_pin, extras_pin = pins[APP_REPO], pins[EXTRAS_REPO]
    groups = json.loads((ROOT / "tools" / "upstream_watch.json").read_text(encoding="utf-8"))["groups"]
    anchors, verified = load_anchors(ROOT)
    base = args.base or app_pin["commit"]

    rep = Report()
    rep.add("# Upstream check", "",
            f"Pins: modrinth/code `{app_pin['commit'][:10]}` ({app_pin['date']}), modrinth-extras `{extras_pin['commit'][:10]}` ({extras_pin['date']}).",
            f"Compare base for modrinth/code: `{base[:10]}`" + (" (from --base)." if args.base else " (the pin)."))
    rep.section("App releases", lambda: section_releases(rep, verified))
    rep.section("modrinth/code since the base", lambda: section_app(rep, base, groups, ROOT / app_pin["path"]))
    rep.section("Anchors", lambda: section_anchors(rep, anchors, args.source, args.bundle))
    rep.section("modrinth-extras since the pin", lambda: section_extras(rep, extras_pin["commit"]))
    rep.section("Tauri pins", lambda: section_tauri(rep, base))
    rep.add("", "## Verdict", "", *rep.verdict, "", "What to do next:", "")
    rep.add(*([f"{i}. {t}" for i, t in enumerate(rep.todo, 1)] or ["Nothing. Add a row to the Last check table in docs/UPSTREAM.md."]))
    text = "\n".join(rep.lines) + "\n"
    print(text, end="")
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
