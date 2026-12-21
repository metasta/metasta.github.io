"""Offline checks for the Nagame introduction's Seiji subsets."""
from hashlib import sha256
from pathlib import Path
import unittest

from update import Site, refresh_nagame
from webfonts import NagameText


class NagameTests(unittest.TestCase):
    def test_only_washi_switches_faces_and_only_the_heading_is_bold(self):
        samples = NagameText("""
            <blockquote id="washi"><p>　紙の美</p></blockquote>
            <figcaption>出典</figcaption>
            <blockquote><ruby>花<rt>はな</rt></ruby><em>是</em>第<span>10</span>図</blockquote>
            <blockquote><strong>屈折率</strong><p>雪<br>雲</p></blockquote>
            <script id="theme-payload">not part of the specimen</script>""")
        self.assertEqual(set(samples.characters("serif-regular", {})),
                         set("　紙の美花はな是\ufe45第10図雪雲"))
        self.assertEqual(set(samples.characters("serif-bold", {})), set("屈折率"))
        self.assertEqual(set(samples.characters("sans-regular", {})), set("　紙の美0"))

    def test_known_fallback_becomes_part_of_the_subset_when_covered(self):
        samples = NagameText('<blockquote id="washi">紙穢滲外</blockquote>')
        for key in ("serif-regular", "sans-regular"):
            chars = samples.characters(key, {ord("紙"), ord("穢")})
            self.assertIn("穢", chars)
            self.assertNotIn("滲", chars)
            self.assertIn("外", chars)  # An unexpected omission must reach verify_subset.

    def test_missing_switchable_sample_does_not_generate_just_the_zero(self):
        samples = NagameText("<blockquote>紙</blockquote>")
        with self.assertRaisesRegex(ValueError, "sans-regular"):
            samples.characters("sans-regular", {})

    def test_font_changes_reach_css_and_both_pages(self):
        site = Site(Path("."))
        css = "assets/nagame.css"
        intro = "nagame/index.html"
        guide = "nagame/guide/index.html"
        link = b"../assets/nagame.css?v=000000000000"
        site.pending[guide] = b"../" + link
        site.pending[intro] = link
        site.pending[css] = b""
        for key in NagameText.faces:
            path = f"fonts/seiji-{key}-nagame.woff2"
            site.pending["assets/" + path] = key.encode()
            site.pending[css] += f'url("{path}?v=000000000000")'.encode()

        refresh_nagame(site)
        for key in NagameText.faces:
            digest = sha256(key.encode()).hexdigest()[:12]
            self.assertIn(f"{key}-nagame.woff2?v={digest}", site.text(css))
        for page in (intro, guide):
            self.assertIn("nagame.css?v=" + sha256(site.read(css)).hexdigest()[:12], site.text(page))
        expected = site.pending.copy()
        refresh_nagame(site)
        self.assertEqual(site.pending, expected)
