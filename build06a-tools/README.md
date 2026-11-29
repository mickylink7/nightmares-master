# Master Companion 0.2.0 — Build 06A / Environment Isolation

Baseline: `22b7314958c2486dcc6b1ecd916c1fd799e123aa` (Build 05).
ZIP baseline SHA-256: `a53de97ac852f6822429c4c7e46f6ff0473844c169a8d0b9d9fda3caf34f2843`.

## Scope
This is an additive local source increment, not a published release. All 28 pre-existing files remain byte-for-byte identical. The new directories are `alpha-020-b06-rc/` and `build06a-tools/`.

- Build 05 cloud remains `campaignTest/v1/master`, `campaignTest/v1/inboxes` and the existing Player Lab. It is not modified.
- Build 06A uses `campaign/v1/master` only for authenticated Master read operations at the fixed GitHub Pages origin/path. No real writes or communications; no data migration or seeding. A null cloud archive displays an empty state without saving it.
- Local preview: `http://localhost:8000/alpha-020-b06-rc/?preview=1`. Only fictitious data in the new browser storage key `nightmares-master-b06-preview-v1`. No cloud or Auth connection. The old preview key is untouched.
- Authentication is session-scoped, with a different Firebase app name. No changes to the Player Companion, no creation of accounts, no new services or costs.
- Production activation is deliberately gated on backup/restore and further RC work. The previous Build 05 communications stay available via its own path.

## Tests
From repository root, run:

```powershell
node --experimental-default-type=module --test .\build06a-tools\test_environment.mjs
python .\build06a-tools\test_rules.py
```

Expected: 25 Node tests and 12 Python tests. The Node tests include mocked Firebase, real reducer regression smoke test, and mocked local storage/Web Locks; the Python tests use synthetic rule inputs. These are not live Firebase or full regression tests. Optional browser test requires Playwright and Chromium (not a release dependency): `python .\build06a-tools\test_browser.py`. Browser execution in the build environment was blocked by the browser administrator policy before local page load, so browser verification remains open.

Manual browser check: start `python -m http.server 8000` from root; visit the preview URL. The banner must identify local test. New roster empty; add seven demonstration PG; start a lobby with five participants; close it with 503 XP (100 each, remainder 3). Reload; confirm the five XP totals. Communications must be disabled and no external network requests should occur. A URL without `?preview=1` must refuse access. Confirm the old Build 05 preview is unchanged (do not reset its storage).

## Firebase rules (NOT DEPLOYED)
After obtaining the current exact Firebase RTDB rules export, use the generator locally only:

```powershell
python .\build06a-tools\prepare_rules.py .\rules-current.json .\rules-b06a-candidate.json
```

The generator refuses an existing output, unexpected existing real rules, missing POC/Build 05 rules, or possible inherited grants/wildcards at ancestors. It preserves all existing rules outside `campaign/v1`, adding only Master read access and denying all writes there. It does not publish or validate live Firebase behavior. Do not deploy until the actual exported rules have been reviewed and the candidate tested in Firebase. Do not commit any exported database data, user credentials or local secrets.
