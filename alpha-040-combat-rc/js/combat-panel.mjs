import { addParticipants, advance, changeHp, correct, duplicate, exclude, hpSettings, MAX_PARTICIPANTS,
    move, nextTurn, prepareCombat, setInitiative, skip, start } from './combat-domain.mjs';
import { browserCombat } from './combat-store.mjs';
import { searchBestiary } from './bestiary.mjs';

const roles = { pg: 'PG', enemy: 'Nemico', ally: 'Alleato', other: 'Altro' };
const errors = {
    EMPTY_ROSTER: 'Aggiungi o reinserisci almeno un partecipante.',
    ROSTER_LIMIT: `Lo scontro può contenere fino a ${MAX_PARTICIPANTS} partecipanti.`,
    HP: 'Verifica i valori dei PF.', HP_UNSET: 'Imposta i PF attuali per applicare danni o cure.',
    COMBAT_OTHER_DEVICE: 'Un altro browser Master gestisce il combattimento condiviso.',
};

function el(tag, value = '', className = '') {
    const node = document.createElement(tag);
    if (value !== '') node.textContent = value;
    if (className) node.className = className;
    return node;
}

function section(title, ...children) {
    const node = el('section', '', 'panel work-panel');
    node.append(el('h2', title), ...children);
    return node;
}

function button(label, action, disabled = false, primary = false) {
    const node = el('button', label, primary ? 'primary' : '');
    node.type = 'button';
    node.disabled = disabled;
    node.onclick = action;
    return node;
}

function field(label, options) {
    const wrap = el('label', '', 'work-field');
    const input = el('input');
    Object.assign(input, options);
    wrap.append(el('span', label, 'muted'), input);
    return [wrap, input];
}

function inputNumber(label, value, min, max) {
    return field(label, { type: 'number', value: value ?? '', min, max });
}

const number = element => element.value === '' ? null : element.valueAsNumber;

