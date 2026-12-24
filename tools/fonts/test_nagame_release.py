from base64 import b64encode
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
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

    def test_bad_or_duplicated_backup(self):
        for source in [b'', self.original * 2, self.original.replace(b64encode(OLD), b64encode(NEW))]:
            self.page.write_bytes(source)
            with self.assertRaises(ValueError):
                release.check_backup(self.root)

if __name__ == '__main__':
    unittest.main()
