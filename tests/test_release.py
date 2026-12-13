from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
import sys
import tempfile
from unittest import TestCase
from unittest.mock import patch
from zipfile import ZipFile

from tools import release


class ReleaseTests(TestCase):
    def test_sources_omit_local_artifacts(self):
        paths = {file.relative_to(release.ROOT).as_posix() for file in release.sources()}
        self.assertTrue({'src/main.ts', 'tools/release.py', 'package-lock.json', 'tests/browser.mjs'} <= paths)
        self.assertFalse(any(path.startswith(('.git/', 'output/', 'node_modules/', 'dist/')) for path in paths))

    def test_windows_archive_contains_exact_html_and_is_reproducible(self):
        release.OUTPUT.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=release.OUTPUT) as tmp:
            output = Path(tmp)
            with patch.object(release, 'OUTPUT', output), patch.object(sys, 'argv', ['release.py']):
                with redirect_stdout(StringIO()):
                    release.main()
                    first = (output / 'LIVEN.zip').read_bytes()
                    release.main()
                    second = (output / 'LIVEN.zip').read_bytes()
            self.assertEqual(first, second)
            with ZipFile(output / 'LIVEN.zip') as archive:
                self.assertIsNone(archive.testzip())
                self.assertEqual(archive.read('ЛИВЕНЬ.html'), release.BUILT.read_bytes())
                guide = archive.read('Запуск.txt').decode('utf-8-sig')
                self.assertIn('ЛИВЕНЬ.html', guide)
                self.assertIn('Исходники/docs/QA.md', archive.namelist())
                self.assertIn('Исходники/licenses/rapier.txt', archive.namelist())

    def test_incomplete_build_is_rejected_without_overwriting_archive(self):
        release.OUTPUT.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=release.OUTPUT) as tmp:
            output = Path(tmp)
            sample = output / 'broken.html'
            sample.write_bytes(b'<html></html>')
            target = output / 'LIVEN.zip'
            target.write_bytes(b'existing')
            with patch.object(release, 'OUTPUT', output), patch.object(release, 'BUILT', sample):
                with patch.object(sys, 'argv', ['release.py']), self.assertRaises(ValueError):
                    release.main()
            self.assertEqual(target.read_bytes(), b'existing')
