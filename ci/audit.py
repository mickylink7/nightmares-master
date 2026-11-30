from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
import json
import re

from common import CI, LAB, binary, capture, clean_env, hash_bytes, require, write_json


def npm_environment(directory):
    user_config = directory / "user.npmrc"
    global_config = directory / "global.npmrc"
    user_config.touch()
    global_config.touch()
    return dict(clean_env(), npm_config_userconfig=str(user_config), npm_config_globalconfig=str(global_config),
                npm_config_registry="https://registry.npmjs.org", npm_config_cache=str(directory / "npm-cache"))


def audit(logs):
    npm = binary("npm.cmd", "npm")
    raw_lock = (LAB / "package-lock.json").read_bytes()
    lock = json.loads(raw_lock)
    with TemporaryDirectory(prefix="nightmares-audit-") as temp:
        env = npm_environment(Path(temp))
        code = capture([npm, "audit", "--json"], logs / "npm-audit.json", cwd=LAB, env=env, check=False)
    result = json.loads((logs / "npm-audit.json").read_bytes())
    require(code in (0, 1) and "metadata" in result and "vulnerabilities" in result, "npm vulnerability report unavailable")
    severity = result["metadata"]["vulnerabilities"]
    require(set(severity) == {"info", "low", "moderate", "high", "critical", "total"}, "Incomplete severity report")
    require(raw_lock == (LAB / "package-lock.json").read_bytes(), "Audit changed the dependency lock")

    python = []
    for line in (CI / "requirements.txt").read_text(encoding="utf-8").splitlines():
        name, version = re.fullmatch(r"([A-Za-z0-9_-]+)==([0-9.]+)", line).groups()
        with urlopen(f"https://pypi.org/pypi/{name}/{version}/json", timeout=15) as response:
            package = json.load(response)
        require(package["info"]["version"] == version, f"Missing advisory response for {name}")
        python.append({"name": name, "version": version,
                       "active_advisories": [v["id"] for v in package["vulnerabilities"] if not v.get("withdrawn")]})
    deprecated = [
        {"path": path, "version": metadata["version"]}
        for path, metadata in sorted(lock["packages"].items()) if metadata.get("deprecated")
    ]
    summary = {"npm": severity, "python": python, "deprecated": deprecated,
               "npm_lock_sha256": hash_bytes(raw_lock), "npm_direct": lock["packages"][""]["devDependencies"],
               "locked_packages": len(lock["packages"]) - 1}
    write_json(logs / "dependency-audit.json", summary)
    print(json.dumps(summary, ensure_ascii=False))
    require(not (severity["high"] or severity["critical"]), "npm high or critical advisory blocks the gate")
    require(not any(package["active_advisories"] for package in python), "Active Python advisory blocks the gate")
    return summary
