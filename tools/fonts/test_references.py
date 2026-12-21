from base64 import b64encode
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from update import embed_cover
from verify import check_assets


class ReferenceTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.site = Path(tmp.name) / "back-in-type-continued"
        self.assets = self.site / "assets"
        self.fonts = self.assets / "fonts"
        self.fonts.mkdir(parents=True)

    def test_relative_and_public_urls_exclude_external_delivery(self):
        (self.fonts / "sample.woff2").touch()
        (self.fonts / "trial.woff2").touch()
        (self.assets / "seiji-coverage-1.001.js").touch()
        (self.assets / "sample.css").write_text('src:url("fonts/sample.woff2?v=1")')
        (self.site / "nagame-theme.txt").write_text(
            'url(https://metasta.github.io/back-in-type-continued/assets/fonts/trial.woff2)')
        (self.site / "index.html").write_text(
            '<link href="https://metasta.github.io/seiji-fonts/web/releases/v1.001/full.woff2">'
            '<script src="assets/seiji-coverage-1.001.js?v=2"></script>')
        output = StringIO()
        with redirect_stdout(output):
            check_assets(self.site)
        self.assertNotIn("参照なし", output.getvalue())
        self.assertIn("WOFF2 2本", output.getvalue())

    def test_cover_and_fallback_must_match_after_an_update(self):
        page = self.site / "seiji/index.html"
        page.parent.mkdir()
        font = self.fonts / "sample.woff2"
        before = embed_cover('<style id="cover-font"></style>', font.name, b"old", "Example", 400)
        after = embed_cover(before, font.name, b"new", "Example", 400)
        font.write_bytes(b"new")
        stale = after.replace(b64encode(b"new").decode(), b64encode(b"old").decode())
        for text in (before, stale, after + after, ""):
            page.write_text(text)
            with self.assertRaisesRegex(SystemExit, "seiji/index.html"):
                check_assets(self.site)
        page.write_text(after)
        with redirect_stdout(StringIO()):
            check_assets(self.site)
        self.assertEqual(after, embed_cover(after, font.name, b"new", "Example", 400))

    def test_old_reference_is_an_error(self):
        (self.assets / "old.css").write_text("src: url('fonts/seiji-serif-bold-0.500.woff2')")
        with self.assertRaisesRegex(SystemExit, "old.css.*0.500.woff2"):
            check_assets(self.site)

    def test_unreferenced_file_only_warns(self):
        path = self.fonts / "old.woff2"
        path.touch()
        output = StringIO()
        with redirect_stdout(output):
            check_assets(self.site)
        self.assertIn("参照なし（要確認） assets/fonts/old.woff2", output.getvalue())
        self.assertTrue(path.is_file())
