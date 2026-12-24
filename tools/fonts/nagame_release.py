"""Check the two local Nagame fallback copies."""
from base64 import b64decode
import re

PAYLOAD = re.compile(rb'<script type="application/octet-stream" id="theme-payload">([^<]*)</script>')
VERSION = re.compile(rb'<!--\s*nagame (v[0-9]{4}\.[0-9]{2}\.[0-9]{2}(?:\.[0-9]+)?)\s')


def version(data):
    data.decode('utf-8')
    matches = VERSION.findall(data)
    if len(matches) != 1 or not data.startswith(b'<!DOCTYPE html>') or not data.rstrip().endswith(b'</html>'):
        raise ValueError('長雨のHTMLと版番号を確認してください。')
    return matches[0].decode()


def payload(page):
    matches = list(PAYLOAD.finditer(page))
    if len(matches) != 1:
        raise ValueError('長雨の紹介ページの theme-payload を確認してください。')
    return matches[0]


def check_backup(directory):
    page = (directory / 'index.html').read_bytes()
    code = (directory / 'nagame-theme.txt').read_bytes()
    if b64decode(payload(page)[1], validate=True) != code:
        raise ValueError('長雨の予備コード2点が一致しません。')
    return version(code)
