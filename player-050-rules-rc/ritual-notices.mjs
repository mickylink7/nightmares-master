import { deliveryPath, playerRitualChanges, previewRitualRead, previewRitualUpdate,
    ritualAccount, ritualPath, watchPreviewRituals } from './ritual-exchange.mjs';

const el = (tag, text, className = '') => Object.assign(document.createElement(tag), { textContent: text ?? '', className });
const button = (text, click) => Object.assign(el('button', text), { type: 'button', onclick: click });

export function previewRitualNotices(archive) {
    return {
        watch(pg, uid, receive) {
            const refresh = () => receive(previewRitualRead(deliveryPath(pg, ritualAccount(uid, true))));
            const stop = watchPreviewRituals(refresh);
            refresh();
            return stop;
        },
        submit: (pg, uid, id, delivery, field) => previewRitualUpdate(async () => {
            const source = await archive.read();
            const account = ritualAccount(uid, true);
            const latest = previewRitualRead(deliveryPath(pg, account) + '/' + id);
            const record = previewRitualRead(ritualPath + '/' + id);
            if (source.bindings?.[uid] !== pg || source.owners?.[pg] !== uid || !source.players?.[pg]?.active ||
                latest?.revision !== delivery.revision || latest.phase !== delivery.phase ||
                record?.participants?.[latest.seat]?.uid !== account ||
                (field === 'acceptedRevision' && (source.current?.state !== 'active' ||
                    source.current.id !== latest.sessionId || !source.current.attendance?.[pg]))) throw Error('RITUAL_STALE');
            return playerRitualChanges(id, latest, account, pg, field);
        }),
    };
}

export function cloudRitualNotices(sdk, db, auth, databaseURL) {
    let connected = false;
    return {
        watch(pg, uid, receive) {
            let stop;
            const connection = sdk.onValue(sdk.ref(db, '.info/connected'), snapshot => {
                connected = snapshot.val() === true;
                stop?.();
                stop = undefined;
                if (!connected) { receive(null); return; }
                stop = sdk.onValue(sdk.ref(db, deliveryPath(pg, uid)), data => receive(data.val()), () => receive(null));
            }, () => { connected = false; stop?.(); receive(null); });
            return () => { connected = false; connection(); stop?.(); };
        },
        async submit(pg, uid, id, delivery, field) {
            const user = auth.currentUser;
            if (!connected || !navigator.onLine || user?.uid !== uid) throw Error('RITUAL_OFFLINE');
            const token = await user.getIdToken();
            if (!connected || !navigator.onLine || auth.currentUser !== user) throw Error('RITUAL_OFFLINE');
            const url = new URL(databaseURL);
            url.pathname = '/.json';
            url.searchParams.set('auth', token);
            const response = await fetch(url, { method: 'PATCH', credentials: 'omit', cache: 'no-store',
                redirect: 'error', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(playerRitualChanges(id, delivery, uid, pg, field)) });
            if (!response.ok) throw Error('RITUAL_REJECTED');
        },
    };
}

