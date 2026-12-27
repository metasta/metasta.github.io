"""Offline checks for the publication guardrails."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import releases
from fields import FontFields
from figures import embed_figures
from update import FACES, SITE, Site, build, check_ivs, replace_once, seiji_tables
from webfonts import SeijiText, SpecimenText, chars_for


class UpdateTests(unittest.TestCase):
    def test_illustrations_are_not_part_of_the_text_subsets(self):
        page = ('<samp data-outline="asebi"><span>𩅰</span></samp>'
                '<samp data-outline="serif-regular"><span>静</span></samp>'
                '<samp data-outline="sans-regular"><span>静</span></samp>'
                '<samp data-outline="rounded-regular"><span>静</span></samp>')
        for parser in (SpecimenText, SeijiText):
            for parts in parser(page).text.values():
                self.assertFalse(set("静𩅰") & set(chars_for(parts)))

    def test_figures_preserve_inputs_and_replace_outlines(self):
        source = ('<defs id="specimen-paths"></defs>'
                  '<samp data-outline="asebi"><span>余</span></samp>'
                  '<samp data-outline="asebi"><span>余&#xE0100;</span></samp>'
                  '<samp data-outline="asebi"><span>余</span></samp>')
        drawings = {("asebi", "余"): ("M1 2Z", 1000, 1000),
                    ("asebi", "余\U000e0100"): ("M3 4Z", 1000, 1000)}
        page = embed_figures(source, drawings)
        self.assertEqual(page.count('<path '), 2)
        self.assertEqual(page.count('<use href="#outline-asebi-4f59"'), 2)
        self.assertIn('href="#outline-asebi-4f59-e0100"', page)
        self.assertIn("余&#xE0100;", page)
        self.assertEqual(embed_figures(page, drawings), page)
        drawings["asebi", "余"] = ("M5 6Z", 1000, 1000)
        self.assertEqual(embed_figures(page, drawings), page.replace("M1 2Z", "M5 6Z"))
        for broken in (source.replace("&#xE0100;", ""), source.replace("余", "字"),
                       source.replace("specimen-paths", "missing")):
            with self.assertRaises(ValueError):
                embed_figures(broken, drawings)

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

    def test_seiji_upgrade_refreshes_local_and_published_paths(self):
        site = Site(SITE)
        page = "seiji/index.html"
        tag = "v99.999"
        url = f"https://github.com/metasta/seiji-fonts/releases/download/{tag}/Seiji-99.999.zip"
        published = {key: (f"{releases.WEB}/releases/{tag}/{stem}-0123456789abcdef.woff2", b"")
                     for key, stem in FACES.items()}
        # Keep the real HTML/CSS. Stub just the downloads, font production and file reads for hashes.
        with (patch.object(releases, "release", return_value=(tag, url, b"")),
              patch.object(releases, "check_links"),
              patch.object(releases, "published_fonts", return_value=published),
              patch("update.ZipFile"), patch("update.generate", side_effect=lambda s, z, html, *args: html),
              patch.object(site, "refresh") as refresh):
            build(site, "seiji")
        self.assertEqual(site.text(page).count(url), 2)
        self.assertIn("seiji-coverage-99.999.js?", site.text(page))
        for link, _ in published.values():
            self.assertIn(link, site.text(page))
        for group in ("sample", "setting"):
            self.assertIn("-99.999.woff2?", site.text(f"assets/seiji-{group}-fonts.css"))
        self.assertIn("nagame/index.html", [call.args[0] for call in refresh.call_args_list])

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

    def test_both_trials_use_the_current_asebi_inventory(self):
        version = releases.sha256((SITE / "assets/asebi-coverage.js").read_bytes()).hexdigest()[:12]
        for page, marker in (("asebi-mincho", "data-trial-coverage"), ("seiji", "data-asebi-coverage")):
            html = (SITE / page / "index.html").read_text(encoding="utf-8")
            self.assertIn(f'../assets/asebi-coverage.js?v={version}" {marker}', html)

    def test_wrong_archive_rejected(self):
        info = {"tag_name": "v1.001", "prerelease": False, "draft": False,
                "assets": [{"name": "Seiji-1.001.zip", "digest": "sha256:bad",
                            "browser_download_url": "https://github.com/metasta/seiji-fonts/releases/download/v1.001/Seiji-1.001.zip"}]}
        with patch.object(releases, "get", side_effect=[json.dumps(info), b"wrong ZIP"]):
            with self.assertRaisesRegex(ValueError, "digest"):
                releases.release("seiji")

    def test_ivs_is_checked_for_every_face(self):
        page = ('<ul class="font-ivs-list"><li><input aria-label="芸を指定" '
                'readonly value="芸&#xE0102;"></li></ul>')
        listed = FontFields(page).ivs
        def face(vs):
            return {"variations": {ord("芸"): {vs: 1}}, "codepoints": list(map(ord, "弁当解余"))}
        check_ivs(listed, {"a": face(0xE0102)})
        with self.assertRaises(ValueError):
            check_ivs(listed, {"a": face(0xE0102), "b": face(0xE0100)})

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
