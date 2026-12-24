"""Fast, read-only checks for hand-edited pages. Python standard library only."""
from html.parser import HTMLParser
import re
from urllib.parse import unquote, urljoin, urlsplit

from fields import FontFields, PAGES, SITE
from releases import REPOS, TAG
from verify import check_assets
from nagame_release import check_backup


class Page(HTMLParser):
    """Check explicit closing tags and local links in the site's HTML style."""
    void = set("area base br col embed hr img input link meta param source track wbr".split())

    def __init__(self, name, text):
        super().__init__()
        self.name = name
        self.stack = []
        self.ids = set()
        self.links = []
        self.feed(text)
        self.close()
        if self.stack:
            tag, line = self.stack[-1]
            raise ValueError(f"{name}:{line}　<{tag}> の閉じタグがありません")

    def handle_starttag(self, tag, attrs):
        line = self.getpos()[0]
        if tag not in self.void:
            self.stack.append((tag, line))
        for key, value in attrs:
            if key == "id":
                if value in self.ids:
                    raise ValueError(f"{self.name}:{line}　id が重複しています {value}")
                self.ids.add(value)
            if key in ("href", "src") and value:
                self.links.append((line, value))

    def handle_endtag(self, tag):
        if tag in self.void:
            return
        if not self.stack or self.stack[-1][0] != tag:
            expected = f"　直前は {self.stack[-1][1]}行の <{self.stack[-1][0]}>" if self.stack else ""
            raise ValueError(f"{self.name}:{self.getpos()[0]}　</{tag}> の対応を確認してください{expected}")
        self.stack.pop()


def check_fields(text, project):
    fields = FontFields(text)
    prefix = f"https://github.com/metasta/{REPOS[project]}/releases/download/"
    versions = re.findall(re.escape(prefix) + f"({TAG})/", text)
    if len(versions) != 2 or versions[0] != versions[1]:
        raise ValueError("扉と「使用する」のダウンロード先の版を確認してください")
    if not fields.ivs or len(set(fields.ivs)) != len(fields.ivs):
        raise ValueError("VS付きの字の一覧が空か、字が重複しています")

    def count(name):
        if name not in fields.fields:
            raise ValueError(f"収録字数の目印がありません {name}")
        a, b = fields.fields[name]
        return int(text[a:b].replace(",", ""))

    expected = fields.render(versions[0][1:], count("kanji"), count("other") if project == "seiji" else None)
    if expected != text:
        raise ValueError("版番号、VSの字数、収録字数の区切りを確認してください")


def check_pages(site):
    pages = {}
    projects = {name: key for key, name in PAGES.items()}
    for source in sorted(site.rglob("index.html")):
        name = source.relative_to(site).as_posix()
        text = source.read_text(encoding="utf-8")
        pages[name] = Page(name, text)
        if name in projects:
            try:
                check_fields(text, projects[name])
            except ValueError as exc:
                raise ValueError(f"{name}　{exc}") from exc

    for name in ("index.html", *projects, "nagame/index.html", "nagame/guide/index.html"):
        if site == SITE and name not in pages:
            raise ValueError(f"ページがありません {name}")

    root = f"https://metasta.github.io/{site.name}/"
    for name, page in pages.items():
        for line, link in page.links:
            url = urljoin(root + name, link)
            if not url.startswith(root):
                continue
            target = unquote(urlsplit(url).path.removeprefix(f"/{site.name}/"))
            if (site / target).is_dir():
                target += ("/" if target and not target.endswith("/") else "") + "index.html"
            anchor = unquote(urlsplit(url).fragment.split(":~:")[0])
            if not (site / target).is_file() or (anchor and target in pages and anchor not in pages[target].ids):
                raise ValueError(f"{name}:{line}　リンク先がありません {link}")
    print(f"{len(pages)}ページのタグの対応、サイト内リンク、自動更新の目印を確認しました")


if __name__ == "__main__":
    try:
        check_pages(SITE)
        check_assets(SITE)
        print('長雨の予備コード2点を照合しました　' + check_backup(SITE / 'nagame'))
    except ValueError as error:
        raise SystemExit(str(error))