export function createRitualNotices(panel) {
    const title = panel.querySelector('summary'), cards = panel.querySelector('[data-ritual-cards]');
    const feedback = panel.querySelector('[role=status]');
    let source, stop, pg, uid, session, rows = {}, generation = 0;
    const pending = new Set(), announced = new Set();

    function invalidateManual() {
        document.dispatchEvent(new CustomEvent('ritual-notice-state', { detail: { rows, pg } }));
    }

    function render() {
        const visible = Object.entries(rows).filter(([id, row]) =>
            row.phase === 'open' && row.sessionId === session ||
            row.phase === 'resolved' && (!row.declaredRevision || announced.has(id)));
        const awaiting = visible.filter(([, row]) => row.phase === 'open' ? !row.acceptedRevision : !row.declaredRevision).length;
        panel.hidden = !visible.length && !feedback.textContent;
        if (panel.hidden) panel.open = false;
        title.textContent = awaiting ? 'Rituali (' + awaiting + ' da gestire)' : 'Rituali';
        cards.replaceChildren();
        for (const [id, row] of visible) {
            const card = el('article', '', 'campaign-mail-card');
            const role = row.seat === 'celebrant' ? 'Celebrante' : 'Assistente';
            card.append(el('h3', row.spell),
                el('p', role + ' · Livello effettivo ' + row.level + ' · Slot ' + row.slot + ' · ' + row.share + ' Carico'));
            if (row.phase === 'open') {
                if (row.acceptedRevision) card.append(el('p', 'Adesione confermata.'));
                else card.append(command(id, row, 'acceptedRevision', 'Aderisci al rituale'));
            } else if (row.declaredRevision) {
                card.append(el('p', 'Applicazione dichiarata.'));
            } else {
                card.append(el('p', 'Quota risolta · In attesa di applicazione'), el('p',
                    row.bonus ? 'Bonus rituale di circostanza +2.' : 'Bonus rituale di circostanza +0.'));
                card.append(assistance(id, row), command(id, row, 'declaredRevision', 'Dichiaro di aver applicato la quota'));
            }
            cards.append(card);
        }
    }

    function command(id, row, field, label) {
        const epoch = generation;
        const key = [epoch, id, field].join(':');
        const control = button(label, async () => {
            if (!source || epoch !== generation || pending.has(key) || !navigator.onLine ||
                rows[id]?.revision !== row.revision || rows[id].phase !== row.phase) return;
            pending.add(key);
            control.disabled = true;
            if (field === 'declaredRevision') announced.add(id);
            try {
                await source.submit(pg, uid, id, row, field);
                if (epoch === generation) feedback.textContent = field === 'declaredRevision' ?
                    'Applicazione dichiarata al Master.' : 'Adesione inviata al Master.';
            } catch {
                if (epoch === generation) feedback.textContent = 'Conferma non riuscita. Rileggi la comunicazione e riprova.';
            } finally {
                pending.delete(key);
                if (epoch === generation) render();
            }
        });
        control.disabled = pending.has(key);
        return control;
    }

    function assistance(id, row) {
        const box = el('details'), label = el('label'), output = el('p');
        const noRest = Object.assign(el('input'), { type: 'checkbox' });
        label.append(noRest, document.createTextNode(' Nessun riposo tra risoluzione e applicazione'));
        const check = button('Verifica sulla scheda', () => inspect(false));
        const register = button('Registra quota rituale', () => inspect(true));
        register.hidden = true;
        box.append(el('summary', 'Carico e sovraccarico'), label, check, output, register);
        output.setAttribute('role', 'status');
        async function inspect(open) {
            if (rows[id]?.revision !== row.revision || rows[id]?.declaredRevision) return;
            if (!noRest.checked) {
                register.hidden = true;
                output.textContent = 'Per una quota differita oltre un riposo, concorda l’applicazione al tavolo.';
                return;
            }
            let evaluate;
            try { ({ evaluateRitualShare: evaluate } = await import('../alpha-050-rules-rc/js/ritual-domain.mjs')); }
            catch { output.textContent = 'Calcolo non disponibile. Concorda l’applicazione al tavolo.'; return; }
            if (rows[id] !== row || !box.isConnected || !noRest.checked) return;
            const detail = { id, row, pg, open, evaluate };
            document.dispatchEvent(new CustomEvent('ritual-notice-assist', { detail }));
            const result = detail.result;
            register.hidden = !result?.values;
            output.textContent = result?.message ?? 'Scheda personale non disponibile.';
        }
        return box;
    }

    return {
        connect(next) { source = next; },
        setIdentity(nextUid, nextPg) {
            if (uid === nextUid && pg === nextPg) return;
            const epoch = ++generation;
            stop?.();
            stop = null;
            uid = nextUid;
            pg = nextPg;
            session = null;
            rows = {};
            announced.clear();
            feedback.textContent = '';
            invalidateManual();
            render();
            if (uid && pg && source) stop = source.watch(pg, uid, data => {
                if (epoch !== generation) return;
                rows = data ?? {};
                invalidateManual();
                render();
            });
        },
        setSession(next) { if (next !== session) { session = next; render(); } },
    };
}
