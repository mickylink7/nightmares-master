#!/usr/bin/env python3
"""Build 06B: prepare restore-capable Master aggregate rules. Never deploys."""
import argparse
import copy
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'build06a-tools'))
from prepare_rules import MASTER_UID, CANDIDATE, unique, denied  # 06A generator


def prepare(source):
    if not isinstance(source, dict) or set(source) != {'rules'} or not isinstance(source['rules'], dict):
        raise ValueError('Expected exported Firebase RTDB rules JSON.')
    result = copy.deepcopy(source)
    rules = result['rules']
    if not denied(rules) or any(k.startswith('$') for k in rules):
        raise ValueError('Root has a possible inherited grant or wildcard.')
    campaign = rules.get('campaign')
    if not isinstance(campaign, dict) or not denied(campaign) or any(k.startswith('$') for k in campaign):
        raise ValueError('Campaign ancestor may grant access.')
    if campaign.get('v1') != CANDIDATE:
        raise ValueError('Expected exact published Build 06A rules for campaign/v1.')
    demo = rules.get('campaignTest', {}).get('v1', {})
    if not isinstance(rules.get('poc'), dict) or not isinstance(demo, dict) or not isinstance(demo.get('inboxes'), dict):
        raise ValueError('Missing POC or Build 05 rules.')
    # Explicit, known schema. Do not copy any unknown demo grants into production.
    uid = f"auth != null && auth.uid === '{MASTER_UID}'"
    master = {
        '.write': uid + " && newData.exists() && !data.child('current').exists() && !newData.child('current').exists()",
        '.validate': "newData.hasChildren(['schemaVersion', 'revision']) && newData.child('schemaVersion').val() == 1 && newData.child('revision').isNumber() && newData.child('revision').val() % 1 == 0 && newData.child('revision').val() >= 1 && newData.child('revision').val() <= 9007199254740991 && ((!data.exists() && newData.child('revision').val() == 1) || (data.exists() && newData.child('revision').val() == data.child('revision').val() + 1))",
        'schemaVersion': {'.validate': 'newData.isNumber() && newData.val() == 1'},
        'revision': {'.validate': 'newData.isNumber()'},
        'players': {'.validate': 'newData.hasChildren()', '$pg': {
            '.validate': "newData.hasChildren(['name','active','baseXp','level'])",
            'name': {'.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 80'},
            'active': {'.validate': 'newData.isBoolean()'},
            'baseXp': {'.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 9007199254740991 && newData.val() % 1 == 0'},
            'level': {'.validate': 'newData.isNumber() && newData.val() >= 1 && newData.val() <= 9007199254740991 && newData.val() % 1 == 0'},
            '$other': {'.validate': False}}},
        'sessions': {'.validate': 'newData.hasChildren()', '$session': {
            '.validate': "newData.hasChildren(['id','title','state','openedAt']) && newData.child('id').val() == $session && (newData.child('state').val() == 'closed' || newData.child('state').val() == 'cancelled')"}},
        '$other': {'.validate': False}
    }
    campaign['v1']['master'] = master
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('current', type=Path)
    parser.add_argument('candidate', type=Path)
    a = parser.parse_args()
    try:
        if a.current.resolve() == a.candidate.resolve():
            raise ValueError('Input and output must be different.')
        source = json.loads(a.current.read_text(encoding='utf-8-sig'), object_pairs_hook=unique)
        result = prepare(source)
        with a.candidate.open('x', encoding='utf-8') as out:
            out.write(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
    except (ValueError, OSError, AttributeError) as e:
        parser.exit(1, f'ABORT: {e}\n')
    print('Candidate generated. Master aggregate writes gated; POC/demo unchanged. NOT DEPLOYED.')

if __name__ == '__main__':
    main()
