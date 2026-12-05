"""Project the assisted ritual contract over the M011.1 qualification rules."""
import argparse
import copy
import json
from pathlib import Path

from p0_rules import choices, integer, shape
from ritual_rules import CAMPAIGN, SEATS, active_session, all_of, any_of, field, own_seat, scalar


def notice(root, pg, uid, ritual):
    return f"{root}.child('rituals/inboxV1').child({pg}).child({uid}).child({ritual})"


def extend_assisted_policy(baseline):
    result = copy.deepcopy(baseline)
    rules = result['rules']['rituals']
    if set(rules) != {'v1'}:
        raise ValueError('Expected the M011.1 ritual projection')
    master = rules['v1']['.read']
    ritual = rules['v1']['$ritual']
    after_root = 'newData.parent().parent().parent()'
    phase = field('newData', 'phase')
    next_seats = {name: f"newData.child('participants/{name}')" for name in SEATS}

    def destination(seat):
        return notice(after_root, field(seat, 'pg'), field(seat, 'uid'), '$ritual')

    def requires_delivery(name, seat):
        row = destination(seat)
        return any_of(f'!{seat}.exists()', all_of(f"{phase} === 'cancelled'", f'!{row}.exists()'),
                      all_of(f"{phase} !== 'cancelled'", f"{field(row, 'seat')} === '{name}'",
                             f"{field(row, 'phase')} === {phase}",
                             f"{field(row, 'revision')} === {field('newData', 'revision')}"))

    def retire_delivery(name):
        seat = f"data.child('participants/{name}')"
        same = [all_of(f"{field(node, 'pg')} === {field(seat, 'pg')}",
                       f"{field(node, 'uid')} === {field(seat, 'uid')}") for node in next_seats.values()]
        return any_of(f'!{seat}.exists()', f'!{destination(seat)}.exists()', all_of(f"{phase} !== 'cancelled'", any_of(*same)))

    ritual['.write'] = all_of(ritual['.write'],
                              *(requires_delivery(name, seat) for name, seat in next_seats.items()),
                              *(retire_delivery(name) for name in SEATS),
                              *(f"!{seat}.child('declaredRevision').exists()" for seat in next_seats.values()))
    record = 'newData.parent().parent().parent()'
    seat = 'newData.parent()'
    new_root = record + '.parent().parent().parent()'
    mirrored = notice(new_root, field(seat, 'pg'), field(seat, 'uid'), '$ritual')
    for name in SEATS:
        participant = ritual['participants'][name]
        participant['acceptedRevision']['.write'] = all_of(
            participant['acceptedRevision']['.write'], f"{field(mirrored, 'acceptedRevision')} === newData.val()")
        participant['declaredRevision'] = {
            '.write': all_of('!data.exists()', own_seat(seat), f"{field(record, 'phase')} === 'resolved'",
                             f"newData.val() === {field(record, 'revision')}",
                             f"{field(mirrored, 'declaredRevision')} === newData.val()"),
            **scalar(all_of(integer(1), f"newData.val() === {field(record, 'revision')}")),
        }

    campaign = f"root.child('{CAMPAIGN}')"
    bound = all_of('auth != null', 'auth.uid === $uid',
                   f"{campaign}.child('bindings').child($uid).val() === $pg",
                   f"{campaign}.child('owners').child($pg).val() === $uid",
                   f"{campaign}.child('players').child($pg).child('active').val() === true")
    row_root = 'newData.parent().parent().parent().parent().parent()'
    projected = f"{row_root}.child('rituals/v1').child($id)"
    selected = f"{projected}.child('participants').child({field('newData','seat')})"
    old_seat = lambda seat: f"{projected}.child('participants/{seat}')"
    pair = lambda seat: all_of(f"{field(seat,'pg')} === $pg", f"{field(seat,'uid')} === $uid")
    can_retire = any_of(f"{field(projected,'phase')} === 'cancelled'",
                        f"!({any_of(*(pair(old_seat(name)) for name in SEATS))})")
    mirrored_keys = ('sessionId', 'phase', 'revision', 'spell', 'level', 'slot')
    matching = all_of(
        *(f"{field('newData', key)} === {field(projected, key)}" for key in mirrored_keys),
        pair(selected),
        *(f"{field('newData', key)} === {field(selected, key)}"
          for key in ('share', 'acceptedRevision', 'declaredRevision')),
        f"{field('newData','bonus')} === (({field('newData','seat')} === 'celebrant' && "
        f"{field(projected,'preparation/conditionsAdequate')} === true && "
        f"{field(projected,'preparation/uninterrupted')} === true) ? 2 : 0)",
    )

    def status(required_phase):
        current = "root.child('rituals/v1').child($id)"
        updates = (active_session(current),) if required_phase == 'open' else ()
        return {'.write': all_of(bound, '!data.exists()', 'newData.exists()',
                                 f"{field(current,'phase')} === '{required_phase}'", *updates,
                                 f"newData.val() === {field(current,'revision')}"),
                **scalar(integer(1))}

    delivery = {
        '.write': all_of(master, any_of('newData.exists()', can_retire)),
        **shape((*mirrored_keys, 'seat', 'share', 'bonus'),
                check=all_of(r'$id.matches(/^[a-f0-9]{32}$/)', matching),
                sessionId=scalar('newData.isString()'), phase=scalar(choices(('open', 'resolved'))),
                revision=scalar(integer(1)), spell=scalar('newData.isString()'),
                level=scalar(integer(0)), slot=scalar(integer(0)),
                seat=scalar(choices(SEATS)), share=scalar(integer(1)), bonus=scalar(integer(0)),
                acceptedRevision=status('open'),
                declaredRevision=status('resolved')),
    }
    rules['inboxV1'] = {'$pg': {'$uid': {'.read': bound, '$id': delivery}}}
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baseline', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    before = json.loads(args.baseline.read_bytes())
    args.output.write_text(json.dumps(extend_assisted_policy(before), indent=2) + '\n', encoding='utf-8')
