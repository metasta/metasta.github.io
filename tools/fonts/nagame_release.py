"""Check the public Nagame code and optionally refresh both local fallback copies."""
from base64 import b64decode, b64encode
from hashlib import sha256
from io import BytesIO
import json
import re
import subprocess
import sys
from zipfile import BadZipFile, ZipFile

from fields import SITE
from releases import get

PAGES = 'https://metasta.github.io/nagame/nagame-theme.txt'
REPO = 'https://github.com/metasta/nagame'
PAYLOAD = re.compile(rb'<script type="application/octet-stream" id="theme-payload">([^<]*)</script>')
VERSION = re.compile(rb'<!--\s*nagame (v[0-9]{4}\.[0-9]{2}\.[0-9]{2}(?:\.[0-9]+)?)\s')


def version(data):
    data.decode('utf-8')
    matches = VERSION.findall(data)
    if len(matches) != 1 or not data.startswith(b'<!DOCTYPE html>') or not data.rstrip().endswith(b'</html>'):
        raise ValueError('長雨のHTMLと版番号を確認してください。')
    return matches[0].decode()


def published():
    info = json.loads(get('https://api.github.com/repos/metasta/nagame/releases/latest'))
    tag = info['tag_name']
    if info['draft'] or info['prerelease'] or not re.fullmatch(r'v[0-9]{4}\.[0-9]{2}\.[0-9]{2}(?:\.[0-9]+)?', tag):
        raise ValueError('長雨の正式版を確認してください。')
    name = 'nagame-' + tag[1:]
    url = f'{REPO}/releases/download/{tag}/{name}.zip'
    assets = [a for a in info['assets'] if a['browser_download_url'] == url]
    if len(assets) != 1:
        raise ValueError(f'{tag} の配布ZIPが見つかりません。')
    archive = get(url)
    if assets[0].get('digest') != 'sha256:' + sha256(archive).hexdigest():
        raise ValueError('配布ZIPが GitHub の記録と一致しません。')
    with ZipFile(BytesIO(archive)) as files:
        code = files.read(f'{name}/nagame-theme.html')
    if version(code) != tag or code != get(PAGES):
        raise ValueError(f'{tag} の配布ZIPと導入欄の配信内容が一致しません。長雨の Actions を確認してください。')
    return code


def payload(page):
    matches = list(PAYLOAD.finditer(page))
    if len(matches) != 1:
        raise ValueError('長雨の紹介ページの theme-payload を確認してください。')
    return matches[0]


def check_backup(directory):
    page = (directory / 'index.html').read_bytes()
    code = (directory / 'nagame-theme.txt').read_bytes()
    if b64decode(payload(page)[1], validate=True) != code:
        raise ValueError('長雨の予備コード2点が一致しません。./site update nagame で更新できます。')
    return version(code)


def sync(directory, update):
    code = published()
    tag = version(code)
    print(f'長雨 {tag} の配布ZIPと導入欄の配信内容が一致しました。')
    page, text = directory / 'index.html', directory / 'nagame-theme.txt'
    old = page.read_bytes()
    start, end = payload(old).span(1)
    new = old[:start] + b64encode(code) + old[end:]
    if new == old and text.is_file() and text.read_bytes() == code:
        print('予備コードも同じ版です。変更なし')
        return
    if not update:
        print(f'予備コードは {check_backup(directory)} です。更新する場合は ./site update nagame を実行します。')
        return
    if new != old:
        page.write_bytes(new)
    if not text.is_file() or text.read_bytes() != code:
        text.write_bytes(code)
    if check_backup(directory) != tag or text.read_bytes() != code:
        raise ValueError('予備コードの保存結果を確認してください。')
    print(f'予備コードを {tag} に更新し、配布版との一致を確認しました。')


if __name__ == '__main__':
    try:
        sync(SITE / 'nagame', sys.argv[1:] == ['update'])
    except (OSError, KeyError, ValueError, BadZipFile, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
