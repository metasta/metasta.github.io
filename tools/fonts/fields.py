"""Read the editable HTML without reserializing Japanese text, ruby or SVG."""
from html.parser import HTMLParser
from pathlib import Path
import re

SITE = Path(__file__).resolve().parents[2] / "back-in-type-continued"
PAGES = {"asebi": "asebi-mincho/index.html", "seiji": "seiji/index.html"}


class FontFields(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.page = page
        self.lines = [0] + [m.end() for m in re.finditer("\n", page)]
        self.fields = {}
        self.ivs = []
        self.in_list = False
        self.feed(page)
        self.close()

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == "ul" and "font-ivs-list" in attr.get("class", "").split():
            self.in_list = True
        if self.in_list and tag == "input":
            value = attr.get("value") or ""
            if (len(value) != 2 or not 0xE0100 <= ord(value[1]) <= 0xE01EF
                    or "readonly" not in attr or not attr.get("aria-label")):
                raise ValueError(f"VS付きの字の入力欄を確認してください（{self.getpos()[0]}行）")
            self.ivs.append(tuple(map(ord, value)))

        for marker in ("data-font-value", "data-font-title"):
            if marker not in attr:
                continue
            name = attr[marker]
            line, column = self.getpos()
            start = self.lines[line - 1] + column
            opening = self.get_starttag_text()
            if marker == "data-font-title":
                # Only the number in the tooltip is generated. Keep its wording.
                title = re.search(r"""\stitle\s*=\s*(["'])(.*?)\1""", opening, re.S)
                numbers = list(re.finditer(r"[0-9][0-9,]*", title[2])) if title else []
                if len(numbers) != 1:
                    raise ValueError(f"{line}行の title に収録字数を一つだけ記してください")
                start += title.start(2) + numbers[0].start()
                end = start + len(numbers[0][0])
            else:
                start += len(opening)
                match = re.compile(r"\s*([0-9][0-9,.]*)\s*</span>").match(self.page, start)
                if tag != "span" or not match:
                    raise ValueError(f"{line}行の {marker} に数値だけを残してください")
                start, end = match.span(1)
            if name in self.fields:
                raise ValueError(f"自動更新の目印が重複しています（{name}、{line}行）")
            self.fields[name] = (start, end)

    def handle_endtag(self, tag):
        if tag == "ul":
            self.in_list = False

    def render(self, version, kanji, other=None):
        values = {"version": version, "kanji": f"{kanji:,}", "ivs": str(len(self.ivs))}
        if other is not None:
            values["other"] = f"{other:,}"
        if self.fields.keys() != values.keys():
            raise ValueError(f"自動更新の目印を確認してください {sorted(self.fields.keys() ^ values.keys())}")
        page = self.page
        # Replace right to left so a longer count cannot move another field.
        for name, (start, end) in sorted(self.fields.items(), key=lambda item: item[1], reverse=True):
            page = page[:start] + values[name] + page[end:]
        return page
