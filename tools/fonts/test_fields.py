import unittest

from fields import FontFields


class FieldTests(unittest.TestCase):
    def test_copy_may_change_and_move(self):
        page = ("""<p>旧版 2.008、漢字12,103字。字形を指定できる18字</p><p>
<a title="計12,103文字" data-font-title="kanji">詳細</a>
<span class="n" data-font-value='ivs'>18</span>字。
<span data-font-value="version">2.008</span> 版</p>
<ul role="list" class="font-ivs-list"><li><input
aria-label="余の異体字" readonly value="余&#xE0100;"></li></ul>""")
        expected = page.replace("計12,103", "計12,345").replace(">18<", ">1<").replace(">2.008<", ">2.009<")
        self.assertEqual(FontFields(page).render("2.009", 12345), expected)

    def test_numeric_slots_only(self):
        page = ('<span data-font-value="kanji">3,319</span> 漢字、'
                '<span data-font-value="other">5,274</span> その他。'
                '<span data-font-value="ivs">17</span> VS。'
                '<span data-font-value="version">1.001</span>')
        self.assertEqual(FontFields(page).render("1.002", 4000, 5300),
                         page.replace("3,319", "4,000").replace("5,274", "5,300")
                         .replace(">17<", ">0<").replace("1.001", "1.002"))
        for broken in (page + page, page.replace("kanji", "unknown"), page.replace("3,319", "3,319字")):
            with self.assertRaises(ValueError):
                FontFields(broken).render("1.002", 4000, 5300)

    def test_ambiguous_title_and_missing_selector(self):
        for broken in ('<a data-font-title="kanji" title="第1水準 100字">',
                       '<ul class="font-ivs-list"><input readonly aria-label="余" value="余"></ul>'):
            with self.assertRaises(ValueError):
                FontFields(broken)
