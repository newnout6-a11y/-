"""Packaging contracts: check real inputs plus small, deliberate v2 regression fixtures."""
from contextlib import ExitStack, redirect_stdout
from hashlib import sha256
from io import StringIO
from pathlib import Path
import json
import struct
import tempfile
from unittest import TestCase
from unittest.mock import patch
from zipfile import ZipFile

from tools import release


class RealFiles(TestCase):
    def test_real_sources_include_entry_points_not_dependencies(self):
        paths = {file.relative_to(release.ROOT).as_posix() for file in release.sources()}
        self.assertTrue({
            'src/main.ts', 'server/main.ts', 'src/render/world.ts', 'tools/release.py',
            'tools/bundle-server.mjs', 'tools/export-v1.js', 'package-lock.json',
            'tests/browser.mjs', 'licenses/rapier.txt', *release.LAUNCHERS,
            *(path + 'index.html' for path in release.PAGES),
        } <= paths)
        self.assertNotIn('proof-temp.mjs', paths)
        self.assertFalse(any(path.startswith(('.git/', 'output/', 'node_modules/', 'dist/')) for path in paths))

    def test_launchers_use_full_paths_and_require_explicit_lan(self):
        for index, launcher in enumerate(release.LAUNCHERS):
            raw = (release.ROOT / launcher).read_bytes()
            text = raw.decode('ascii')
            self.assertIn(r'%~dp0runtime\node.exe', text)
            self.assertIn(r'%~dp0app\server\main.mjs', text)
            self.assertIn(r'%~dp0dist\server\main.mjs', text)
            self.assertIn('"%ENGINE%" "%GAME%"', text)
            self.assertIn('--open', text)
            self.assertEqual('--lan' in text, bool(index))
            self.assertIn('LIVEN_HOST=' + ('0.0.0.0' if index else '127.0.0.1'), text)
            self.assertNotIn('%*', text)

    def test_actual_production_tree(self):
        files = release.production()
        self.assertIn('server/main.mjs', files)
        self.assertTrue(any(k.startswith('assets/') and k.endswith('.js') for k in files))
        for page in release.PAGES:
            self.assertEqual(files[page + 'index.html'], release.DIST / page / 'index.html')
        for model in release.DIST.rglob('*.glb'):
            self.assertIn(model.relative_to(release.DIST).as_posix(), files)


