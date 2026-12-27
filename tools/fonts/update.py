"""Update a font specimen from its latest stable release; leave publication to the editor."""
import argparse
from base64 import b64encode
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from fontTools.ttLib import TTFont

import releases
from fields import FontFields, PAGES, SITE
from figures import EXAMPLES, embed_figures, outlines
from trial import coverage
from webfonts import NagameText, SpecimenText, SeijiText, chars_for, render, verify_full

FACES = {f"{style}-{weight}": f"{family}-{weight.title()}"
         for style, family in (("serif", "SeijiMincho"), ("sans", "SeijiGothic"),
                               ("rounded", "SeijiMaruGothic"))
         for weight in ("regular", "bold")}


def replace_once(text, pattern, new):
    text, count = re.subn(pattern, lambda _: new, text)
    if count != 1:
        raise ValueError(f"Expected one match for {pattern}, got {count}")
    return text


class Site:
    """Stage generated files in memory until all checks pass."""
    def __init__(self, root):
        self.root = root
        self.original = {}
        self.pending = {}

    def read(self, name):
        if name in self.pending:
            return self.pending[name]
        if name not in self.original:
            self.original[name] = (self.root / name).read_bytes()
        return self.original[name]

    def text(self, name):
        return self.read(name).decode()

    def put(self, name, data):
        if name not in self.original:
            self.original[name] = self.read(name) if (self.root / name).exists() else None
        self.pending[name] = data.encode() if isinstance(data, str) else data

    def refresh(self, name, pattern, count=1):
        # Only this project's generated assets get new cache keys.
        def key(m):
            path = re.sub(r"^(?:\.\./)+assets/", "", m[1])
            digest = sha256(self.read("assets/" + path)).hexdigest()
            return m[1] + "?v=" + digest[:12]
        text, found = re.subn(f'({pattern})' + r'\?v=[0-9a-f]{12}', key, self.text(name))
        if found != count:
            raise ValueError(f"{name}: expected {count} generated assets, found {found}")
        self.put(name, text)

    def finish(self, check):
        changes = [n for n, data in self.pending.items() if self.original[n] != data]
        for name in changes:
            print("  " + name)
        if not changes:
            print("変更なし")
            return
        if check:
            raise SystemExit("更新が必要です。ファイルは変更していません。")
        for name, before in self.original.items():
            path = self.root / name
            if (path.read_bytes() if path.exists() else None) != before:
                raise RuntimeError(f"File changed during preparation: {name}")
        with TemporaryDirectory(dir=self.root) as tmp:
            for name in changes:
                file = Path(tmp) / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(self.pending[name])
            written = []
            try:
                for name in changes:
                    (Path(tmp) / name).replace(self.root / name)
                    written.append(name)
            except BaseException:
                for name in reversed(written):
                    if self.original[name] is None:
                        (self.root / name).unlink()
                    else:
                        (self.root / name).write_bytes(self.original[name])
                raise


def inventory(archive, asebi):
    raw = archive.read("収録漢字.txt").decode().strip()
    if asebi:
        return set(map(ord, raw)), set()

    def points(text):
        return {int(row.split("\t")[0].removeprefix("U+"), 16) for row in text.splitlines()}
    return points(raw), points(archive.read("収録非漢字.txt").decode())


def check_ivs(listed, manifest):
    for data in manifest.values():
        actual = {(base, vs) for base, selectors in data["variations"].items()
                  for vs in selectors if 0xE0100 <= vs <= 0xE01EF}
        if not listed or len(listed) != len(actual) or set(listed) != actual:
            delta = [f"{chr(c)} U+{s:X}" for c, s in sorted(actual ^ set(listed))]
            raise ValueError(f"VS付きの字の一覧を確認してください {delta}")
        if not all(ord(c) in data["codepoints"] for c in "弁当解余"):
            raise ValueError("機能の見本に欠字があります")


def seiji_tables(manifest):
    """Share identical character lists; glyph IDs and rules stay face-specific."""
    lists = []
    faces = {}
    for key, face in manifest.items():
        points = face["codepoints"]
        if points not in lists:
            lists.append(points)
        faces[key] = {**face, "codepoints": lists.index(points)}
    return lists, faces


