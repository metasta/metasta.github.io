"""Offline checks for the publication guardrails."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import releases
from update import Site, check_ivs, replace_once, seiji_tables
from webfonts import SeijiText, SpecimenText, chars_for


class UpdateTests(unittest.TestCase):
    def test_asebi_coverage_example_goes_in_reading_subset(self):
        samples = SpecimenText(
            '<p>小雨を表す「<samp class="asebi-type asebi-coverage-form">𩅰</samp>」</p>'
        ).text
        self.assertEqual(chars_for(samples["reading"]), "𩅰")
        self.assertEqual(chars_for(samples["cover"]), "")

    def test_comparison_characters_go_to_all_three_regular_subsets(self):
        samples = SeijiText("""
            <figure>
              <div><samp class="seiji-mincho">静</samp><span>明朝</span></div>
              <div><samp class="seiji-gothic">静</samp><span>ゴシック</span></div>
              <div><samp class="seiji-rounded">静</samp><span>丸ゴシック</span></div>
            </figure>""").text
        self.assertEqual({key for key, parts in samples.items() if "静" in chars_for(parts)},
                         {"serif-regular-sample", "sans-regular-setting", "rounded-regular-sample"})
        for parts in samples.values():
            self.assertNotIn("ゴ", chars_for(parts))

    def test_seiji_shares_only_identical_codepoint_lists(self):
        manifest = {
            "a": {"codepoints": [1, 2], "calt": {"glyphs": {1: 4}}},
            "b": {"codepoints": [1, 3], "calt": {"glyphs": {1: 5}}},
            "c": {"codepoints": [1, 2], "calt": {"glyphs": {1: 6}}},
        }
        lists, faces = seiji_tables(manifest)
        self.assertEqual(lists, [[1, 2], [1, 3]])
        for face in faces.values():
            face["codepoints"] = lists[face["codepoints"]]
        self.assertEqual(faces, manifest)

    def test_trial_subsets_include_all_presets_and_selectors_only(self):
        samples = SeijiText("""
            <p class="seiji-mincho">静</p>
            <template data-seiji-preset="a" data-title="例">花弁
花</template>
            <template data-seiji-preset="b">余&#xE0100;　余韻</template>
            <template data-seiji-trial-resources>除外</template>""")
        self.assertEqual(chars_for(samples.presets), "".join(sorted("花弁余韻　\U000E0100")))
        self.assertNotIn("韻", chars_for(samples.text["serif-regular-sample"]))

    def test_no_writes_before_finish_and_no_clobbering_edits(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            old = root / "page"
            old.write_text("before")
            site = Site(root)
            site.put("new", b"font")
            site.put("page", "updated")
            with self.assertRaises(SystemExit):
                site.finish(True)
            self.assertEqual(old.read_text(), "before")
            old.write_text("edited")
            with self.assertRaises(RuntimeError):
                site.finish(False)
            self.assertFalse((root / "new").exists())
            self.assertEqual(old.read_text(), "edited")

    def test_version_field_must_be_unambiguous(self):
        for value in ("", "version version"):
            with self.assertRaises(ValueError):
                replace_once(value, "version", "updated")

    def test_asebi_comparison_keeps_its_source_when_the_release_changes(self):
        repo = releases.REPOS["asebi"]
        prefix = f"https://github.com/metasta/{repo}/blob/"
        source = "1f7465ef57d84d46497125b9e3289c5347319732/docs/kanji.txt"
        with patch.object(releases, "get") as get:
            releases.check_links(f'{prefix}{source}#L5758', repo, "v2.009")
            get.assert_called_once_with(f"https://raw.githubusercontent.com/metasta/{repo}/{source}")
            for stale in ("v2.008/README.md", "v2.008/docs/kanji.txt", "a" * 40 + "/README.md"):
                with self.assertRaises(ValueError):
                    releases.check_links(prefix + stale, repo, "v2.009")

    def test_wrong_archive_rejected(self):
        info = {"tag_name": "v1.001", "prerelease": False, "draft": False,
                "assets": [{"name": "Seiji-1.001.zip", "digest": "sha256:bad",
                            "browser_download_url": "https://github.com/metasta/seiji-fonts/releases/download/v1.001/Seiji-1.001.zip"}]}
        with patch.object(releases, "get", side_effect=[json.dumps(info), b"wrong ZIP"]):
            with self.assertRaisesRegex(ValueError, "digest"):
                releases.release("seiji")

    def test_ivs_is_checked_for_every_face(self):
        page = '字形を指定できる1字<input value="芸&#xE0102;" readonly aria-label="VS付きの芸">'
        def face(vs):
            return {"variations": {ord("芸"): {vs: 1}}, "codepoints": list(map(ord, "弁当解余"))}
        self.assertEqual(check_ivs(page, {"a": face(0xE0102)}), page)
        with self.assertRaises(ValueError):
            check_ivs(page, {"a": face(0xE0102), "b": face(0xE0100)})

    def test_missing_or_stale_deployment_stops_update(self):
        with patch.object(releases, "get", return_value='{"releases":{}}'):
            with self.assertRaisesRegex(ValueError, "配信"):
                releases.published_fonts("v1.001", b"zip", {})

    def test_mismatched_remote_font_is_rejected(self):
        receipt = {"archive_sha256": releases.sha256(b"zip").hexdigest(),
                   "files": {"SeijiMincho-Regular-0000000000000000.woff2": "0" * 64}}
        index = json.dumps({"releases": {"v1.001": receipt}})
        with patch.object(releases, "get", side_effect=[index, b"different"]):
            with self.assertRaisesRegex(ValueError, "digest"):
                releases.published_fonts("v1.001", b"zip", {"serif-regular": "SeijiMincho-Regular"})

    def test_missing_cache_key_does_not_leave_half_updated_css(self):
        site = Site(Path("."))
        site.pending["assets/a.css"] = b"fonts/test.woff2?v=0123456789ab"
        site.pending["assets/fonts/test.woff2"] = b"abc"
        with self.assertRaises(ValueError):
            site.refresh("assets/a.css", r"fonts/test\.woff2", 2)
        self.assertEqual(site.text("assets/a.css"), "fonts/test.woff2?v=0123456789ab")
