"""Generate the non-deployable M011.1 RTDB qualification policy."""
import argparse
import copy
import json
from pathlib import Path

from p0_rules import choices, constraint, identifier, integer, shape, string


SEATS = ('celebrant', 'assistant1', 'assistant2')
CAMPAIGN = 'campaign/v1/master'


def field(node, name):
    return f"{node}.child('{name}').val()"


def exists(node, name):
    return f"{node}.child('{name}').exists()"


def all_of(*clauses):
    return ' && '.join(f'({clause})' for clause in clauses)


def any_of(*clauses):
    return ' || '.join(f'({clause})' for clause in clauses)


def scalar(check):
    return constraint(all_of('newData.getPriority() === null', check))


def active_session(ritual, database='root'):
    current = f"{database}.child('{CAMPAIGN}/current')"
    return all_of(f"{field(current, 'state')} === 'active'",
                  f"{field(current, 'id')} === {field(ritual, 'sessionId')}")


def association(seat, database='root', *, attendance=False):
    campaign = f"{database}.child('{CAMPAIGN}')"
    uid, pg = field(seat, 'uid'), field(seat, 'pg')
    checks = [
        f"{campaign}.child('bindings').child({uid}).val() === {pg}",
        f"{campaign}.child('owners').child({pg}).val() === {uid}",
        f"{campaign}.child('players').child({pg}).child('active').val() === true",
    ]
    if attendance:
        checks.append(f"{campaign}.child('current/attendance').child({pg}).val() === true")
    return all_of(*checks)


def own_seat(seat):
    return all_of('auth != null', f'{seat}.exists()', f"{field(seat, 'uid')} === auth.uid", association(seat))


def may_read(ritual, *seats):
    available = any_of(f"{field(ritual, 'phase')} === 'resolved'", active_session(ritual))
    return all_of(available, any_of(*(own_seat(f"{ritual}.child('participants/{seat}')") for seat in seats)))


