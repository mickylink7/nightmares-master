"""Add combat projections to a qualified calendar rules document."""
import argparse
import json
from pathlib import Path
import re


def extend(base):
    rules = base['rules']
    master = rules['campaign']['v1']['.read']
    if (rules.get('.read') is not False or rules.get('.write') is not False or 'calendar' not in rules
            or 'combat' in rules or not re.fullmatch(r"auth != null && auth.uid === '[A-Za-z0-9_-]+'", master)):
        raise ValueError('Unexpected base rules')
    archive = "root.child('campaign/v1/master')"
    binding = f"{archive}.child('bindings').child($uid).val()"
    still_bound = (f"{archive}.child('bindings').child($uid).isString()"
                   f" && {archive}.child('owners').child({binding}).val() === $uid"
                   f" && {archive}.child('players').child({binding}).child('active').val() === true")

    def integer(maximum):
        return f'newData.isNumber() && newData.val() % 1 === 0 && newData.val() >= 1 && newData.val() <= {maximum}'

    stamp = "newData.isString() && newData.val().matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)"
    rules['combat'] = {'v1': {
        '.read': master,
        '.write': master + ' && newData.exists()',
        '.validate': ('newData.hasChildren(["revision","device","stamp"]) && newData.child("revision").val() === '
                      '(data.exists() ? data.child("revision").val() + 1 : 1)'),
        'revision': {'.validate': integer(9007199254740991)},
        'device': {'.validate': stamp},
        'stamp': {'.validate': stamp},
        'views': {'$uid': {
            '.read': 'auth != null && auth.uid === $uid && ' + still_bound,
            '.validate': 'newData.hasChildren(["round","ownTurn"]) && ' + still_bound,
            'round': {'.validate': integer(1000000)},
            'ownTurn': {'.validate': 'newData.isBoolean()'},
            '$other': {'.validate': False},
        }},
        '$other': {'.validate': False},
    }}
    return base


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('base', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    base = json.loads(args.base.read_text(encoding='utf-8-sig'))
    args.output.write_text(json.dumps(extend(base), indent=2) + '\n', encoding='utf-8')
