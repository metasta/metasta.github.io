"""Check local font references, then compare the site with published releases."""
import re
from urllib.parse import unquote, urljoin, urlsplit

from update import SITE, main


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
        for ref in pattern.findall(source.read_text(encoding="utf-8")):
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
    check_assets(SITE)
    main(check=True)
