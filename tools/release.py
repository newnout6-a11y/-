"""Build KERBLINE game and source ZIPs from a production build, without network access."""
from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path, PurePosixPath
from queue import Empty, Queue
import re
import shutil
import subprocess
import tempfile
from threading import Thread
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
OUTPUT = ROOT / 'output'
PAGES = ('', 'garage/', 'events/', 'profile/', 'online/', 'race/')
LAUNCHERS = ('Play KERBLINE.cmd', 'Host LAN.cmd')
ROOT_FILES = (
    '.gitattributes', '.gitignore', 'index.html', 'package.json', 'package-lock.json',
    'README.md', 'tsconfig.json', 'vite.config.ts', *LAUNCHERS,
)
SOURCE_FOLDERS = (
    'src', 'server', 'garage', 'events', 'profile', 'online', 'race', 'tools',
    'tests', 'docs', 'licenses', 'art', 'public', 'scripts', 'assets', 'fonts',
)
EXCLUDE = {'node_modules', '__pycache__', 'dist', 'output', 'coverage', 'test-results',
           'playwright-report', 'proof-temp.mjs', 'thumbs.db', 'desktop.ini'}
INCLUDE = set((
    'ts tsx js mjs cjs json css html scss svg txt md py sh ps1 cmd wasm wgsl glsl vert frag '
    'glb gltf bin blend obj mtl fbx dae dxf exr hdr ktx2 png jpg jpeg webp avif ico '
    'woff2 woff ttf otf wav ogg mp3 flac csv yaml yml toml'
).split())
NODE = 'node-v24.24.0-win-x64'
DIST_URL = 'https://nodejs.org/dist/v24.24.0/'
# The Node project signed this release's checksums with 5BE8A3F6C8A5C01D106C0AD820B1A390B168D356.
ZIP_SHA = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
EXE_SHA = '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'
LICENSE_SHA = '64baf6633cdbe45fcb8c0cabcb9c278b325b1ff1f828b51481d4e4e2b4c8c7c6'


def stream_hash(f) -> str:
    h = hashlib.sha256()
    for block in iter(lambda: f.read(1 << 20), b''):
        h.update(block)
    return h.hexdigest()


def hash_file(path: Path) -> str:
    with path.open('rb') as f:
        return stream_hash(f)


def checked(path: Path, base: Path) -> Path:
    if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(base.resolve()):
        raise ValueError(f'Missing, linked or invalid file: {path}')
    return path


def tree(base: Path):
    if base.is_symlink() or not base.is_dir():
        raise ValueError(f'Invalid tree: {base}')
    for f in sorted(base.iterdir()):
        if f.name.startswith('.') or f.name.lower() in EXCLUDE:
            continue
        if f.is_symlink():
            raise ValueError(f'Linked file or folder: {f}')
        if f.is_dir():
            yield from tree(f)
        elif f.suffix.lower()[1:] in INCLUDE or f.name.upper() in ('LICENSE', 'NOTICE', 'COPYING'):
            yield checked(f, base)


def sources() -> list[Path]:
    files = [checked(ROOT / name, ROOT) for name in ROOT_FILES]
    for folder in SOURCE_FOLDERS:
        if (ROOT / folder).exists():
            files.extend(tree(ROOT / folder))
    paths = {f.relative_to(ROOT).as_posix() for f in files}
    required = {p + 'index.html' for p in PAGES} | {
        'src/main.ts', 'server/main.ts', 'server/game.ts', 'server/http.ts',
        'tools/release.py', 'tools/bundle-server.mjs', 'tests/test_release.py',
        'docs/Windows.txt', 'docs/CREDITS.md', 'docs/QA.md',
    }
    if not required <= paths:
        raise ValueError(f'Incomplete sources: {sorted(required - paths)}')
    return files