def embed_cover(page, filename, data, family, weight):
    """Generate one face with a network fallback, never two competing faces."""
    digest = sha256(data).hexdigest()[:12]
    encoded = b64encode(data).decode("ascii")
    style = f'''<style id="cover-font">
@font-face {{
  font-family: "{family}";
  font-weight: {weight};
  font-display: block;
  src: url("data:font/woff2;base64,{encoded}") format("woff2"),
       url("../assets/fonts/{filename}?v={digest}") format("woff2");
}}
</style>'''
    return replace_once(page, r'(?s)<style id="cover-font">.*?</style>', style)


def generate(site, archive, page, version, asebi, published):
    license_file = "IPA_Font_License_Agreement_v1.0.txt" if asebi else "OFL.txt"
    if archive.read(license_file) != site.read("assets/fonts/" + license_file):
        raise ValueError(f"ライセンスの差分を確認してください {license_file}")
    kanji, others = inventory(archive, asebi)
    if not kanji or (not asebi and not others) or kanji & others:
        raise ValueError("Invalid character lists")
    samples = (SpecimenText if asebi else SeijiText)(page)
    nagame = None if asebi else NagameText(site.text("nagame/index.html"))
    manifest = {}
    drawings = {}
    for key, stem in ({"asebi": "AsebiMincho2-Light"} if asebi else FACES).items():
        data = archive.read(stem + ".otf")
        with TTFont(BytesIO(data)) as font:
            if (font["name"].getDebugName(5) != "Version " + version or
                    font["name"].getDebugName(6) != stem or
                    not (kanji | others) <= font.getBestCmap().keys()):
                raise ValueError(f"Unexpected font or missing characters: {stem}")
            manifest[key] = coverage(font, asebi=asebi)
            if key in EXAMPLES:
                drawings.update(outlines(font, data, key))
        if asebi:
            filename = stem + ".woff2"
            site.put("assets/fonts/" + filename, render(data, filename))
        else:
            with TTFont(BytesIO(data)) as source, TTFont(BytesIO(published[key][1])) as web:
                verify_full(source, web)
                if key in nagame.text:
                    filename = f"seiji-{key}-nagame.woff2"
                    characters = nagame.characters(key, source.getBestCmap())
                    site.put("assets/fonts/" + filename, render(data, filename, characters))
            filename = f"seiji-{key}-trial.woff2"
            site.put("assets/fonts/" + filename, render(data, filename, chars_for(samples.presets)))
        for group, parts in samples.text.items():
            if not asebi and not group.startswith(key + "-"):
                continue
            filename = f"asebi-{group}.woff2" if asebi else f"seiji-{group}-{version}.woff2"
            subset = render(data, filename, chars_for(parts))
            site.put("assets/fonts/" + filename, subset)
            if group == "cover":
                page = embed_cover(page, filename, subset, "Asebi Cover", 300)
            elif group == "rounded-regular-sample":
                page = embed_cover(page, filename, subset, "Seiji Sample Rounded", 400)

    page = embed_figures(page, drawings)
    fields = FontFields(page)
    check_ivs(fields.ivs, manifest)
    page = fields.render(version, len(kanji), None if asebi else len(others))
    if asebi:
        js = "asebi-coverage.js"
        source = f"from the distributed Asebi Mincho OTF (Version {version})"
        data = json.dumps(manifest["asebi"], separators=(",", ":"))
        script = f"window.AsebiFontCoverage = {data};\n"
    else:
        js = f"seiji-coverage-{version}.js"
        source = f"of the six Seiji {version} release fonts"
        lists, faces = seiji_tables(manifest)
        script = (
            "(() => {\n"
            f"  const lists = {json.dumps(lists, separators=(',', ':'))};\n"
            f"  const faces = {json.dumps(faces, separators=(',', ':'))};\n"
            "  for (const face of Object.values(faces)) face.codepoints = lists[face.codepoints];\n"
            "  window.SeijiFontCoverage = faces;\n"
            "})();\n"
        )
    site.put("assets/" + js, f"/* Character coverage and calt lookups {source}. */\n" + script)
    return page


def refresh_nagame(site):
    """Refresh the local subsets and both users of nagame.css."""
    for key in NagameText.faces:
        site.refresh("assets/nagame.css", rf"fonts/seiji-{key}-nagame\.woff2")
    site.refresh("nagame/index.html", r"\.\./assets/nagame\.css")
    site.refresh("nagame/guide/index.html", r"\.\./\.\./assets/nagame\.css")


