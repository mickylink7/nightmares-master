"""Reproduce the isolated R2 qualification without any application build or deploy."""
import argparse
import ast
import json
from pathlib import Path
import re
import shutil
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / 'rules')]

from audit import npm_environment
from common import CI, LAB, NETWORK_GUARD, ROOT, SUITES, binary, capture, exact_version, fixture_hashes, require, write_json
from copy_rules import extend_copy_policy
from run import place_emulator, tap


def browser(logs, chrome):
    log = logs / 'indexeddb.txt'
    script = HERE / 'test_browser.py'
    capture([sys.executable, '-B', script, '--chrome', chrome], log, timeout=180)
    declared = [node.name for node in ast.parse(script.read_text(encoding='utf-8')).body
                if isinstance(node, ast.FunctionDef) and node.name.startswith('test_')]
    actual = re.findall(r'^PASS \| (test_\w+)$', log.read_text(encoding='utf-8'), re.M)
    require(declared and actual == declared, 'Missing R2 Chromium results')
    return actual


def firebase(logs):
    fixture_hashes()
    node = binary('node')
    exact_version([node, '--version'], 'v' + SUITES['runtimes']['node'])
    with TemporaryDirectory(prefix='ritual-r2-emulator-') as directory:
        work = Path(directory)
        for name in ('package.json', 'package-lock.json', 'database.rules.json'):
            shutil.copyfile(LAB / name, work / name)
        lock = (work / 'package-lock.json').read_bytes()
        env = npm_environment(work)
        capture([binary('npm.cmd', 'npm'), 'ci', '--ignore-scripts', '--no-audit', '--no-fund'],
                logs / 'npm-ci.log', cwd=work, env=env, timeout=200)
        require(lock == (work / 'package-lock.json').read_bytes(), 'npm ci changed the R1 lockfile')
        cache = work / 'emulators'
        cache.mkdir()
        place_emulator(cache)
        stages = (
            (CI / 'calendar/rules.py', 'database.rules.json', 'calendar.rules.json', ()),
            (CI / 'combat/rules.py', 'calendar.rules.json', 'combat.rules.json', ()),
            (CI / 'rules/rules.py', 'combat.rules.json', 'world.rules.json', ()),
            (CI / 'rules/p0_rules.py', 'world.rules.json', 'npc.rules.json', ('--npc-register',)),
            (CI / 'rules/ritual_rules.py', 'npc.rules.json', 'ritual.rules.json', ()),
        )
        for script, source, target, flags in stages:
            capture([sys.executable, '-B', script, work / source, work / target, *flags], logs / (target + '.log'))
        baseline = json.loads((work / 'ritual.rules.json').read_bytes())
        projection = extend_copy_policy(baseline)
        write_json(work / 'persistence.rules.json', projection)
        write_json(logs / 'rules-delta.json', [
            {'op': 'add', 'path': '/rules/persistenceLab', 'value': projection['rules']['persistenceLab']},
        ])
        config = json.loads((LAB / 'firebase.json').read_bytes())
        config['emulators'].update(database={'host': '127.0.0.1', 'port': 9100},
                                   hub={'host': '127.0.0.1', 'port': 4402},
                                   logging={'host': '127.0.0.1', 'port': 4502})
        write_json(work / 'firebase.json', config)
        shutil.copyfile(HERE / 'test-copy-rules.mjs', work / 'test-copy-rules.mjs')
        for key in ('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy'):
            env.pop(key, None)
        env.update(XDG_CONFIG_HOME=str(work / 'config'), FIREBASE_EMULATORS_PATH=str(cache),
                   NODE_OPTIONS='--import=' + NETWORK_GUARD.as_uri(), NO_PROXY='127.0.0.1,localhost')
        executable = work / 'node_modules/firebase-tools/lib/bin/firebase.js'
        log = logs / 'copy-rules.tap'
        capture([node, executable, 'emulators:exec', '--project', 'demo-nightmares-ritual-r2', '--only',
                 'database', '--config', work / 'firebase.json', 'node --test --test-reporter=tap test-copy-rules.mjs'],
                log, cwd=work, env=env, timeout=180)
    names = re.findall(r'^ok \d+ - (.+)$', log.read_text(encoding='utf-8'), re.M)
    require(bool(names), 'Missing R2 RTDB results')
    tap(log, len(names))
    return names


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('suite', choices=('browser', 'firebase'))
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--chrome', type=Path)
    args = parser.parse_args()
    if args.suite == 'browser' and not (args.chrome and args.chrome.is_file()):
        parser.error('browser requires a qualified Chromium executable')
    logs = args.out.resolve()
    require(logs != ROOT and ROOT not in logs.parents, 'R2 evidence directory must be outside the checkout')
    logs.mkdir(parents=True, exist_ok=True)
    names = browser(logs, args.chrome) if args.suite == 'browser' else firebase(logs)
    write_json(logs / 'r2-suite.json', {'status': 'PASS', 'suite': args.suite, 'count': len(names), 'cases': names})
    print(f'R2 {args.suite} PASS ({len(names)})')