class PackageFixtures(TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix='Kerbline test ')))
        self.dist = self.root / 'dist'
        self.output = self.root / 'output'
        for key, value in [('ROOT', self.root), ('DIST', self.dist), ('OUTPUT', self.output)]:
            stack.enter_context(patch.object(release, key, value))
        stack.enter_context(redirect_stdout(StringIO()))
        for f in [
            *release.ROOT_FILES, 'server/main.ts', 'server/game.ts', 'server/http.ts',
            'src/main.ts', 'art/coachwork/model.py', 'tools/bundle-server.mjs', 'tools/release.py',
            'tools/export-v1.js', 'tests/test_release.py', 'docs/Windows.txt', 'docs/QA.md',
            'docs/CREDITS.md', 'dist/server/main.mjs', 'dist/assets/chunk-test.js',
            'dist/assets/app.css', 'dist/assets/test.woff2', 'proof-temp.mjs', '.env',
            'src/__pycache__/discard.py', 'tools/discard.log', 'tools/.local.json',
            'tools/scratch/node_modules/dependency/runtime.js', 'art/model.blend1',
        ]:
            self.put(f, 'fixture')
        for p in release.PAGES:
            self.put(p + 'index.html', '<html></html>')
            self.put('dist/' + p + 'index.html',
                     '<link href="/assets/app.css"><script type="module" src="/assets/chunk-test.js"></script>')
        self.put('package.json', json.dumps({'dependencies': {'@fontsource-variable/archivo': '5.3.1'}}))
        notices = ['third-party-three', 'ws', 'rapier', 'archivo']
        for n in notices:
            self.put(f'licenses/{n}.txt', f'Notice for {n}')
        self.put('dist/licenses.txt', '\n'.join(f'Notice for {n}' for n in notices))
        # Minimal glTF 2 container. Exercise Vite's hashed model and public folder conventions.
        doc = b'{"asset":{"version":"2.0"}} '
        self.model = struct.pack('<4sIIII', b'glTF', 2, 20 + len(doc), len(doc), 0x4E4F534A) + doc
        for name in ('public/quay/wharf.glb', 'src/render/coachwork/coupe.glb',
                     'dist/quay/wharf.glb', 'dist/assets/coupe-vjk9.glb'):
            self.put(name, self.model)

    def put(self, name, value):
        dest = self.root / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(value if isinstance(value, bytes) else value.encode())

    def test_reproducible_mpa_zip_and_source_zip_with_distinct_models(self):
        game, project = release.build()
        first = [p.read_bytes() for p in (game, project)]
        release.build()
        self.assertEqual(first, [p.read_bytes() for p in (game, project)])
        with ZipFile(game) as z:
            self.assertIsNone(z.testzip())
            self.assertNotIn('KERBLINE/runtime/node.exe', z.namelist())
            self.assertIn('KERBLINE/app/server/main.mjs', z.namelist())
            self.assertIn('KERBLINE/Play KERBLINE.cmd', z.namelist())
            self.assertEqual(z.read('KERBLINE/app/assets/coupe-vjk9.glb'), self.model)
            self.assertEqual(z.read('KERBLINE/app/quay/wharf.glb'), self.model)
            for page in release.PAGES:
                path = page + 'index.html'
                self.assertEqual(z.read('KERBLINE/app/' + path), (self.dist / path).read_bytes())
        with ZipFile(project) as z:
            self.assertIn('KERBLINE-Source/art/coachwork/model.py', z.namelist())
            self.assertIn('KERBLINE-Source/src/render/coachwork/coupe.glb', z.namelist())
            self.assertIn('KERBLINE-Source/public/quay/wharf.glb', z.namelist())
            self.assertFalse(any(any(bad in name for bad in (
                'node_modules/', 'dist/', 'proof-temp', '__pycache__/', '.local', '.log', '.blend1', '.env',
            )) for name in z.namelist()))
        for path, top in [(game, 'KERBLINE/'), (project, 'KERBLINE-Source/')]:
            with ZipFile(path) as z:
                rows = z.read(top + 'SHA256SUMS.txt').decode().splitlines()
                self.assertEqual(len(rows), len(z.namelist()) - 1)
                for row in rows:
                    digest, name = row.split('  ', 1)
                    self.assertEqual(digest, sha256(z.read(top + name)).hexdigest())

    def test_notices_and_assets_are_required_and_errors_do_not_replace_a_release(self):
        game, project = release.build()
        previous = [g.read_bytes() for g in (game, project)]
        for path in ('online/index.html', 'server/main.mjs', 'assets/chunk-test.js',
                     'assets/app.css', 'assets/coupe-vjk9.glb', 'quay/wharf.glb', 'licenses.txt'):
            with self.subTest(path=path):
                f = self.dist / path
                original = f.read_bytes()
                f.unlink()
                with self.assertRaises(ValueError):
                    release.build()
                self.assertEqual(previous, [g.read_bytes() for g in (game, project)])
                f.write_bytes(original)
        self.put('dist/licenses.txt', 'Notice for third-party-three\nNotice for ws\nNotice for rapier')
        with self.assertRaisesRegex(ValueError, 'archivo'):
            release.build()

    def test_stale_or_unconnected_renderer_model_is_not_released(self):
        self.put('dist/assets/coupe-vjk9.glb', b'old export')
        with self.assertRaisesRegex(ValueError, 'coupe.glb'):
            release.production()
        self.put('dist/assets/coupe-vjk9.glb', self.model)
        self.put('src/render/studio/atelier.glb', self.model + b'update')
        with self.assertRaisesRegex(ValueError, 'atelier.glb'):
            release.production()

    def test_unverified_runtime_is_not_embedded(self):
        invalid = self.root / (release.NODE + '.zip')
        with ZipFile(invalid, 'w') as z:
            z.writestr(release.NODE + '/node.exe', b'not a runtime')
        with self.assertRaisesRegex(ValueError, 'Expected the original'):
            release.build(invalid)
        self.assertFalse((self.output / 'KERBLINE-Windows-x64.zip').exists())

    def test_ambiguous_windows_names_are_rejected(self):
        with self.assertRaises(ValueError):
            release.write_archive(self.root / 'collision.zip', 'KERBLINE',
                                  {'file.txt': b'one', 'FILE.txt': b'two'})