def production() -> dict[str, Path]:
    files = {p.relative_to(DIST).as_posix(): p for p in tree(DIST)}
    required = {p + 'index.html' for p in PAGES} | {'server/main.mjs', 'licenses.txt'}
    if not required <= files.keys() or any(not files[k].stat().st_size for k in required):
        raise ValueError('Incomplete production build. Run npm run build first.')
    for page in PAGES:
        html = files[page + 'index.html'].read_text('utf-8')
        refs = re.findall(r'''(?:src|href)\s*=\s*["']/(assets/[^"'?#]+)''', html)
        if not any(ref.endswith('.js') for ref in refs) or any(ref not in files for ref in refs):
            raise ValueError(f'Broken or missing asset reference on /{page}')
    notices = files['licenses.txt'].read_text('utf-8')
    deps = json.loads((ROOT / 'package.json').read_text('utf-8'))['dependencies']
    licenses = {'third-party-three', 'ws', 'rapier'}
    licenses.update(name.split('/')[-1] for name in deps if name.startswith('@fontsource'))
    for name in sorted(licenses):
        text = checked(ROOT / 'licenses' / (name + '.txt'), ROOT).read_text('utf-8').strip()
        if not text or text not in notices:
            raise ValueError(f'Build missing the {name} license')
    # Vite hashes the name but not the contents of each imported GLB.
    # A freshly exported Blender model can otherwise be omitted from a stale build.
    model_root = ROOT / 'src/render'
    if model_root.is_dir():
        bundled = {hash_file(f) for key, f in files.items() if key.startswith('assets/') and key.endswith('.glb')}
        for model in tree(model_root):
            if model.suffix.lower() == '.glb' and hash_file(model) not in bundled:
                raise ValueError(f'Model not in production assets: {model.relative_to(ROOT)}. '
                                 'Check the import and rebuild.')
    if (ROOT / 'public').is_dir():
        for p in tree(ROOT / 'public'):
            key = p.relative_to(ROOT / 'public').as_posix()
            if key not in files or hash_file(p) != hash_file(files[key]):
                raise ValueError(f'Public asset missing or changed: {key}')
    return files


def runtime(path: Path) -> dict[str, bytes]:
    if hash_file(path) != ZIP_SHA:
        raise ValueError(f'Expected the original {NODE}.zip from {DIST_URL}')
    with ZipFile(path) as z:
        data = {n: z.read(NODE + '/' + n) for n in ('node.exe', 'LICENSE')}
    for name, want in (('node.exe', EXE_SHA), ('LICENSE', LICENSE_SHA)):
        if hashlib.sha256(data[name]).hexdigest() != want:
            raise ValueError(f'Unexpected runtime file: {name}')
    source = (
        f'Node.js 24.24.0 for Windows x64\r\n{DIST_URL}{NODE}.zip\r\n'
        f'ZIP SHA-256: {ZIP_SHA}\r\nnode.exe SHA-256: {EXE_SHA}\r\n'
        f'Signed upstream checksums: {DIST_URL}SHASUMS256.txt.asc\r\n'
        'Only node.exe and its original LICENSE are redistributed.\r\n'
    )
    return {'runtime/' + k: v for k, v in {**data, 'SOURCE.txt': source.encode()}.items()}


def write_archive(target: Path, top: str, entries: dict[str, Path | bytes]) -> None:
    checks = {}
    names = {'sha256sums.txt'}
    manifest = top + '/SHA256SUMS.txt'
    with ZipFile(target, 'w', compression=ZIP_DEFLATED) as z:
        for name, file in sorted(entries.items()):
            parts = PurePosixPath(name).parts
            if (not parts or '..' in parts or re.search(r'[:\\\x00-\x1f]', name) or
                    name.startswith('/') or name.casefold() in names):
                raise ValueError(f'Invalid or ambiguous archive path: {name}')
            names.add(name.casefold())
            data = file.read_bytes() if isinstance(file, Path) else file
            checks[name] = hashlib.sha256(data).hexdigest()
            z.writestr(ZipInfo(top + '/' + name, (2026, 12, 14, 0, 0, 0)), data, compress_type=ZIP_DEFLATED)
        report = ''.join(f'{sha}  {name}\n' for name, sha in checks.items()).encode('utf-8')
        z.writestr(ZipInfo(manifest, (2026, 12, 14, 0, 0, 0)), report, compress_type=ZIP_DEFLATED)
    # Read back every record. ZipFile checks CRC; compare SHA-256 and membership too.
    with ZipFile(target) as z:
        if z.namelist() != [top + '/' + n for n in checks] + [manifest] or z.read(manifest) != report:
            raise ValueError('Archive index mismatch')
        for name, sha in checks.items():
            with z.open(top + '/' + name) as f:
                if stream_hash(f) != sha:
                    raise ValueError(f'Archive mismatch: {name}')