def qualifying_branch(master):
    after_root = 'newData.parent().parent().parent()'
    old_seats = {seat: f"data.child('participants/{seat}')" for seat in SEATS}
    new_seats = {seat: f"newData.child('participants/{seat}')" for seat in SEATS}
    phase = field('newData', 'phase')
    previous_phase = field('data', 'phase')
    revision = field('newData', 'revision')
    previous_revision = field('data', 'revision')

    def unchanged(*names):
        return all_of(*(f"{field('newData', name)} === {field('data', name)}" for name in names))

    confirmed = all_of(*(any_of(f'!{node}.exists()', f"{field(node, 'acceptedRevision')} === {previous_revision}")
                         for node in old_seats.values()))
    reset = all_of(*(f"!{exists(node, 'acceptedRevision')}" for node in new_seats.values()))
    eligible = all_of(*(any_of(f'!{node}.exists()', association(node, after_root, attendance=True))
                        for node in new_seats.values()))
    frozen = unchanged('revision', 'spell', 'level', 'slot', 'total',
                       *(f'participants/{seat}/{leaf}' for seat in SEATS
                         for leaf in ('pg', 'uid', 'share', 'acceptedRevision')))
    create = all_of('!data.exists()', f"{phase} === 'open'", f'{revision} === 1', reset, eligible)
    edit = all_of(f"{phase} === 'open'", f'{revision} === {previous_revision} + 1', reset, eligible)
    cancel = all_of(f"{phase} === 'cancelled'", frozen)
    resolve = all_of(f"{phase} === 'resolved'", frozen, confirmed, eligible)
    transition = all_of(f"{previous_phase} === 'open'", unchanged('sessionId'), any_of(edit, cancel, resolve))
    master_write = all_of(master, 'newData.exists()', active_session('newData'),
                          active_session('newData', after_root), any_of(create, transition))

    ritual = 'newData.parent().parent().parent()'
    accepting = all_of('!data.exists()', own_seat('newData.parent()'),
                       f"{field(ritual, 'phase')} === 'open'", active_session(ritual),
                       association('newData.parent()', attendance=True),
                       f"newData.val() === {field(ritual, 'revision')}")
    seat = {
        '.read': all_of(own_seat('data'),
                        any_of(f"{field('data.parent().parent()', 'phase')} === 'resolved'",
                               active_session('data.parent().parent()'))),
        **shape(('pg', 'uid', 'share'), pg=scalar(all_of('newData.isString()', identifier('newData.val()'),
                                                        '!newData.val().matches(/^[0-9]+$/)')),
                uid=scalar(all_of('newData.isString()', 'newData.val().matches(/^[A-Za-z0-9_-]{1,128}$/)',
                                  '!newData.val().matches(/^[0-9]+$/)', '!newData.val().beginsWith(\'local-test-\')',
                                  *(f"newData.val() !== '{key}'" for key in ('constructor', 'prototype', '__proto__')))),
                share=scalar(all_of(integer(1), 'newData.val() <= 9')),
                acceptedRevision={'.write': accepting,
                                  **scalar(all_of(integer(1), f"newData.val() === {field(ritual, 'revision')}"))}),
    }

    def shared(check):
        return {'.read': may_read('data.parent()', *SEATS), **scalar(check)}

    sum_of_shares = ' + '.join(
        f"({new_seats[key]}.exists() ? {field(new_seats[key], 'share')} : 0)" for key in SEATS)
    a, b, c = (new_seats[key] for key in SEATS)
    layout = all_of(
        any_of(f'!{c}.exists()', f'{b}.exists()'),
        any_of(f'!{b}.exists()', f"{field(a, 'pg')} !== {field(b, 'pg')}"),
        any_of(f'!{c}.exists()', all_of(f"{field(a, 'pg')} !== {field(c, 'pg')}",
                                      f"{field(b, 'pg')} !== {field(c, 'pg')}")),
        f"{field('newData', 'total')} === {sum_of_shares}",
        f"{field('newData', 'total')} === ({field('newData', 'slot')} === 0 ? 1 : {field('newData', 'slot')})",
        f"({phase} === 'resolved') === {exists('newData', 'preparation')}",
    )
    spell = all_of(string(120), 'newData.val().length > 0',
                   r"!newData.val().contains('\n') && !newData.val().contains('\r') && !newData.val().contains('\t')",
                   "!newData.val().beginsWith(' ')", "!newData.val().endsWith(' ')")
    public_terms = ('sessionId', 'phase', 'revision', 'spell', 'level', 'slot')
    return {'.read': master, '$ritual': {
        '.write': master_write,
        **shape((*public_terms, 'total', 'participants'),
                check=all_of(r'$ritual.matches(/^[0-9a-f]{32}$/)', layout),
                sessionId=shared(all_of('newData.isString()', identifier('newData.val()'),
                                        '!newData.val().matches(/^[0-9]+$/)')),
                phase=shared(choices(('open', 'cancelled', 'resolved'))),
                revision=shared(integer(1)), spell=shared(spell),
                level=shared(all_of(integer(0), 'newData.val() <= 9')),
                slot=shared(all_of(integer(0), 'newData.val() <= 9')),
                total=scalar(all_of(integer(1), 'newData.val() <= 9')),
                participants=shape(('celebrant',), **{key: seat for key in SEATS}),
                preparation=shape(('preparedMinutes', 'allPresentAndQualified', 'spellAccessible',
                                   'conditionsAdequate', 'uninterrupted'),
                                  preparedMinutes=scalar(integer(10)),
                                  allPresentAndQualified=scalar('newData.val() === true'),
                                  spellAccessible=scalar('newData.val() === true'),
                                  conditionsAdequate={'.read': may_read('data.parent().parent()', 'celebrant'),
                                                      **scalar('newData.isBoolean()')},
                                  uninterrupted={'.read': may_read('data.parent().parent()', 'celebrant'),
                                                 **scalar('newData.isBoolean()')})),
    }}


def extend_ritual_policy(baseline):
    result = copy.deepcopy(baseline)
    root = result['rules']
    master = root['masterContent']['v1']['npcs']['.read']
    expected = root['campaign']['v1']['.read'] + " && root.child('masterAccess/v1').child(auth.uid).val() === true"
    if root.get('.read') is not False or root.get('.write') is not False or master != expected or 'rituals' in root:
        raise ValueError('Expected the composed 0.7.0 policy with explicit Master authorization')
    root['rituals'] = {'v1': qualifying_branch(master)}
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baseline', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    baseline = json.loads(args.baseline.read_text(encoding='utf-8-sig'))
    args.output.write_text(json.dumps(extend_ritual_policy(baseline), indent=2) + '\n', encoding='utf-8')
