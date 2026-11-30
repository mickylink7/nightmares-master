from hashlib import sha256
from pathlib import Path
import json
import os
import re
import shutil
import subprocess
import sys

CI = Path(__file__).resolve().parent
ROOT = CI.parent
LAB = CI / "firebase"
NETWORK_GUARD = CI / "loopback-only.mjs"
SUITES = json.loads((CI / "suites.json").read_bytes())
FIXTURES = json.loads((LAB / "fixture-manifest.json").read_bytes())


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def hash_bytes(data):
    return sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def clean_env():
    reserved = ("FIREBASE_", "GOOGLE_", "GCLOUD_", "CLOUDSDK_", "AWS_", "ACTIONS_", "NPM_CONFIG_")
    exclude = {"GH_TOKEN", "GITHUB_TOKEN", "NODE_OPTIONS", "PYTHONOPTIMIZE"}
    env = {k: v for k, v in os.environ.items() if k.upper() not in exclude and not k.upper().startswith(reserved)}
    env.update(CI="true", PYTHONIOENCODING="utf-8", PYTHONDONTWRITEBYTECODE="1")
    return env


def capture(command, log, *, cwd=ROOT, env=None, timeout=180, check=True):
    command = [str(arg) for arg in command]
    with log.open("wb") as out:
        result = subprocess.run(command, cwd=cwd, env=env or clean_env(), stdout=out, stderr=subprocess.STDOUT, timeout=timeout)
    if result.returncode and check:
        print(log.read_text(encoding="utf-8", errors="replace")[-4500:], file=sys.stderr)
        raise RuntimeError(f"{log.name} exited with {result.returncode}")
    print(f"{log.name} -> {result.returncode}", flush=True)
    return result.returncode


def binary(*names):
    for name in names:
        path = shutil.which(name)
        if path:
            return path
    raise RuntimeError(f"Required executable unavailable: {names[0]}")


def exact_version(command, expected):
    actual = subprocess.check_output(command, env=clean_env(), text=True).strip()
    require(actual == expected, f"Runtime version mismatch: expected {expected}, got {actual}")
    return actual


def source_identity_mapping():
    source = ROOT / SUITES["master"] / "js"
    config = (source / "firebase-config.js").read_text(encoding="utf-8-sig")
    bindings = (source / "bindings.js").read_text(encoding="utf-8-sig")
    actual = {
        "master": re.search(r"\bmasterUid\s*=\s*'([A-Za-z0-9]{28})'", config).group(1),
        "reserved_player": re.search(r"\bDEMO_UID\s*=\s*'([A-Za-z0-9]{28})'", bindings).group(1),
    }
    return {source: FIXTURES["identities"][role] for role, source in actual.items()}


def fixture_hashes():
    for name, expected in FIXTURES["fixtures"].items():
        raw = (LAB / name).read_bytes()
        require(hash_bytes(raw) == expected["fixture_sha256"], f"Fixture bytes differ: {name}")
        structure = json.loads(raw)
        require(hash_bytes(canonical(structure)) == expected["fixture_sha256_canonical"], f"Fixture JSON differs: {name}")
        require(not any(uid.encode() in raw for uid in source_identity_mapping()), f"Operational UID in {name}")
    return FIXTURES["fixtures"]
