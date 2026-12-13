"""Build and verify a portable Windows ZIP from the production HTML and source tree."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'output'
BUILT = ROOT / 'dist' / 'index.html'
SOURCES = (
    '.gitattributes', '.gitignore', 'index.html', 'package.json', 'package-lock.json',
    'README.md', 'tsconfig.json', 'vite.config.ts', 'tools/release.py',
)
GAME = 'ЛИВЕНЬ.html'
REPORTS = {
    'boot/standalone.json': 'offline',
    'controls/checks.json': 'controls',
    'optics/proof.json': 'refraction',
    'live-race/drive.json': 'race',
    'fast-loss/drive.json': 'loss-and-trial',
}
SHOTS = (
    ('live-race/menu', 'Обложка'),
    ('live-race/ignition', 'Запуск двигателя'),
    ('live-race/bend', 'Борьба на набережной'),
    ('live-race/bridge', 'Стальной мост'),
    ('live-race/wiper-next', 'Работа дворника'),
    ('live-race/portal', 'Тоннель 07'),
    ('live-race/tunnel', 'Свет в тоннеле'),
    ('live-race/out-glass', 'Выход под дождь'),
    ('live-race/pool', 'Торможение перед шпилькой'),
    ('live-race/gantry', 'Портовый терминал'),
    ('live-race/finish', 'Победа'),
    ('fast-loss/finish', 'Четвёртое место'),
    ('live-race/ghost', 'Призрак лучшего круга'),
    ('fast-loss/trial-finish', 'Итоги заезда на время'),
    ('controls/mobile-drive', 'Сенсорное управление'),
)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sources() -> list[Path]:
    files = [ROOT / name for name in SOURCES]
    for folder, patterns in (
        ('src', ('*.ts', '*.html', '*.css', '*.svg')),
        ('tests', ('*.test.ts', '*.mjs', 'test_*.py')),
        ('docs', ('*.md', '*.txt')),
        ('licenses', ('*.txt',)),
    ):
        for pattern in patterns:
            files.extend(sorted((ROOT / folder).rglob(pattern)))
    for path in files:
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(ROOT):
            raise ValueError(f'Invalid source path: {path}')
    return files


def evidence(game_hash: str) -> dict[str, bytes]:
    from PIL import Image

    entries: dict[str, bytes] = {}
    base = OUTPUT / 'playwright'
    for name, label in REPORTS.items():
        path = base / name
        data = path.read_bytes()
        report = json.loads(data)
        if report['sha256'] != game_hash or report['errors']:
            raise ValueError(f'Failed checks or build mismatch: {name}')
        if label == 'race' and (report['stats']['rank'] != 1 or 'trial' not in report):
            raise ValueError('Missing race victory or ghost verification')
        if label == 'loss-and-trial' and (
            report['stats']['rank'] != 4 or len(report['trial'].get('finished', [])) != 3
        ):
            raise ValueError('Missing losing race or complete time trial')
        entries[f'Проверки/{label}.json'] = data

    gallery = OUTPUT / 'screenshots'
    gallery.mkdir(exist_ok=True)
    for index, (name, caption) in enumerate(SHOTS, start=1):
        raw = base / (name + '.png')
        with Image.open(raw) as frame:
            if frame.width < 1280 or frame.height < 720:
                raise ValueError(f'Unexpected screenshot size: {raw}')
            dest = io.BytesIO()
            frame.convert('RGB').save(dest, 'JPEG', quality=94, subsampling=0, optimize=True)
        photo = dest.getvalue()
        (gallery / f'{index:02}-{raw.stem}.jpg').write_bytes(photo)
        entries[f'Кадры/{index:02} {caption}.jpg'] = photo
    return entries


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--evidence', action='store_true', help='Include validated QA reports and real screenshots')
    args = parser.parse_args()
    if not BUILT.is_file():
        parser.error('Run npm run build first')
    OUTPUT.mkdir(exist_ok=True)
    game = BUILT.read_bytes()
    sha = digest(game)
    if not all(item in game for item in (b'Dimforge EURL', b'Golos Text Project Authors', b'three.js authors', b'RobotoCondensed')):
        raise ValueError('The standalone build must contain all four licences')
    guide = (ROOT / 'docs/Windows.txt').read_text(encoding='utf-8').replace('\n', '\r\n')
    entries = {GAME: game, 'Запуск.txt': guide.encode('utf-8-sig')}
    for file in sources():
        entries['Исходники/' + file.relative_to(ROOT).as_posix()] = file.read_bytes()
    if args.evidence:
        entries.update(evidence(sha))

    target = OUTPUT / 'LIVEN.zip'
    temp = target.with_suffix('.zip.tmp')
    with ZipFile(temp, 'w') as archive:
        for name, payload in entries.items():
            info = ZipInfo(name, date_time=(2026, 12, 13, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, payload, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(temp) as archive:
        if archive.testzip() is not None or archive.namelist() != list(entries):
            raise ValueError('ZIP integrity check failed')
        for name, payload in entries.items():
            if archive.read(name) != payload:
                raise ValueError(f'Archive member mismatch: {name}')
    temp.replace(target)
    print(f'Verified {len(entries)} files in {target.relative_to(ROOT)} ({target.stat().st_size:,} bytes)')
    print(f'HTML SHA-256  {sha}')
    print(f'ZIP  SHA-256  {digest(target.read_bytes())}')


if __name__ == '__main__':
    main()
