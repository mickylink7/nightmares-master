export const COMBAT_PATH = 'combat/v1';
export const PREVIEW_COMBAT = 'nightmares-combat-040-public';

export function combatIndicator(target) {
    let identity = null;
    let stop;
    let epoch = 0;
    function setIdentity(uid, character, source) {
        const next = character && source ? uid + '/' + character.id : null;
        if (identity === next) return;
        identity = next;
        const generation = ++epoch;
        stop?.();
        stop = undefined;
        target.hidden = true;
        target.textContent = '';
        if (!identity) return;
        stop = source(uid, value => {
            if (generation !== epoch) return;
            const active = Number.isSafeInteger(value?.round) && value.round > 0 && typeof value.ownTurn === 'boolean';
            target.hidden = !active;
            target.textContent = active ? `Combattimento attivo · Round ${value.round} · ${value.ownTurn ?
                'È il tuo turno' : 'In attesa del proprio turno'}` : '';
        });
    }
    return { setIdentity };
}

export function previewCombatIndicator(uid, show) {
    const refresh = () => {
        try {
            const views = JSON.parse(localStorage.getItem(PREVIEW_COMBAT)) ?? {};
            show(Object.hasOwn(views, uid) ? views[uid] : null);
        } catch { show(null); }
    };
    const storage = event => { if (!event.key || event.key === PREVIEW_COMBAT) refresh(); };
    window.addEventListener('storage', storage);
    refresh();
    return () => window.removeEventListener('storage', storage);
}

export function cloudCombatIndicator(sdk, db) {
    return (uid, show) => {
        let value;
        let generation = 0;
        function clear() {
            ++generation;
            value?.();
            value = undefined;
            show(null);
        }
        const connection = sdk.onValue(sdk.ref(db, '.info/connected'), snap => {
            if (snap.val() !== true) { clear(); return; }
            if (value) return;
            const current = ++generation;
            value = sdk.onValue(sdk.ref(db, COMBAT_PATH + '/views/' + uid), snap => {
                if (current === generation) show(snap.val());
            }, () => { if (current === generation) show(null); });
        }, clear);
        return () => { connection(); clear(); };
    };
}
