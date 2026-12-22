import tempfile
import unittest
from pathlib import Path

import upstream_check as uc

PIN_TABLE = """# x

## Upstream pins

| Upstream | Local path | Commit | Date |
|---|---|---|---|
| `example/app` | `vendor/app` | `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` | 2030-01-02 |
| `example/ext` | `vendor/ext` | `bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb` | 2030-01-03 |

Update a pin in the same commit.

## Next

| `other/repo` | `x` | `cccccccccccccccccccccccccccccccccccccccc` | 2030-01-04 |
"""


def scan(files, anchors, tree):
    with tempfile.TemporaryDirectory() as tmp:
        for name, body in files.items():
            Path(tmp, name).parent.mkdir(parents=True, exist_ok=True)
            Path(tmp, name).write_text(body, encoding="utf-8")
        found, names = uc.scan_tree([tmp], uc.needle_patterns(anchors, tree))
    return [uc.check_anchor(a, tree, found, names) for a in anchors]


class PinTable(unittest.TestCase):
    def test_reads_only_the_pin_section(self):
        pins = uc.parse_pins(PIN_TABLE)
        self.assertEqual(set(pins), {"example/app", "example/ext"})
        self.assertEqual(pins["example/app"]["path"], "vendor/app")
        self.assertEqual(pins["example/ext"]["date"], "2030-01-03")

    def test_missing_section_fails(self):
        with self.assertRaises(ValueError):
            uc.parse_pins("# nothing here\n")


class Globs(unittest.TestCase):
    def test_glob_forms(self):
        self.assertTrue(uc.glob_regex("apps/x/**").match("apps/x/a/b.vue"))
        self.assertTrue(uc.glob_regex("apps/x/*.json").match("apps/x/core.json"))
        self.assertFalse(uc.glob_regex("apps/x/*.json").match("apps/x/sub/core.json"))
        self.assertFalse(uc.glob_regex("apps/x/App.vue").match("apps/x/App.vue.bak"))
        self.assertEqual(uc.glob_prefix("apps/x/ads_*.rs"), "apps/x")

    def test_renamed_file_counts_for_its_old_path(self):
        groups = {"g": {"globs": ["src/old.ts"]}}
        files = [{"filename": "src/new.ts", "previous_filename": "src/old.ts", "status": "renamed"}]
        self.assertEqual(len(uc.files_in_groups(groups, files)["g"]), 1)


class Compare(unittest.TestCase):
    def test_pages_merge_and_cap(self):
        page1 = {"status": "ahead", "ahead_by": 3, "total_commits": 3, "commits": [{"sha": "1"}, {"sha": "2"}],
                 "files": [{"filename": f"f{i}"} for i in range(uc.COMPARE_FILE_CAP)]}
        page2 = {"commits": [{"sha": "3"}], "files": [{"filename": "f0"}]}
        merged = uc.merge_compare_pages([page1, page2])
        self.assertEqual(len(merged["commits"]), 3)
        self.assertEqual(len(merged["files"]), uc.COMPARE_FILE_CAP)
        self.assertTrue(merged["truncated"])

    def test_changelog_new_lines(self):
        old = "# Log\n## 1.0\n- a\n"
        new = "# Log\n## 1.1\n- b\n\n## 1.0\n- a\n"
        self.assertEqual(uc.new_changelog_lines(old, new), ["## 1.1", "- b"])


class Anchors(unittest.TestCase):
    def test_bundle_forms(self):
        anchors = [
            {"kind": "component", "value": "promotion"},
            {"kind": "media", "value": "(min-width: 900px)"},
            {"kind": "selector", "value": ".side .slot"},
            {"kind": "ipc", "value": "plugin:x|y"},
            {"kind": "provide", "value": "modrinth:pageContext", "fields": ["showAds", "gone"]},
        ]
        bundle = {"assets/index.js": "__name:`promotion`,q=900,m=w(`(min-width: ${q}px)`);`side` `slot` plugin:x|y PageContext showAds"}
        self.assertEqual(scan(bundle, anchors, "bundle"), [[], [], [], [], ["gone"]])

    def test_missing_and_source_component(self):
        anchors = [{"kind": "component", "value": "promotion"}, {"kind": "text", "value": "https://e.example/a"}]
        self.assertEqual(scan({"src/promotion.vue": "<template/>"}, anchors, "source"), [[], ["https://e.example/a"]])
        self.assertEqual(scan({"src/other.js": "__name:\"promo\""}, anchors[:1], "bundle"), [['__name:"promotion"']])

    def test_bundle_only_is_skipped_in_source_and_checked_in_bundle(self):
        anchors = [{"kind": "text", "value": "a:`b`", "bundleOnly": True}]
        self.assertEqual(scan({"src/a.ts": "x"}, anchors, "source"), [None])
        self.assertEqual(uc.result_cell(None), "bundle only: checked with --bundle")
        self.assertEqual(scan({"assets/a.js": "x"}, anchors, "bundle"), [["a:`b`"]])
        self.assertEqual(scan({"assets/a.js": "{a:`b`}"}, anchors, "bundle"), [[]])

    def test_chunk_limits_the_search_to_that_lazy_file(self):
        bundle = {
            "index.html": '<script type="module" src="/assets/index-AAAAAAAA.js"></script>',
            "assets/index-AAAAAAAA.js": "eager",
            "assets/Page-B-c2cfDy.js": "lazy __name:`Header`",
            "assets/Pages-DqaeBrjc.js": "other",
        }
        anchors = [
            {"kind": "text", "value": "eager"},
            {"kind": "text", "value": "lazy"},
            {"kind": "text", "value": "lazy", "chunk": "Page"},
            {"kind": "component", "value": "Header", "chunk": "Page"},
            {"kind": "text", "value": "other", "chunk": "Page"},
        ]
        self.assertEqual(scan(bundle, anchors, "bundle"), [[], ["lazy"], [], [], ["other"]])


if __name__ == "__main__":
    unittest.main()