export function createCombatPanel({ realm, campaign, present, ready, openModule }) {
    const store = browserCombat(realm);
    let send;
    let sharing = '';
    let notice = '';
    let requested = false;
    let running = false;
    let showHp = false;
    let query = '';
    let bestiaryOpen = false;
    const expanded = new Set();

    function connect(publisher) {
        send = publisher;
        sharing = '';
        notice = '';
        sync();
    }

    function sync() {
        requested = true;
        if (running) return;
        if (!send || !ready()) {
            status();
            return;
        }
        const publisher = send;
        requested = false;
        running = true;
        store.sync(campaign, publisher).then(() => {
            if (send === publisher) sharing = '';
        }).catch(error => {
            if (send === publisher) sharing = errors[error.message] ?? 'Aggiornamento Player non confermato. Riprova alla riconnessione.';
        }).finally(() => {
            running = false;
            status();
            if (requested) sync();
        });
        status();
    }

    function status() {
        const node = document.querySelector('#combat-sync');
        if (!node) return;
        let pending = false;
        try { pending = Boolean(store.read().delivery); } catch { }
        node.textContent = sharing || (running || pending ? 'Aggiornamento Player in attesa di conferma.' :
            !ready() ? 'Connessione non pronta. Le modifiche restano in questo browser.' : '');
    }

    async function change(action, success = '') {
        try {
            await store.save(action);
            notice = success;
            repaint();
            sync();
            return true;
        } catch (error) {
            notice = errors[error.message] ?? 'Operazione non salvata. Controlla i valori e lo spazio del browser.';
            repaint();
            return false;
        }
    }

    function call(current) {
        return current ?? prepareCombat(present());
    }

    function participantForm() {
        const form = el('form', '', 'combat-fields');
        const [nameLabel, name] = field('Nome', { required: true, maxLength: 80 });
        const select = el('select');
        Object.entries(roles).filter(([role]) => role !== 'pg')
            .forEach(([role, label]) => select.append(new Option(label, role)));
        const kind = el('label', '', 'work-field');
        kind.append(el('span', 'Tipo', 'muted'), select);
        const [initiativeLabel, initiative] = inputNumber('Iniziativa facoltativa', null, -999, 999);
        const [hpLabel, hp] = inputNumber('PF facoltativi', null, 1, 99999);
        const submit = button('Aggiungi', null, false, true);
        submit.type = 'submit';
        form.append(nameLabel, kind, initiativeLabel, hpLabel, submit);
        form.onsubmit = event => {
            event.preventDefault();
            const entry = { name: name.value, role: select.value, initiative: number(initiative),
                hp: hp.value ? { enabled: true, max: number(hp), current: number(hp) } : null };
            void change(state => addParticipants(call(state), [entry]), 'Partecipante aggiunto.');
        };
        return form;
    }

    function bestiary() {
        const panel = section('Bestiario SRD 3.5');
        const [label, search] = field('Cerca in italiano o inglese', { type: 'search', value: query });
        const list = el('div', '', 'combat-bestiary');
        const license = el('a', 'Fonti e licenza');
        license.href = './BESTIARIO-LICENZA.md';
        license.target = '_blank';
        license.rel = 'noopener noreferrer';
        function results() {
            list.replaceChildren();
            for (const creature of searchBestiary(query)) {
                const details = el('details');
                details.append(el('summary', creature.it === creature.en ? creature.it : `${creature.it} · ${creature.en}`));
                const link = el('a', 'Scheda completa SRD');
                link.href = creature.url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                const form = el('form', '', 'combat-fields');
                const [countLabel, count] = inputNumber('Quantità', 1, 1, MAX_PARTICIPANTS);
                count.required = true;
                const [hpLabel, hp] = inputNumber('PF per creatura', creature.hp, 1, 99999);
                const [initLabel, init] = inputNumber('Iniziativa facoltativa', null, -999, 999);
                const submit = button('Inserisci nel combattimento', null);
                submit.type = 'submit';
                form.append(countLabel, hpLabel, initLabel, submit);
                form.onsubmit = event => {
                    event.preventDefault();
                    const amount = number(count);
                    const value = number(hp);
                    const entry = { name: creature.it, role: 'enemy', initiative: number(init),
                        hp: value === null ? null : { enabled: false, max: value, current: value } };
                    void change(state => addParticipants(call(state), [entry], amount), `${amount} creature aggiunte.`)
                        .then(saved => { if (saved) openModule('combat'); });
                };
                details.append(el('p', `PF standard ${creature.hp} · DV ${creature.dice}`), link, form);
                list.append(details);
            }
            if (!list.childElementCount) list.append(el('p', 'Nessun risultato. Usa l’inserimento manuale in Combattimento.', 'muted'));
        }
        search.oninput = () => { query = search.value; results(); };
        panel.append(label, list, license);
        results();
        return panel;
    }

    function hitPoints(row) {
        const details = el('details');
        details.open = expanded.has(row.id);
        details.ontoggle = () => {
            if (details.open) expanded.add(row.id);
            else expanded.delete(row.id);
        };
        const toggle = el('input');
        toggle.type = 'checkbox';
        toggle.checked = row.hp?.enabled === true;
        const toggleLabel = el('label');
        toggleLabel.append(toggle, el('span', ' Gestisci PF'));
        const [maxLabel, max] = inputNumber('PF massimi', row.hp?.max, 1, 99999);
        const [currentLabel, current] = inputNumber('PF attuali', row.hp?.current, -99999, 99999);
        const form = el('form', '', 'combat-fields');
        const save = button('Salva PF', null);
        save.type = 'submit';
        form.onsubmit = event => {
            event.preventDefault();
            void change(state => hpSettings(state, row.id, {
                enabled: toggle.checked, max: number(max), current: number(current),
            }));
        };
        form.append(toggleLabel, maxLabel, currentLabel, save);
        const deltaForm = el('form', '', 'combat-fields');
        const [deltaLabel, delta] = inputNumber('Quantità PF', null, 1, 99999);
        delta.required = true;
        const canAdjust = row.hp?.enabled && row.hp.current !== null;
        for (const [label, cure] of [['Applica danni', false], ['Applica cure', true]]) {
            const apply = button(label, () => {
                if (delta.reportValidity()) void change(state => changeHp(state, row.id, number(delta), cure));
            }, !canAdjust);
            deltaForm.append(apply);
        }
        deltaForm.prepend(deltaLabel);
        deltaForm.onsubmit = event => event.preventDefault();
        details.append(el('summary', 'PF'), form, deltaForm);
        return details;
    }

    function tracker() {
        let state;
        try { state = store.read().state; }
        catch { return section('Combattimento', el('p', 'Archivio locale del combattimento non leggibile.')); }
        const info = el('p', notice, 'work-notice');
        info.setAttribute('role', 'status');
        const shared = el('p', '', 'muted');
        shared.id = 'combat-sync';
        const actions = el('div', '', 'combat-actions');
        const panel = section('Combattimento', info, shared, actions);
        if (!state) actions.append(button('CHIAMA COMBATTIMENTO', () => change(call), false, true));
        else {
            const current = state.order.find(row => row.id === state.current);
            const next = nextTurn(state);
            if (state.round) {
                const heading = el('div', '', 'combat-current');
                heading.append(el('strong', 'Round ' + state.round),
                    el('strong', 'Turno · ' + (current?.excluded ? 'partecipante escluso' : current?.name ?? '—')),
                    el('span', 'Prossimo · ' + (next?.name ?? '—'), 'muted'));
                panel.insertBefore(heading, actions);
                actions.append(button('Turno successivo', () => change(advance), !next, true),
                    button('Correggi ultimo turno', () => change(correct), !state.undo));
            } else {
                actions.append(button('Avvia combattimento', () => change(start), !state.order.some(row => !row.excluded), true));
            }
            actions.append(button('TERMINA COMBATTIMENTO', () => {
                if (confirm('Terminare il combattimento corrente?')) {
                    expanded.clear();
                    void change(() => null, 'Combattimento terminato in questo browser.');
                }
            }));
        }
        actions.append(button('Bestiario', () => { bestiaryOpen = !bestiaryOpen; repaint(); }),
            button('Riprova sincronizzazione Player', sync));
        const layout = el('div', '', 'combat-layout');
        layout.append(panel);
        if (state) {
            const roster = section('Ordine delle iniziative');
            roster.append(button(showHp ? 'Nascondi PF' : 'Mostra PF', () => { showHp = !showHp; repaint(); }));
            const list = el('ol', '', 'combat-roster');
            state.order.forEach((row, index) => {
                const item = el('li', '', 'combat-entry');
                if (row.id === state.current) item.setAttribute('aria-current', 'step');
                const title = el('strong', row.name);
                const description = el('span', roles[row.role] + (row.excluded ? ' · Escluso' :
                    state.spent.includes(row.id) ? ' · Turno concluso' : ''), 'muted');
                const [initLabel, init] = inputNumber(`Iniziativa · ${row.name}`, row.initiative, -999, 999);
                init.onchange = () => {
                    if (init.reportValidity()) void change(value => setInitiative(value, row.id, number(init)));
                };
                const order = el('div', '', 'combat-actions');
                for (const [label, delta] of [['Sposta su', -1], ['Sposta giù', 1]]) {
                    const neighbor = state.order[index + delta];
                    order.append(button(label, () => change(value => move(value, row.id, delta)),
                        !neighbor || (!state.round && neighbor.initiative !== row.initiative)));
                }
                order.append(button(row.excluded ? 'Reinserisci' : 'Escludi', () => change(value => exclude(value, row.id, !row.excluded))));
                if (state.round) order.append(button('Salta turno', () => change(value => skip(value, row.id)),
                    row.excluded || state.spent.includes(row.id)));
                if (row.role !== 'pg') order.append(button('Duplica', () => change(value => duplicate(value, row.id))));
                item.append(title, description, initLabel, order);
                if (showHp && row.hp?.enabled) item.append(el('span',
                    `PF ${row.hp.current ?? '—'} / ${row.hp.max ?? '—'}`, 'combat-hp'));
                if (row.role !== 'pg') item.append(hitPoints(row));
                list.append(item);
            });
            roster.append(list);
            layout.append(roster);
        }
        const add = el('details');
        add.append(el('summary', 'Aggiungi partecipante'), participantForm());
        panel.append(add);
        if (bestiaryOpen) layout.append(bestiary());
        return layout;
    }

    function repaint() {
        const target = document.getElementById('combat-module');
        if (!target) return;
        target.replaceChildren(target.dataset.view === 'bestiary' ? bestiary() : tracker());
        status();
    }

    store.watch(() => { repaint(); sync(); });
    return { connect, sync, repaint };
}
