"""Extend the synthetic M011.1 RTDB projection for the isolated R2 laboratory."""
import copy

from p0_rules import choices, integer, shape
from ritual_rules import all_of, any_of, field, scalar


CAMPAIGN = "root.child('campaign/v1/master')"
SEAT = choices(('celebrant', 'assistant1', 'assistant2'))


def association(grant):
    uid = field(grant, 'playerUid')
    return all_of(
        f"{CAMPAIGN}.child('bindings').child({uid}).val() === $pg",
        f"{CAMPAIGN}.child('owners').child($pg).val() === {uid}",
        f"{CAMPAIGN}.child('players').child($pg).child('active').val() === true",
    )


def open_pointer(node):
    return any_of(f"!{node}.child('pending').exists()", f"{field(node, 'pending')} === 'none'")


def authorized_copy():
    grant = "root.child('persistenceLab/v1').child($pg).child('grant')"
    return all_of('auth != null', f"{field(grant, 'copyUid')} === auth.uid",
                  f"{field(grant, 'enabled')} === true", association(grant))


def grant_rules(master):
    old_epoch = field('data', 'epoch')
    next_epoch = field('newData', 'epoch')
    enabled = field('newData', 'enabled')
    same = all_of(*(f"{field('newData', key)} === {field('data', key)}"
                    for key in ('epoch', 'playerUid', 'copyUid')))
    toggle = all_of(same, f"{enabled} !== {field('data', 'enabled')}",
                    any_of(f'{enabled} === false', association('newData')))
    initial = all_of('!data.exists()', f'{next_epoch} === 1', f'{enabled} === true', association('newData'))
    replace = all_of(f"{field('data', 'enabled')} === false", f'{enabled} === true',
                     f'{next_epoch} === {old_epoch} + 1', open_pointer('data.parent()'),
                     f"{field('newData', 'copyUid')} !== {field('data', 'copyUid')}", association('newData'))
    uid = all_of('newData.isString()', 'newData.val().matches(/^[A-Za-z0-9_-]{1,128}$/)')
    return {
        '.read': authorized_copy(),
        '.write': all_of(master, 'newData.exists()', any_of(initial, toggle, replace)),
        **shape(('playerUid', 'copyUid', 'epoch', 'enabled'),
                check=all_of(r'$pg.matches(/^[A-Za-z0-9_-]{1,80}$/)',
                             f"{field('newData', 'copyUid')} !== {field('newData', 'playerUid')}"),
                playerUid=scalar(uid), copyUid=scalar(uid),
                epoch=scalar(integer(1)), enabled=scalar('newData.isBoolean()')),
    }


def pointer_rules(copy_auth):
    before, after = 'data.parent()', 'newData.parent()'
    proposed = f"{after}.child('operations').child(newData.val())"
    previous = f"{before}.child('operations').child(data.val())"
    confirmed = f"{after}.child('operations').child(data.val())"
    reserve = all_of(open_pointer(before), 'newData.val().matches(/^[a-f0-9]{32}$/)',
                     f"!{before}.child('operations').child(newData.val()).exists()",
                     f"{field(proposed, 'phase')} === 'reserved'")
    clear = all_of('data.isString()', "data.val() !== 'none'", "newData.val() === 'none'",
                   f"{field(previous, 'phase')} === 'reserved'", f"{field(confirmed, 'phase')} === 'confirmed'")
    return {'.read': copy_auth,
            '.write': all_of(copy_auth, 'newData.isString()', any_of(reserve, clear)),
            **scalar("newData.val() === 'none' || newData.val().matches(/^[a-f0-9]{32}$/)")}


def operation_rules(copy_auth):
    previous, projected = 'data.parent().parent()', 'newData.parent().parent()'
    grant = f"{previous}.child('grant')"
    phase = field('newData', 'phase')
    seat = field('newData', 'seat')
    ritual = "root.child('rituals/v1').child($op)"
    participant = f"{ritual}.child('participants').child({seat})"
    same = all_of(*(f"{field('newData', key)} === {field('data', key)}" for key in ('copyUid', 'epoch', 'seat')))
    pinned = all_of(f"{field('newData', 'copyUid')} === auth.uid",
                    f"{field('newData', 'epoch')} === {field(grant, 'epoch')}")
    reserve = all_of('!data.exists()', f"{phase} === 'reserved'", open_pointer(previous),
                     f"{field(projected, 'pending')} === $op", f"{field(ritual, 'phase')} === 'resolved'",
                     f"{field(participant, 'pg')} === $pg",
                     f"{field(participant, 'uid')} === {field(grant, 'playerUid')}")
    confirm = all_of(f"{field('data', 'phase')} === 'reserved'", f"{phase} === 'confirmed'", same,
                     f"{field(previous, 'pending')} === $op", f"{field(projected, 'pending')} === 'none'")
    return {
        '.read': all_of(copy_auth, f"{field('data', 'copyUid')} === auth.uid",
                        f"{field('data', 'epoch')} === {field(grant, 'epoch')}"),
        '.write': all_of(copy_auth, 'newData.exists()', pinned, any_of(reserve, confirm)),
        **shape(('phase', 'seat', 'epoch', 'copyUid'), check=r'$op.matches(/^[a-f0-9]{32}$/)',
                phase={'.read': copy_auth, **scalar(choices(('reserved', 'confirmed')))},
                seat=scalar(SEAT), epoch=scalar(integer(1)),
                copyUid=scalar(all_of('newData.isString()', 'newData.val().matches(/^[A-Za-z0-9_-]{1,128}$/)'))),
    }


def extend_copy_policy(baseline):
    candidate = copy.deepcopy(baseline)
    root = candidate['rules']
    if 'persistenceLab' in root or root.get('.read') is not False or root.get('.write') is not False:
        raise ValueError('Expected the additive ritual projection')
    master = root['rituals']['v1']['.read']
    copy_auth = authorized_copy()
    root['persistenceLab'] = {'v1': {'.read': master, '$pg': {
        'grant': grant_rules(master),
        'pending': pointer_rules(copy_auth),
        'operations': {'$op': operation_rules(copy_auth)},
        '$other': {'.validate': False},
    }}}
    return candidate
