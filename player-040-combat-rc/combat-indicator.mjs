import { captureDialogEscape } from './invite-dialog.mjs';

export const COMBAT_PATH = 'combat/v1';
export const PREVIEW_COMBAT = 'nightmares-combat-040-public';
export const PREVIEW_REQUESTS = 'nightmares-combat-040-requests';
export const PREVIEW_ANSWERS = 'nightmares-combat-040-answers';

export function combatIndicator(target, dialog, app, modalRoot, priorities) {
    const title = dialog.querySelector('h2');
    const text = dialog.querySelector('[data-combat-description]');
    const form = dialog.querySelector('form');
    const input = form.elements.total;
    const submit = form.querySelector('button');
    const act = dialog.querySelector('[data-combat-act]');
    const feedback = dialog.querySelector('[role=status]');
    let identity, player, adapter, stop, session, opened, pending, shown;
    let generation = 0;
    let snapshot = {};

    function place() {
        const parent = app.querySelector('.header .grow');
        if (parent) {
            if (target.parentNode !== parent) parent.append(target);
        } else if (target.nextElementSibling !== app) app.before(target);
    }

    function hide() {
        if (dialog.open) dialog.close();
        opened = null;
    }

    function refresh() {
        const { view, request, answer } = snapshot;
        const active = Number.isSafeInteger(view?.round) && view.round > 0 && typeof view.ownTurn === 'boolean';
        target.hidden = !active;
        target.dataset.turn = active && view.ownTurn ? 'own' : 'wait';
        target.textContent = active ? 'Round ' + view.round + ' · ' + (view.ownTurn ? 'È il tuo turno' : 'In attesa') : '';
        if (priorities.some(item => item.open) || modalRoot.childElementCount) { hide(); return; }

        if (request?.id && request.session === session && answer?.id !== request.id && !active) {
            const key = 'request:' + request.id;
            if (opened !== key) {
                opened = key;
                title.textContent = 'INIZIO COMBATTIMENTO';
                text.textContent = 'Inserisci il risultato complessivo della tua iniziativa.';
                form.hidden = false;
                act.hidden = true;
                input.value = '';
                feedback.textContent = '';
            }
            submit.disabled = pending === key;
            if (!dialog.open) dialog.showModal();
            return;
        }

        const turn = active && view.ownTurn && view.turn;
        if (turn && opened === 'turn:' + turn && dialog.open) return;
        hide();
        if (!turn || shown === turn || !identity) return;
        const key = 'nightmares-combat-turn:' + location.pathname.replace(/index\.html$/, '') + ':' + identity;
        try {
            if (localStorage.getItem(key) === turn) return;
            localStorage.setItem(key, turn);
        } catch { /* The in-memory marker still covers reconnects. */ }
        shown = turn;
        opened = 'turn:' + turn;
        title.textContent = 'Turno di ' + player.name;
        text.textContent = 'Round ' + view.round;
        form.hidden = true;
        act.hidden = false;
        feedback.textContent = '';
        dialog.showModal();
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const key = opened;
        const id = snapshot.request?.id;
        if (!identity || key !== 'request:' + id || pending === key || !form.reportValidity()) return;
        const epoch = generation;
        pending = key;
        submit.disabled = true;
        feedback.textContent = 'Invio in corso…';
        try {
            await adapter.send(identity.split('/')[0], id, input.valueAsNumber);
            if (epoch !== generation || snapshot.request?.id !== id) return;
            snapshot = { ...snapshot, answer: { id } };
            pending = null;
            refresh();
        } catch {
            if (epoch !== generation || opened !== key) return;
            feedback.textContent = 'Iniziativa non confermata. Riprova se la richiesta è ancora aperta.';
        } finally {
            if (epoch === generation && pending === key) pending = null;
            if (epoch === generation && opened === key) submit.disabled = false;
        }
    });
    act.addEventListener('click', hide);
    captureDialogEscape(dialog);
    for (const priority of priorities) priority.addEventListener('close', refresh);
    new MutationObserver(place).observe(app, { childList: true });
    new MutationObserver(refresh).observe(modalRoot, { childList: true });
    place();

    function setIdentity(uid, character, source) {
        const next = character && source ? uid + '/' + character.id : null;
        player = character;
        if (identity === next) return;
        const epoch = ++generation;
        stop?.();
        stop = undefined;
        identity = next;
        adapter = source;
        snapshot = {};
        session = null;
        pending = shown = null;
        refresh();
        if (!identity) return;
        stop = source(uid, value => {
            if (epoch !== generation) return;
            snapshot = value;
            refresh();
        });
    }
    function setSession(next) {
        session = next;
        refresh();
    }
    return { setIdentity, setSession, hide };
}

function ownValue(key, uid) {
    const all = JSON.parse(localStorage.getItem(key)) ?? {};
    return Object.hasOwn(all, uid) ? all[uid] : null;
}

export function previewCombatIndicator(uid, show) {
    const refresh = () => {
        try {
            show({ view: ownValue(PREVIEW_COMBAT, uid), request: ownValue(PREVIEW_REQUESTS, uid), answer: ownValue(PREVIEW_ANSWERS, uid) });
        } catch { show({}); }
    };
    const storage = event => {
        if (!event.key || [PREVIEW_COMBAT, PREVIEW_REQUESTS, PREVIEW_ANSWERS].includes(event.key)) refresh();
    };
    addEventListener('storage', storage);
    refresh();
    return () => removeEventListener('storage', storage);
}

previewCombatIndicator.send = (uid, id, total) => navigator.locks.request(PREVIEW_REQUESTS, () => {
    if (ownValue(PREVIEW_REQUESTS, uid)?.id !== id) throw Error('STALE_REQUEST');
    const answers = JSON.parse(localStorage.getItem(PREVIEW_ANSWERS)) ?? {};
    if (answers[uid]?.id !== id) {
        answers[uid] = { id, total };
        localStorage.setItem(PREVIEW_ANSWERS, JSON.stringify(answers));
    }
});

export function cloudCombatIndicator(sdk, db) {
    const channels = { view: 'views', request: 'requests', answer: 'answers' };
    const at = (field, uid) => sdk.ref(db, COMBAT_PATH + '/' + channels[field] + '/' + uid);
    function subscribe(uid, show) {
        let stops = [];
        let generation = 0;
        function clear() {
            ++generation;
            for (const stop of stops) stop();
            stops = [];
            show({});
        }
        const connection = sdk.onValue(sdk.ref(db, '.info/connected'), snap => {
            if (snap.val() !== true) { clear(); return; }
            if (stops.length) return;
            const current = ++generation;
            const values = {};
            let queued = false;
            const publish = () => {
                if (queued || Object.keys(values).length !== 3) return;
                queued = true;
                queueMicrotask(() => { queued = false; if (current === generation) show({ ...values }); });
            };
            stops = Object.keys(channels).map(field => sdk.onValue(at(field, uid), child => {
                values[field] = child.val();
                publish();
            }, () => { values[field] = null; publish(); }));
        }, clear);
        return () => { connection(); clear(); };
    }
    subscribe.send = async (uid, id, total) => {
        const result = await sdk.runTransaction(at('answer', uid), existing => existing ? undefined : { id, total },
            { applyLocally: false });
        if (result.snapshot.val()?.id !== id) throw Error('STALE_REQUEST');
    };
    return subscribe;
}
