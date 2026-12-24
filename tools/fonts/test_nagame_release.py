from base64 import b64encode
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import nagame_release as release


OLD = b'<!DOCTYPE html>\n<!-- nagame v2026.12.17 -->\n</html>\n'
NEW = OLD.replace(b'2026.12.17', b'2027.02.02.1')


class NagameReleaseTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.text, self.page = self.root / 'nagame-theme.txt', self.root / 'index.html'
        self.text.write_bytes(OLD)
        self.original = (b'Intro<script type="application/octet-stream" id="theme-payload">'
                         + b64encode(OLD) + b'</script>End')
        self.page.write_bytes(self.original)

    @patch('nagame_release.published', return_value=NEW)
    def test_verify_refresh_and_repeat(self, published):
        release.sync(self.root, False)
        self.assertEqual(self.page.read_bytes(), self.original)
        self.assertEqual(self.text.read_bytes(), OLD)
        release.sync(self.root, True)
        self.assertEqual(self.page.read_bytes(), self.original.replace(b64encode(OLD), b64encode(NEW)))
        self.assertEqual(self.text.read_bytes(), NEW)
        with patch.object(Path, 'write_bytes') as write:
            release.sync(self.root, True)
            write.assert_not_called()

    def test_bad_or_duplicated_backup(self):
        for source in [b'', self.original * 2, self.original.replace(b64encode(OLD), b64encode(NEW))]:
            self.page.write_bytes(source)
            with self.assertRaises(ValueError):
                release.check_backup(self.root)

    @patch('nagame_release.get')
    def test_only_matching_release(self, get):
        stream = BytesIO()
        name = 'nagame-2027.02.02.1'
        tag = 'v2027.02.02.1'
        with ZipFile(stream, 'w') as archive:
            archive.writestr(name + '/nagame-theme.html', NEW)
        data = stream.getvalue()
        info = json.dumps(dict(tag_name=tag, draft=False, prerelease=False, assets=[dict(
            digest='sha256:' + sha256(data).hexdigest(),
            browser_download_url=f'{release.REPO}/releases/download/{tag}/{name}.zip')]))
        get.side_effect = [info, data, NEW]
        self.assertEqual(release.published(), NEW)
        for responses in [[info, data, OLD], [info, data + b'?']]:
            get.side_effect = responses
            with self.assertRaises(ValueError):
                release.sync(self.root, True)
            self.assertEqual(self.text.read_bytes(), OLD)
            self.assertEqual(self.page.read_bytes(), self.original)


if __name__ == '__main__':
    unittest.main()
