import { cancelRitual, configureRitual, resolveRitual } from './ritual-domain.mjs';
import { previewRitualRead, previewRitualUpdate, ritualChanges, ritualPath, ritualSession,
    watchPreviewRituals } from '../../player-050-rules-rc/ritual-exchange.mjs';

const el = (tag, text, className = '') => Object.assign(document.createElement(tag), { textContent: text ?? '', className });
const button = (text, click, primary = false) => Object.assign(el('button', text, primary ? 'primary' : ''),
    { type: 'button', onclick: click });
const field = (label, input) => {
    const wrap = el('label', '', 'work-field');
    input.setAttribute('aria-label', label);
    wrap.append(el('span', label), input);
    return wrap;
};
const input = (type, options = {}) => Object.assign(el('input'), { type, ...options });
const number = (min, max, value) => input('number', { min, max, step: 1, value, required: true });

export function createRitualPanel({ campaign, preview, access }) {
    const panel = el('section', '', 'panel work-panel');
    panel.id = 'ritual-module';
    const feedback = el('p', '', 'work-notice');
    feedback.setAttribute('role', 'status');
    const edit = el('div'), cards = el('div', '', 'work-list'), actions = el('div', '', 'work-actions');
    panel.append(el('h2', 'Rituali cooperativi'), feedback, actions, edit, cards);
    let rows = {}, source, stop, busy = false, draftSession, readEpoch = 0;

    function current() { return ritualSession(campaign(), preview); }
    const previewSource = {
        read: path => previewRitualRead(path),
        update: (changes, calculate) => previewRitualUpdate(calculate ?? (() => changes)),
        watch: (_path, refresh) => watchPreviewRituals(refresh),
    };

    async function readRows(expected) {
        const epoch = ++readEpoch;
        try {
            const next = await expected.read(ritualPath);
            if (source !== expected || epoch !== readEpoch) return;
            rows = next ?? {};
            repaint();
        } catch {
            if (source !== expected || epoch !== readEpoch) return;
            rows = {};
            feedback.textContent = 'Comunicazioni rituali non disponibili.';
            repaint();
        }
    }

    function sync() {
        const granted = panel.isConnected && access();
        const next = granted ? (preview ? previewSource : granted) : null;
        if (next !== source) {
            stop?.();
            stop = null;
            source = next;
            rows = {};
            edit.replaceChildren();
            if (next) {
                stop = next.watch(ritualPath, () => readRows(next), () => readRows(next));
                void readRows(next);
            }
        }
        if (draftSession && (current()?.id !== draftSession || current()?.state !== 'active')) edit.replaceChildren();
        repaint();
    }

    function draft(id, record) {
        const session = current();
        if (!source || busy || session?.state !== 'active') return;
        draftSession = session.id;
        const names = Object.keys(session.attendance ?? {}).filter(pg => session.attendance[pg] && session.owners[pg] && session.players[pg]?.active);
        const choose = (selected, optional) => {
            const select = el('select');
            select.append(new Option(optional ? 'Nessuno' : 'Seleziona', ''));
            for (const pg of names) select.append(new Option(session.players[pg].name, pg));
            select.value = selected ?? '';
            select.required = !optional;
            return select;
        };
        const form = el('form', '', 'work-form panel work-panel');
        const spell = input('text', { value: record?.spell ?? '', maxLength: 120, required: true });
        const level = number(0, 9, record?.level ?? 1), slot = number(0, 9, record?.slot ?? 1);
        const lead = choose(record?.participants.celebrant.pg, false);
        const assistants = ['assistant1', 'assistant2'].map(seat => {
            const row = record?.participants[seat];
            return { pg: choose(row?.pg, true), share: number(1, 8, row?.share ?? 1) };
        });
        form.append(el('h3', record ? 'Modifica proposta' : 'Nuovo rituale'), field('Incantesimo', spell),
            field('Livello effettivo', level), field('Livello dello slot', slot), field('Celebrante', lead));
        assistants.forEach(({ pg, share }, index) => {
            form.append(field('Assistente ' + (index + 1), pg), field('Quota assistente ' + (index + 1), share));
        });
        const total = el('p');
        total.setAttribute('aria-live', 'polite');
        const selected = () => assistants.filter(({ pg }) => pg.value).map(({ pg, share }) => ({ pg: pg.value, share: share.valueAsNumber }));
        function summarize() {
            assistants.forEach(({ pg, share }) => { share.disabled = !pg.value; });
            const load = Math.max(1, slot.valueAsNumber);
            const remainder = load - selected().reduce((sum, row) => sum + row.share, 0);
            const distinct = Number.isFinite(level.valueAsNumber) && level.valueAsNumber !== slot.valueAsNumber;
            total.textContent = Number.isFinite(remainder) ? 'Carico totale ' + load + ' · Quota celebrante ' + remainder : 'Verifica livelli e quote.';
            timing.hidden = !distinct;
        }
        const timing = el('p', 'Verifica i due livelli secondo l’incantesimo e l’eventuale metamagia.', 'muted');
        form.addEventListener('input', summarize);
        summarize();
        const save = Object.assign(el('button', 'Invia proposta', 'primary'), { type: 'submit' });
        form.append(total, timing, save, button('Chiudi proposta', () => edit.replaceChildren()));
        form.addEventListener('submit', event => {
            event.preventDefault();
            const terms = { spell: spell.value.trim(), level: level.valueAsNumber, slot: slot.valueAsNumber,
                celebrant: lead.value, assistants: selected() };
            const target = id ?? crypto.randomUUID().replaceAll('-', '');
            void write(target, session.id, (before, live) =>
                configureRitual(before, live, record?.revision ?? 0, terms), 'Proposta inviata.', true);
        });
        edit.replaceChildren(form);
        spell.focus();
    }

    async function write(id, sessionId, change, message, closeDraft = false) {
        const expected = source;
        if (!expected || busy || current()?.id !== sessionId || !navigator.onLine) return;
        busy = true;
        feedback.textContent = 'Invio in corso…';
        repaint();
        try {
            async function calculate() {
                const before = await expected.read(ritualPath + '/' + id);
                if (source !== expected || current()?.id !== sessionId) throw Error('RITUAL_SESSION');
                const next = change(before, current());
                return next === before ? {} : ritualChanges(id, before, next);
            }
            if (preview) await expected.update(null, calculate);
            else {
                const changes = await calculate();
                if (Object.keys(changes).length) await expected.update(changes);
            }
            if (source !== expected) return;
            feedback.textContent = message;
            if (closeDraft) edit.replaceChildren();
            await readRows(expected);
        } catch (error) {
            if (source !== expected) return;
            feedback.textContent = ({
                RITUAL_SHARE: 'Verifica le quote. Ogni partecipante deve ricevere almeno un punto.',
                RITUAL_SPELL: 'Verifica incantesimo, livello effettivo e livello dello slot.',
                RITUAL_PARTICIPANTS: 'Scegli partecipanti distinti.',
                RITUAL_PREPARATION: 'Verifica la durata e le attestazioni della preparazione.',
                RITUAL_ACCEPTANCES: 'Attendi le adesioni alla proposta corrente.',
                RITUAL_PARTICIPANT: 'Controlla presenze e associazioni dei partecipanti.',
            })[error.message] ?? 'Operazione rifiutata. Rileggi la proposta e la sessione.';
        } finally {
            busy = false;
            repaint();
        }
    }

    function resolveForm(id, record) {
        const form = el('form', '', 'work-form panel work-panel');
        const minutes = number(10, Number.MAX_SAFE_INTEGER, '');
        const present = input('checkbox', { required: true }), accessible = input('checkbox', { required: true });
        const adequate = input('checkbox'), uninterrupted = input('checkbox');
        form.append(el('h3', 'Attesta la preparazione'), field('Minuti di preparazione', minutes),
            field('Partecipanti qualificati e presenti per tutta la preparazione', present),
            field('Incantesimo normalmente accessibile al celebrante', accessible),
            field('Condizioni adeguate', adequate), field('Preparazione senza interruzioni', uninterrupted),
            Object.assign(el('button', 'Risolvi e comunica le quote', 'primary'), { type: 'submit' }),
            button('Chiudi attestazione', () => edit.replaceChildren()));
        form.addEventListener('submit', event => {
            event.preventDefault();
            void write(id, record.sessionId, (before, live) => resolveRitual(before, live, record.revision, {
                preparedMinutes: minutes.valueAsNumber, allPresentAndQualified: present.checked, spellAccessible: accessible.checked,
                conditionsAdequate: adequate.checked, uninterrupted: uninterrupted.checked,
            }), 'Quote risolte e comunicate.', true);
        });
        draftSession = record.sessionId;
        edit.replaceChildren(form);
        minutes.focus();
    }

    function repaint() {
        const session = current();
        const active = session?.state === 'active';
        actions.replaceChildren();
        if (!source) actions.append(el('p', 'Comunicazioni rituali disponibili con accesso Master attivo.'));
        else if (active) {
            const create = button('Configura rituale', () => draft(), true);
            create.disabled = busy || !navigator.onLine;
            actions.append(create);
        } else actions.append(el('p', 'Apri una sessione per configurare nuovi rituali.'));
        cards.replaceChildren();
        for (const [id, record] of Object.entries(rows)) {
            const seats = Object.values(record.participants);
            const pending = record.phase === 'resolved' && seats.some(row => row.declaredRevision !== record.revision);
            if (record.sessionId !== session?.id && !pending) continue;
            const card = el('article', '', 'panel work-panel');
            const phase = { open: 'Proposta', resolved: 'Risolto', cancelled: 'Annullato' }[record.phase];
            card.append(el('h3', record.spell + ' · ' + phase), el('p', 'Livello ' + record.level + ' · Slot ' + record.slot));
            for (const [seat, row] of Object.entries(record.participants)) {
                const state = record.phase === 'resolved' ?
                    (row.declaredRevision === record.revision ? 'Applicazione dichiarata' : 'In attesa di applicazione') :
                    (record.phase === 'open' ? (row.acceptedRevision === record.revision ? 'Aderito' : 'In attesa di adesione') : 'Annullato');
                const name = campaign().players[row.pg]?.name ?? row.pg;
                card.append(el('p', (seat === 'celebrant' ? 'Celebrante' : 'Assistente') + ' · ' + name + ' · ' + row.share + ' Carico · ' + state));
            }
            if (record.phase === 'open' && active && record.sessionId === session.id && source) {
                const tools = el('div', '', 'work-actions');
                const resolve = button('Attesta e risolvi', () => resolveForm(id, record), true);
                resolve.disabled = busy || seats.some(row => row.acceptedRevision !== record.revision);
                tools.append(button('Modifica proposta', () => draft(id, record)), resolve,
                    button('Annulla rituale', () => write(id, record.sessionId,
                        (before, live) => cancelRitual(before, live, record.revision), 'Rituale annullato.', true)));
                card.append(tools);
            }
            cards.append(card);
        }
    }

    return { mount(page) { page.append(panel); sync(); }, sync };
}
