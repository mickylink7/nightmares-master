"""Build deterministic, scan-checked 0.6.0 and 0.5.0 Hosting overlays."""
import argparse
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from project_deployment import MASTER, PLAYER, script_hash


ROOT = Path(__file__).resolve().parents[2]
BASELINE = '001c9a9b4fef94c8c94b54ff779cac50a64299ea'
BASELINE_TREE = 'f279820a569e3d443347efaa6b5ed8b1004bc0a9'
DEVELOPMENT_BASE = 'd92f46f2644d9dcc016a457966c96e0e42535aa6'
APP_FILES = {
    f'{MASTER}/index.html', f'{MASTER}/js/app.js', f'{MASTER}/rules.css',
    f'{MASTER}/manifest.webmanifest', f'{MASTER}/sw.js', f'{PLAYER}/index.html',
    f'{PLAYER}/manifest.webmanifest', f'{PLAYER}/sw.js',
}
TRAVEL_FILES = {f'{MASTER}/js/travel-{part}.mjs' for part in ('data', 'domain', 'panel')}
SENSITIVE = re.compile(
    rb'AIza[\w-]{35}|github_pat_[\w-]{35,}|gh[pousr]_[A-Za-z0-9]{30,}|'
    rb'ya29\.[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|'
    rb'eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}|(?:AKIA|ASIA)[A-Z0-9]{16}'
)
IMPORTS = re.compile(r"""\b(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]""")


def git(*args):
    return subprocess.check_output(['git', '--no-optional-locks', *args], cwd=ROOT)


def identity(ref):
    return {
        'commit': git('rev-parse', '--verify', ref + '^{commit}').decode().strip(),
        'tree': git('rev-parse', '--verify', ref + '^{tree}').decode().strip(),
    }


def raw(ref, path):
    return git('show', f'{ref}:{path}')


def check(condition, message):
    if not condition:
        raise ValueError(message)


class HtmlAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag in {'script', 'img'} and 'src' in values:
            self.urls.append(values['src'])
        if tag == 'link' and values.get('rel') in {'icon', 'stylesheet', 'manifest', 'apple-touch-icon'}:
            self.urls.append(values.get('href', ''))


def verify_references(ref):
    files = set(git('ls-tree', '-r', '--name-only', ref).decode().splitlines())
    scopes = (MASTER + '/', PLAYER + '/', 'alpha-020-b06d2-rc/js/')
    visited = set()
    queue = [f'{folder}/{name}' for folder in (MASTER, PLAYER) for name in ('index.html', 'sw.js')]
    while queue:
        path = queue.pop()
        if path in visited:
            continue
        check(path in files and path.startswith(scopes), f'Unexpected or missing application asset {path}')
        visited.add(path)
        # This file is supplied by the approved environment profile. Only its path is checked.
        if path == 'alpha-020-b06d2-rc/js/firebase-config.js':
            continue
        if PurePosixPath(path).suffix not in {'.html', '.webmanifest', '.js', '.mjs'}:
            continue
        text = raw(ref, path).decode('utf-8-sig')
        urls = list(IMPORTS.findall(text))
        if path.endswith('.html'):
            parser = HtmlAssets()
            parser.feed(text)
            urls.extend(parser.urls)
        elif path.endswith('.webmanifest'):
            urls.extend(icon['src'] for icon in json.loads(text)['icons'])
            check(json.loads(text)['start_url'] == './index.html', f'Manifest entry point changed: {path}')
        elif path.endswith('/sw.js'):
            urls.extend(re.findall(r"""['"]((?:\./)?[\w/-]+\.(?:js|mjs|css|html|png|webmanifest))['"]""", text))
        for url in urls:
            if url and not url.startswith(('https:', 'data:')):
                check(not url.startswith(('/', 'http:', '//')), f'Unexpected relative asset form in {path}')
                queue.append(posixpath.normpath(posixpath.join(posixpath.dirname(path), url)))
    return sorted(visited)


def pack(output, files):
    with ZipFile(output, 'x') as archive:
        for name, body in sorted(files.items()):
            item = ZipInfo(name)
            item.compress_type = ZIP_DEFLATED
            item.external_attr = 0o644 << 16
            archive.writestr(item, body)
    with ZipFile(output) as archive:
        check(archive.testzip() is None and set(archive.namelist()) == set(files), 'Invalid release archive')
        check(all(archive.read(name) == body for name, body in files.items()), 'Archive content differs')
    return {
        'name': output.name,
        'sha256': sha256(output.read_bytes()).hexdigest(),
        'files': {path: sha256(content).hexdigest() for path, content in sorted(files.items())},
    }


def build(candidate_ref, out):
    base = identity(BASELINE)
    release = identity(candidate_ref)
    check(base['tree'] == BASELINE_TREE, 'Baseline tree differs')
    git('merge-base', '--is-ancestor', DEVELOPMENT_BASE, release['commit'])
    diff = git('diff', '--name-status', BASELINE, release['commit'], '--', MASTER, PLAYER).decode().splitlines()
    runtime = {path: state for state, path in (line.split('\t') for line in diff) if not path.endswith('.md')}
    expected = {**dict.fromkeys(APP_FILES, 'M'), **dict.fromkeys(TRAVEL_FILES, 'A')}
    check(runtime == expected, 'Unexpected Hosting delta')
    assets = verify_references(release['commit'])
    rollback_assets = verify_references(BASELINE)
    check(TRAVEL_FILES.issubset(assets), 'Travel assets missing from runtime graph')
    deploy = {path: raw(release['commit'], path) for path in runtime}
    restore = {path: raw(BASELINE, path) for path in APP_FILES}
    for path, content in (*deploy.items(), *restore.items()):
        check(not SENSITIVE.search(content), f'Potential credential in overlay: {path}')
    for content in [deploy[f'{PLAYER}/index.html'], restore[f'{PLAYER}/index.html']]:
        page = content.decode('utf-8-sig')
        check(page.count(script_hash(page)) == 1, 'Player inline integrity hash does not match')
    check(b'0.6.0 RC' in deploy[f'{MASTER}/index.html'] and b'0.6.0 RC' in deploy[f'{PLAYER}/index.html'],
          'Missing version identifier')
    out.mkdir(parents=True, exist_ok=True)
    release_zip = pack(out / 'RELEASE-0.6.0-RC-HOSTING-DELTA.zip', deploy)
    rollback_zip = pack(out / 'ROLLBACK-0.5.0-HOSTING-DELTA.zip', restore)
    manifest = {
        'release': '0.6.0 RC', 'branch': 'develop/m009-1-travel-engine',
        'candidate': release, 'production_baseline': base,
        'development_baseline': identity(DEVELOPMENT_BASE),
        'entry_points': [f'/nightmares-master/{folder}/' for folder in (MASTER, PLAYER)],
        'deployment_format': 'Overlay on the verified Hosting baseline with the approved profile retained',
        'release_artifact': release_zip, 'rollback_artifact': rollback_zip,
        'remove_on_rollback': sorted(TRAVEL_FILES),
        'checked_runtime_assets': assets, 'checked_rollback_assets': rollback_assets,
    }
    output = out / 'RELEASE-0.6.0-MANIFEST.json'
    with output.open('x', encoding='utf-8', newline='\n') as file:
        json.dump(manifest, file, ensure_ascii=False, indent=2)
        file.write('\n')
    print(json.dumps({'candidate': release, 'release_sha256': release_zip['sha256'],
                      'rollback_sha256': rollback_zip['sha256'], 'verified_runtime_assets': len(assets)}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidate', default='HEAD')
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    build(args.candidate, args.out)
