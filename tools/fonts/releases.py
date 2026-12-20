"""Load only published, digest-checked releases. No credentials or writes to GitHub."""
from hashlib import sha256
import json
import re
import subprocess

REPOS = {"asebi": "asebi-mincho", "seiji": "seiji-fonts"}
WEB = "https://metasta.github.io/seiji-fonts/web"
TAG = r"v(?:0|[1-9][0-9]*)\.[0-9]{3}"


def get(url):
    return subprocess.check_output([
        "curl", "--disable", "--proto", "=https", "--fail", "--silent", "--show-error",
        "--location", "--retry", "3", "--connect-timeout", "15", "--max-time", "180", url,
    ])


def release(project, local=None):
    repo = REPOS[project]
    info = json.loads(get(f"https://api.github.com/repos/metasta/{repo}/releases/latest"))
    tag = info["tag_name"]
    if info["draft"] or info["prerelease"] or not re.fullmatch(TAG, tag):
        raise ValueError(f"Unexpected release: {repo} {tag}")
    stem = "AsebiMincho2" if project == "asebi" else "Seiji"
    name = f"{stem}-{tag[1:]}.zip"
    url = f"https://github.com/metasta/{repo}/releases/download/{tag}/{name}"
    asset, = [a for a in info["assets"] if a["name"] == name]
    if asset["browser_download_url"] != url:
        raise ValueError(f"Unexpected download address for {name}")
    print(f"{repo} {tag}  {name}", flush=True)
    data = local.read_bytes() if local is not None else get(url)
    digest = sha256(data).hexdigest()
    if asset.get("digest") != "sha256:" + digest:
        raise ValueError(f"ZIP does not match the release digest: {name}")
    return tag, url, data


def check_links(page, repo, tag):
    prefix = f"https://github.com/metasta/{repo}/blob/"
    paths = set(re.findall(re.escape(prefix) + r'([^"#]+)', page))
    if not paths:
        raise ValueError("No documentation links found")
    for path in sorted(paths):
        if not path.startswith(tag + "/") or ".." in path:
            raise ValueError(f"Unexpected document link: {path}")
        get(f"https://raw.githubusercontent.com/metasta/{repo}/{path}")
