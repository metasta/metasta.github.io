"""Check local font references, then compare the site with published releases."""
from base64 import b64encode
from hashlib import sha256
import re
from urllib.parse import unquote, urljoin, urlsplit

from fields import PAGES, SITE


def check_cover(page, text, assets):
    """Check the inline copy against its local fallback, even before fetching releases."""
    styles = re.findall(r'(?s)<style id="cover-font">(.*?)</style>', text)
    if len(styles) != 1:
        raise SystemExit(f"{page} 扉のフォント指定を確認してください")
    sources = re.findall(r'url\("([^"]+)"\)', styles[0])
    if len(sources) != 2 or not re.fullmatch(r"\.\./assets/fonts/[\w.-]+\.woff2\?v=[a-f0-9]{12}", sources[1]):
        raise SystemExit(f"{page} 扉のフォントの参照先を確認してください")
    path = assets / urlsplit(sources[1]).path.removeprefix("../assets/")
    if not path.is_file():
        raise SystemExit(f"{page} 参照先がありません {path.name}")
    data = path.read_bytes()
    if (sources[0] != "data:font/woff2;base64," + b64encode(data).decode("ascii")
            or not sources[1].endswith("?v=" + sha256(data).hexdigest()[:12])):
        raise SystemExit(f"{page} 扉の埋め込みデータと {path.name} が一致しません")


def check_assets(site):
    """Check literal URLs in this site. Other sites may still use an unlisted file."""
    root = f"https://metasta.github.io/{site.name}/"
    assets = site / "assets"
    files = {p for p in (assets / "fonts").glob("*.woff2") if p.is_file()}
    files.update(assets.glob("seiji-coverage*.js"))
    files.update(assets.glob("asebi-coverage*.js"))
    used = set()
    missing = []
    pattern = re.compile(r"""(?:["'`]|url\(\s*)([^\s"'`()<>]+?\.(?:woff2|js))(?=[?#"'`)])""")
    for source in sorted(site.rglob("*")):
        if source.suffix not in {".html", ".css", ".js"} and source.name != "nagame-theme.txt":
            continue
        page = source.relative_to(site).as_posix()
        text = source.read_text(encoding="utf-8")
        if page in PAGES.values():
            check_cover(page, text, assets)
        for ref in pattern.findall(text):
            url = urlsplit(urljoin(root + page, ref))
            prefix = f"/{site.name}/assets/"
            if url.hostname != "metasta.github.io" or not url.path.startswith(prefix):
                continue
            path = assets / unquote(url.path.removeprefix(prefix))
            if path.suffix == ".js" and not path.name.startswith(("asebi-coverage", "seiji-coverage")):
                continue
            if not path.is_file():
                missing.append(f"{page} → {ref}")
            used.add(path)
    for path in sorted(files - used):
        print(f"サイト内に参照なし（要確認） {path.relative_to(site)}")
    if missing:
        raise SystemExit("参照先がありません\n" + "\n".join(missing))
    print(f"サイト内の参照を確認しました（WOFF2 {sum(p.suffix == '.woff2' for p in used)}本）")


if __name__ == "__main__":
    from update import main
    check_assets(SITE)
    main(check=True)
