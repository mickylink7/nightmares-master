export const ritualPath = 'rituals/v1';
export const deliveryPath = (pg, uid) => 'rituals/inboxV1/' + pg + '/' + uid;
export const ritualPreviewKey = 'nightmares-m0112-ritual-preview';
export const ritualAccount = (uid, preview) => preview ? 'RitualPreview-' + uid : uid;

export function ritualSession(campaign, preview) {
    if (!campaign.current) return null;
    const bindings = Object.fromEntries(Object.entries(campaign.bindings ?? {})
        .map(([uid, pg]) => [ritualAccount(uid, preview), pg]));
    const owners = Object.fromEntries(Object.entries(campaign.owners ?? {})
        .map(([pg, uid]) => [pg, ritualAccount(uid, preview)]));
    return { ...campaign.current, players: campaign.players, owners, bindings };
}

export function ritualBonus(record, seat) {
    return seat === 'celebrant' && record.preparation?.conditionsAdequate && record.preparation?.uninterrupted ? 2 : 0;
}

export function ritualChanges(id, previous, record) {
    const changes = { [ritualPath + '/' + id]: record };
    for (const { pg, uid } of Object.values(previous?.participants ?? {})) {
        changes[deliveryPath(pg, uid) + '/' + id] = null;
    }
    if (record.phase === 'cancelled') return changes;
    for (const [seat, { pg, uid, share, acceptedRevision, declaredRevision }] of Object.entries(record.participants)) {
        const { sessionId, phase, revision, spell, level, slot } = record;
        changes[deliveryPath(pg, uid) + '/' + id] = {
            sessionId, phase, revision, spell, level, slot, seat, share, bonus: ritualBonus(record, seat),
            ...(acceptedRevision !== undefined && { acceptedRevision }),
            ...(declaredRevision !== undefined && { declaredRevision }),
        };
    }
    return changes;
}

export function playerRitualChanges(id, delivery, uid, pg, field) {
    const expected = field === 'acceptedRevision' ? 'open' : 'resolved';
    if (!/^[a-f0-9]{32}$/.test(id) || !['celebrant', 'assistant1', 'assistant2'].includes(delivery.seat) ||
        !['acceptedRevision', 'declaredRevision'].includes(field) ||
        delivery.phase !== expected || delivery[field] !== undefined) throw Error('RITUAL_STALE');
    return {
        [ritualPath + '/' + id + '/participants/' + delivery.seat + '/' + field]: delivery.revision,
        [deliveryPath(pg, uid) + '/' + id + '/' + field]: delivery.revision,
    };
}

export function previewRitualRead(path) {
    return path.split('/').reduce((value, key) => value?.[key], JSON.parse(localStorage.getItem(ritualPreviewKey) ?? '{}')) ?? null;
}

export function watchPreviewRituals(changed) {
    const listener = event => { if (!event.key || event.key === ritualPreviewKey) changed(); };
    addEventListener('storage', listener);
    addEventListener(ritualPreviewKey, changed);
    return () => {
        removeEventListener('storage', listener);
        removeEventListener(ritualPreviewKey, changed);
    };
}

export function previewRitualUpdate(change) {
    return navigator.locks.request(ritualPreviewKey, async () => {
        const changes = await change();
        const root = JSON.parse(localStorage.getItem(ritualPreviewKey) ?? '{}');
        for (const [path, value] of Object.entries(changes)) {
            const keys = path.split('/');
            const leaf = keys.pop();
            const parent = keys.reduce((node, key) => node[key] ??= {}, root);
            if (value === null) delete parent[leaf];
            else parent[leaf] = value;
        }
        localStorage.setItem(ritualPreviewKey, JSON.stringify(root));
        dispatchEvent(new Event(ritualPreviewKey));
    });
}
