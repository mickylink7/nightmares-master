import { projection } from './combat-domain.mjs';
import { COMBAT_PATH, PREVIEW_COMBAT } from '../../player-040-combat-rc/combat-indicator.mjs';

export function browserCombat(realm) {
    const key = 'nightmares-combat-040:' + realm;
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(key) : null;

    function read() {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : { state: null, device: null, synced: '{}', delivery: null };
    }

    async function update(mutator) {
        return navigator.locks.request(key, () => {
            const previous = read();
            const value = mutator(previous);
            if (value !== previous) {
                localStorage.setItem(key, JSON.stringify(value));
                channel?.postMessage(null);
            }
            return value;
        });
    }

    return {
        read,
        save(change) {
            return update(value => ({ ...value, state: change(value.state), device: value.device ?? crypto.randomUUID() }));
        },
        watch(callback) {
            if (channel) channel.addEventListener('message', callback);
            else window.addEventListener('storage', event => { if (event.key === key || !event.key) callback(); });
        },
        async sync(campaign, send) {
            return navigator.locks.request(key + ':sync', async () => {
                let views;
                const current = await update(value => {
                    views = projection(value.state, campaign());
                    const signature = JSON.stringify(views);
                    if (!value.device || (signature === value.synced && !value.delivery)) return value;
                    if (value.delivery?.signature === signature) return value;
                    return { ...value, delivery: { signature, stamp: crypto.randomUUID() } };
                });
                if (!current.delivery) return;
                await send(current.device, current.delivery.stamp, views);
                await update(value => value.delivery?.stamp === current.delivery.stamp ?
                    { ...value, synced: current.delivery.signature, delivery: null } : value);
            });
        },
    };
}

export function previewCombat() {
    return async (_device, _stamp, views) => {
        localStorage.setItem(PREVIEW_COMBAT, JSON.stringify(views));
    };
}

export function cloudCombat(sdk, db, ready) {
    const target = sdk.ref(db, COMBAT_PATH);
    return async (device, stamp, views) => {
        if (!ready()) throw Error('NOT_READY');
        const initial = await sdk.get(target);
        function transition(value) {
            if (!ready() || value?.stamp === stamp) return undefined;
            if (value?.views && value.device !== device) throw Error('COMBAT_OTHER_DEVICE');
            return { revision: (value?.revision ?? 0) + 1, device, stamp,
                ...(Object.keys(views).length > 0 && { views }) };
        }
        if (initial.val()?.stamp === stamp) return;
        transition(initial.val());
        let error;
        const result = await sdk.runTransaction(target, value => {
            try { return transition(value); } catch (reason) { error = reason; return undefined; }
        }, { applyLocally: false });
        if (!result.committed && result.snapshot.val()?.stamp !== stamp) throw error ?? Error('NOT_READY');
    };
}