def build(site, project, local=None):
    tag, url, data = releases.release(project, local)
    repo = releases.REPOS[project]
    name = PAGES[project]
    page = site.text(name)
    downloads = re.findall(f'https://github.com/metasta/{repo}/releases/download/([^/]+)/[^"]+', page)
    if len(downloads) != 2 or len(set(downloads)) != 1 or not re.fullmatch(releases.TAG, downloads[0]):
        raise ValueError("Expected two matching release links")
    old, version = downloads[0][1:], tag[1:]
    if tuple(map(int, version.split("."))) < tuple(map(int, old.split("."))):
        raise ValueError("Refusing a downgrade")
    page = page.replace(f"/{repo}/blob/v{old}/", f"/{repo}/blob/{tag}/")
    page = re.sub(f'https://github.com/metasta/{repo}/releases/download/[^"]+', url, page)
    releases.check_links(page, repo, tag)
    asebi = project == "asebi"
    published = {} if asebi else releases.published_fonts(tag, data, FACES)
    with ZipFile(BytesIO(data)) as archive:
        page = generate(site, archive, page, version, asebi, published)

    if asebi:
        notice = "assets/fonts/asebi-webfonts.txt"
        if site.text(notice).count(old) != 2:
            raise ValueError("Check the Asebi provenance notice")
        site.put(notice, site.text(notice).replace(old, version))
        site.refresh("assets/asebi.css", r"fonts/asebi-reading\.woff2")
        site.put(name, page)
        site.refresh(name, r"\.\./assets/(?:fonts/AsebiMincho2-Light\.woff2|asebi\.css|asebi-coverage\.js)", 3)
        site.refresh(PAGES["seiji"], r"\.\./assets/asebi-coverage\.js")
    else:
        for key, stem in FACES.items():
            pattern = (re.escape(releases.WEB) + r"/releases/" + releases.TAG
                       + "/" + stem + r"-[a-f0-9]{16}\.woff2")
            page = replace_once(page, pattern, published[key][0])
        refresh_nagame(site)

        def update_paths(text):
            return re.sub(r'(seiji-[a-z-]+-)' + re.escape(old) + r'(?=\.(?:woff2|js)\?)',
                          lambda match: match[1] + version, text)
        for css in ("assets/seiji-sample-fonts.css", "assets/seiji-setting-fonts.css"):
            site.put(css, update_paths(site.text(css)))
            site.refresh(css, r"fonts/seiji-[\w.-]+\.woff2", 3 if "sample" in css else 2)
        site.put(name, update_paths(page))
        for key in FACES:
            site.refresh(name, rf"\.\./assets/fonts/seiji-{key}-trial\.woff2")
        site.refresh(name, r"\.\./assets/(?:seiji-(?:sample|setting)-fonts\.css|seiji-coverage-[\d.]+\.js)", 3)

    # A leftover local file must not conceal a stale URL in the new page.
    files = [name, "assets/asebi.css"] if asebi else [
        name, "assets/seiji-sample-fonts.css", "assets/seiji-setting-fonts.css", "assets/nagame.css"]
    markup = "\n".join(site.text(f) for f in files)
    for asset in site.pending:
        if not asset.startswith("assets/") or not asset.endswith((".woff2", ".js")):
            continue
        if Path(asset).name.lower().startswith(project) and asset.removeprefix("assets/") + "?v=" not in markup:
            raise ValueError(f"Missing generated asset reference: {asset}")


def main(check=False):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=["asebi", "seiji", "all"], nargs="?", default="all")
    parser.add_argument("--zip", type=Path, help="use a local ZIP after checking its published digest")
    parser.add_argument("--check", action="store_true", default=check, help="report changes without writing")
    parser.add_argument("--verify", action="store_true", help="rebuild after writing and check for differences")
    args = parser.parse_args()
    if args.zip and args.project == "all":
        parser.error("choose asebi or seiji with --zip")

    def run(read_only):
        site = Site(SITE)
        for project in (PAGES if args.project == "all" else [args.project]):
            build(site, project, args.zip)
        site.finish(read_only)

    run(args.check)
    if args.verify and not args.check:
        print("更新後のファイルを再度読み込み、同じ配布データからの生成結果と照合します。", flush=True)
        run(True)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, OSError) as error:
        raise SystemExit(f"処理を中断しました。{error}") from error