def smoke(archive: Path, folder: Path) -> None:
    """Check the exact packed JS bundle in a temporary directory, using this machine's Node."""
    node = shutil.which('node')
    if not node:
        raise ValueError('The --smoke check needs a local Node.js installation.')
    with ZipFile(archive) as z:
        for name in z.namelist():
            if name.startswith('KERBLINE/app/'):
                z.extract(name, folder)
    app = folder / 'KERBLINE/app'
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith(('NODE_', 'LIVEN_'))}
    env.update(LIVEN_HOST='127.0.0.1', LIVEN_PORT='0', LIVEN_OPEN='0')
    with subprocess.Popen([node, str(app / 'server/main.mjs')], cwd=folder, env=env,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                          encoding='utf-8', errors='replace') as p:
        lines = Queue()
        Thread(target=lambda: lines.put(p.stdout.readline()), daemon=True).start()
        try:
            line = lines.get(timeout=20)
            matched = re.search(r'http://127\.0\.0\.1:(\d+)/', line)
            if not matched:
                raise ValueError(f'Could not identify the local game address: {line.strip()}')
            port = int(matched[1])
            paths = {'/' + page: app / page / 'index.html' for page in PAGES}
            paths['/licenses.txt'] = app / 'licenses.txt'
            paths.update({'/' + f.relative_to(app).as_posix(): f for f in app.rglob('*')
                          if f.is_file() and f.suffix.lower() not in ('.txt', '.html', '.md', '.mjs')})
            for url, f in paths.items():
                con = http.client.HTTPConnection('127.0.0.1', port, timeout=15)
                try:
                    con.request('GET', url)
                    response = con.getresponse()
                    if response.status != 200 or hashlib.sha256(response.read()).hexdigest() != hash_file(f):
                        raise ValueError(f'Local HTTP delivery mismatch: {url} ({response.status})')
                    types = {'.glb': 'model/gltf-binary', '.woff': 'font/woff', '.woff2': 'font/woff2'}
                    if f.suffix in types and response.headers.get_content_type() != types[f.suffix]:
                        raise ValueError(f'Wrong content type: {url} ({response.getheader("Content-Type")})')
                finally:
                    con.close()
            print(f'Local smoke: {len(paths)} HTTP responses matched the extracted ZIP, including all six pages.')
        except Empty:
            raise ValueError('Timed out waiting for the game server') from None
        finally:
            if p.poll() is None:
                p.terminate()
                try:
                    p.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    p.kill()


def build(node_zip: Path | None = None, run_smoke: bool = False) -> tuple[Path, Path]:
    files = sources()
    app = {'app/' + k: v for k, v in production().items()}
    app.update({k: ROOT / k for k in LAUNCHERS})
    for name in ('docs/CREDITS.md', 'tools/export-v1.js'):
        app[name] = checked(ROOT / name, ROOT)
    for f in tree(ROOT / 'licenses'):
        app[f.relative_to(ROOT).as_posix()] = f
    guide = (ROOT / 'docs/Windows.txt').read_text('utf-8').replace('\n', '\r\n')
    prefix = ('Windows x64 portable build. Node.js is included.' if node_zip else
              'Local build. Install Node.js 22.13 or later to run it.')
    app['START HERE.txt'] = (prefix + '\r\n\r\n' + guide).encode('utf-8-sig')
    if node_zip:
        app.update(runtime(node_zip))
    source = {p.relative_to(ROOT).as_posix(): p for p in files}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    game = OUTPUT / ('KERBLINE-Windows-x64.zip' if node_zip else 'KERBLINE-Local.zip')
    project = OUTPUT / 'KERBLINE-Source.zip'
    with tempfile.TemporaryDirectory(dir=OUTPUT) as temp:
        folder = Path(temp)
        write_archive(folder / game.name, 'KERBLINE', app)
        write_archive(folder / project.name, 'KERBLINE-Source', source)
        if run_smoke:
            smoke(folder / game.name, folder)
        for target in (game, project):
            (folder / target.name).replace(target)
            print(f'{target.name}  {target.stat().st_size:,} bytes  SHA256 {hash_file(target)}')
    return game, project


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--node-zip', type=Path, help=f'Original {NODE}.zip to embed, verified before use')
    parser.add_argument('--smoke', action='store_true', help='Check extracted pages/assets via localhost with system Node')
    args = parser.parse_args()
    build(args.node_zip, args.smoke)
