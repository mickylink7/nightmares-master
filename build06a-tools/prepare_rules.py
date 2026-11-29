#!/usr/bin/env python3
"""Prepare additive RTDB rules for Build 06A. No network or deploy."""
import argparse
import copy
import json
from pathlib import Path

MASTER_UID = 'cxGyYjPzcqdTcDN1PrTHWDSlete2'
CANDIDATE = {'.read': f"auth != null && auth.uid === '{MASTER_UID}'", '.write': False}


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Duplicate JSON key: {key}')
        result[key] = value
    return result


def denied(node):
    return all(k not in node or node[k] is False or node[k] == 'false' for k in ('.read', '.write'))


def prepare(source):
    if not isinstance(source, dict) or set(source) != {'rules'} or not isinstance(source['rules'], dict):
        raise ValueError('Expected exported Firebase RTDB rules JSON, not campaign data.')
    result = copy.deepcopy(source)
    rules = result['rules']
    # Firebase grants inherited from parent rules cannot be revoked at a child.
    if not denied(rules) or any(k.startswith('$') for k in rules):
        raise ValueError('Root has a possible inherited grant or wildcard. Manual review required.')
    if not isinstance(rules.get('poc'), dict):
        raise ValueError('Expected existing POC rules.')
    demo = rules.get('campaignTest', {}).get('v1', {})
    if not isinstance(demo, dict) or not all(isinstance(demo.get(k), dict) for k in ('master', 'inboxes')):
        raise ValueError('Expected Build 05 rules for campaignTest/v1/master and inboxes.')
    campaign = rules.setdefault('campaign', {})
    if not isinstance(campaign, dict) or not denied(campaign) or any(k.startswith('$') for k in campaign):
        raise ValueError('Campaign ancestor may grant access. Manual review required.')
    current = campaign.get('v1', {})
    if not isinstance(current, dict):
        raise ValueError('Existing campaign/v1 is not an object.')
    if current != CANDIDATE and (set(current) - {'.read', '.write'} or not denied(current)):
        raise ValueError('Existing campaign/v1 is not deny-only. Refusing to replace rules.')
    campaign['v1'] = copy.deepcopy(CANDIDATE)
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('current', type=Path)
    p.add_argument('candidate', type=Path)
    a = p.parse_args()
    try:
        if a.current.resolve() == a.candidate.resolve():
            raise ValueError('Input and output must be different files.')
        raw = json.loads(a.current.read_text(encoding='utf-8-sig'), object_pairs_hook=unique)
        result = prepare(raw)
        with a.candidate.open('x', encoding='utf-8') as out:
            out.write(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
    except (ValueError, OSError, AttributeError) as e:
        p.exit(1, f'ABORT: {e}\n')
    print('Candidate generated. Existing POC/demo rules unchanged; campaign/v1 Master read-only.')
    print('Not deployed. Review diff and test Firebase rules before publishing.')

if __name__ == '__main__':
    main()
