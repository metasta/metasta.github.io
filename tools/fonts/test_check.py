from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check import check_fields, check_pages, Page
from fields import PAGES, SITE


class PageTests(unittest.TestCase):
    def test_prose_can_change_but_metadata_must_match(self):
        for project, path in PAGES.items():
            text = (SITE / path).read_text(encoding="utf-8")
            check_fields(text.replace('字形を指定できる', '対象は計'), project)
            for name in ("version", "ivs", "kanji"):
                with self.assertRaises(ValueError):
                    check_fields(text.replace(f'data-font-value="{name}"', '').replace(
                        f'data-font-title="{name}"', ''), project)

    def test_markup_errors(self):
        for text in ('<a>', '<p><a></p></a>', '<p id="x"></p><p id="x"></p>'):
            with self.assertRaises(ValueError):
                Page("index.html", text)

    def test_link_target_and_anchor(self):
        with TemporaryDirectory() as tmp:
            site = Path(tmp)
            (site / 'index.html').write_text('<a href="work/#本文">作品</a>')
            (site / 'work').mkdir()
            for step in ('', '<p id="other"></p>'):
                if step:
                    (site / 'work/index.html').write_text(step)
                with self.assertRaisesRegex(ValueError, "リンク先"):
                    check_pages(site)
            (site / 'work/index.html').write_text('<p id="本文"></p>')
            check_pages(site)
