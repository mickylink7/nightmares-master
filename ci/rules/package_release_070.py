"""Build the scoped 0.7.0 overlays from committed, scan-checked blobs."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from package_travel_release import SENSITIVE, check, git, identity, pack, raw, verify_references
from project_deployment import MASTER, PLAYER, PROFILE, STAGE, project_file, script_hash

PROD = 'ea8169d3ef58b84523ed7ba6991ae071dc14fce8'
DEV = 'f53ef525a65986a6c2e4eee846a8c1f7e641aec2'
BASE_TREES = ('824295423fc9decfc8aef23f7833392d01ed8955', '9c682120d7a782e81cc19978e10142b4af9b12d1')
VERSION_FILES = {f'{scope}/{name}' for scope in (MASTER, PLAYER)
                 for name in ('index.html', 'sw.js', 'manifest.webmanifest')}
LOCAL_MODULES = {f'{MASTER}/js/{name}.mjs' for name in (
    'name-data', 'name-generator', 'trauma-calculator', 'utility-panel',
    'npc-backup', 'npc-domain', 'npc-panel', 'npc-store',
)}
MODIFIED = VERSION_FILES | {f'{MASTER}/js/app.js', f'{MASTER}/rules.css'}


def build(ref, out):
    prod, dev, candidate = map(identity, (PROD, DEV, ref))
    check((prod['tree'], dev['tree']) == BASE_TREES, 'Baseline tree differs')
    for base in (PROD, DEV):
        git('merge-base', '--is-ancestor', base, candidate['commit'])
    paths = (MASTER, PLAYER)
    delta = git('diff', '--name-status', PROD, candidate['commit'], '--', *paths).decode().splitlines()
    runtime = {path: status for status, path in (line.split('\t') for line in delta) if not path.endswith('.md')}
    check(runtime == {**dict.fromkeys(MODIFIED, 'M'), **dict.fromkeys(LOCAL_MODULES, 'A')}, 'Unexpected runtime delta')
    frozen = set(git('diff', '--name-only', DEV, candidate['commit'], '--', *paths).decode().splitlines())
    check(frozen == VERSION_FILES | {f'{MASTER}/README.md'}, 'Functional freeze violated')
    assets = verify_references(candidate['commit'])
    rollback_assets = verify_references(PROD)
    check(LOCAL_MODULES <= set(assets), 'Utility dependency missing')
    release = {path: raw(candidate['commit'], path) for path in runtime}
    rollback = {path: raw(PROD, path) for path in MODIFIED}
    stage = {f'nightmares-master/{path}': project_file(path, body.decode('utf-8-sig')).encode()
             for path, body in release.items()}
    stage[f'nightmares-master/{PROFILE}'] = project_file(
        PROFILE, raw(candidate['commit'], PROFILE).decode('utf-8-sig')).encode()
    for payload in (release, rollback, stage):
        for path, data in payload.items():
            check(not SENSITIVE.search(data), f'Potential credential in {path}')
            check('/firebase-config.js' not in path, 'Environment configuration belongs to the target')
        player = next(data.decode('utf-8-sig') for path, data in payload.items() if path.endswith(f'{PLAYER}/index.html'))
        check(player.count(script_hash(player)) == 1, 'Player CSP hash mismatch')
    for scope in paths:
        check(b'0.7.0 RC' in release[f'{scope}/index.html'], 'Release identity missing')
        check(b'0.6.0 RC' in rollback[f'{scope}/index.html'], 'Rollback identity missing')
        a, b = [json.loads(raw(rev, f'{scope}/manifest.webmanifest')) for rev in (PROD, candidate['commit'])]
        a.pop('name')
        b.pop('name')
        check(a == b, 'PWA manifest identity or scope changed')
        for icon in a['icons']:
            path = f"{scope}/{icon['src']}"
            check(raw(PROD, path) == raw(candidate['commit'], path), 'PWA icon changed')
    check(STAGE.encode() in stage[f'nightmares-master/{PROFILE}'], 'Staging profile missing')
    check(b'twotn-player-m0051-staging:' in stage[f'nightmares-master/{PLAYER}/index.html'], 'Staging storage key missing')
    out.mkdir(parents=True, exist_ok=True)
    manifest = {
        'release': '0.7.0 RC', 'branch': 'develop/m010-2-npc-register', 'candidate': candidate,
        'development_baseline': dev, 'production_baseline': prod, 'assets_changed': sorted(MODIFIED),
        'assets_added': sorted(LOCAL_MODULES), 'assets_retired': [],
        'remove_on_rollback': sorted(LOCAL_MODULES), 'checked_runtime_assets': assets,
        'checked_rollback_assets': rollback_assets, 'dataset_sha256': sha256(release[f'{MASTER}/js/name-data.mjs']).hexdigest(),
        'release_overlay': pack(out / 'RELEASE-0.7.0-RC-HOSTING-DELTA.zip', release),
        'rollback_overlay': pack(out / 'ROLLBACK-0.6.0-HOSTING-DELTA.zip', rollback),
        'staging_overlay': pack(out / 'RELEASE-0.7.0-RC-STAGING-HOSTING.zip', stage),
        'staging_target': STAGE, 'staging_format': 'Overlay on approved active Hosting, retaining its verified environment config',
    }
    (out / 'RELEASE-0.7.0-MANIFEST.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidate', default='HEAD')
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    build(args.candidate, args.out)