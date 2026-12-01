"""Project the append-only calendar rules into a known RTDB ruleset."""
import argparse
import json
from pathlib import Path
import re


def extend(base):
    rules = base['rules']
    master = rules['campaign']['v1']['.read']
    if (rules.get('.read') is not False or rules.get('.write') is not False or 'calendar' in rules
            or not re.fullmatch(r"auth != null && auth.uid === '[A-Za-z0-9_-]+'", master)):
        raise ValueError('Unexpected base rules')
    archive = "root.child('campaign/v1/master')"
    binding = f"{archive}.child('bindings').child(auth.uid).val()"
    active = (f"auth != null && {archive}.child('bindings').child(auth.uid).isString()"
              f" && {archive}.child('owners').child({binding}).val() === auth.uid"
              f" && {archive}.child('players').child({binding}).child('active').val() === true")

    def integer(minimum, maximum):
        return (f'newData.isNumber() && newData.val() % 1 === 0'
                f' && newData.val() >= {minimum} && newData.val() <= {maximum}')

    rules['calendar'] = {'v1': {
        '.read': master,
        '.write': master + ' && newData.exists()',
        '.validate': ('newData.hasChild("revision") && newData.child("revision").val() === '
                      '(data.exists() ? data.child("revision").val() + 1 : 1)'),
        'revision': {'.validate': integer(1, 9007199254740991)},
        'clock': {
            '.read': active,
            '.validate': ('newData.hasChild("date") && (!newData.hasChild("from") || '
                          'newData.child("from").val() < newData.child("date").val())'),
            'date': {'.validate': integer(146343, 3649999)},
            'from': {'.validate': integer(146343, 3649999)},
            '$other': {'.validate': False},
        },
        'births': {'$pg': {
            '.read': active + f' && {binding} === $pg',
            '.validate': ("$pg.matches(/^[A-Za-z0-9_-]{1,80}$/) && $pg !== 'constructor'"
                          " && $pg !== 'prototype' && $pg !== '__proto__' && " + integer(0, 3649999)),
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
