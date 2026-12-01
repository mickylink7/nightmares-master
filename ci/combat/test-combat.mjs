import assert from 'node:assert/strict';
import test from 'node:test';
import { addParticipants, advance, changeHp, correct, duplicate, exclude, hpSettings, MAX_PARTICIPANTS,
    move, nextTurn, prepareCombat, projection, setInitiative, skip, start } from '../../alpha-040-combat-rc/js/combat-domain.mjs';
import { BESTIARY, searchBestiary } from '../../alpha-040-combat-rc/js/bestiary.mjs';
import { DEPLOYMENT, assertFirebaseConfig, resolveDeployment } from '../../player-040-combat-rc/deployment.mjs';

const enemy = (name, initiative, hp = null) => ({ name, initiative, role: 'enemy', hp });
const initial = () => addParticipants(prepareCombat([{ pg: 'first', name: 'PG uno' }]),
    [enemy('Uno', 20), enemy('Due', 12), enemy('Tre', 12)]);
const order = state => state.order.map(row => row.name);
const current = state => state.order.find(row => row.id === state.current).name;

test('decrescente con iniziative negative o mancanti e parità risolvibili', () => {
    let state = initial();
    assert.deepEqual(order(state), ['Uno', 'Due', 'Tre', 'PG uno']);
    const tre = state.order[2].id;
    assert.equal(move(state, tre, -1).order[1].id, tre);
    assert.deepEqual(order(move(state, tre, 1)), order(state));
    state = setInitiative(state, state.order[3].id, -5);
    assert.equal(state.order[3].initiative, -5);
    assert.throws(() => setInitiative(state, tre, 1.1));
});

test('comandi espliciti muovono turni, round e correzione di un passo', () => {
    let state = start(initial());
    assert.equal(current(state), 'Uno');
    assert.equal(nextTurn(state).name, 'Due');
    for (let i = 0; i < state.order.length; i++) state = advance(state);
    assert.equal(state.round, 2);
    assert.equal(current(state), 'Uno');
    state = correct(state);
    assert.equal(state.round, 1);
    assert.equal(current(state), 'PG uno');
});

test('riordino e rinforzi rispettano il turno corrente e quelli già conclusi', () => {
    let state = advance(start(initial()));
    const done = state.order[0].id;
    state = move(state, state.order[2].id, -1);
    state = addParticipants(state, [enemy('Rinforzo', 99)]);
    assert.equal(current(state), 'Due');
    assert.equal(nextTurn(state).name, 'Rinforzo');
    state = advance(state);
    assert.equal(nextTurn(state).name, 'Tre');
    assert(state.spent.includes(done));
    assert.equal(state.round, 1);
});

test('esclusione e reinserimento mantengono il round e il registro dei turni', () => {
    let state = start(initial());
    const excluded = state.current;
    state = exclude(state, excluded, true);
    assert.equal(state.current, excluded);
    state = advance(state);
    state = exclude(state, excluded, false);
    assert.equal(state.round, 1);
    assert.equal(nextTurn(state).name, 'Tre');
    assert(state.spent.includes(excluded));
});

test('salto manuale di un altro turno e correzione', () => {
    let state = start(initial());
    const due = state.order[1].id;
    state = skip(state, due);
    assert.equal(nextTurn(state).name, 'Tre');
    assert.equal(current(state), 'Uno');
    state = correct(state);
    assert.equal(nextTurn(state).name, 'Due');
});

test('catalogo bilingue, PF standard e istanze indipendenti', () => {
    const [wolf] = searchBestiary('LUPO wolf');
    assert.equal(wolf.hp, 13);
    const set = { enabled: true, max: 22, current: 22 };
    let state = addParticipants(prepareCombat([]), [enemy(wolf.it, null, set)], 2);
    state = duplicate(state, state.order[0].id);
    assert.equal(new Set(state.order.map(row => row.id)).size, 3);
    const edit = state.order[0].id;
    state = changeHp(state, edit, 24, false);
    assert.equal(state.order[0].hp.current, -2);
    assert.equal(state.order[1].hp.current, 22);
    assert.equal(state.order[2].hp.current, 22);
    assert.equal(BESTIARY.find(row => row.en === 'Wolf').hp, 13);
});

test('PF disabilitati, non impostati o negativi non cambiano l’ordine', () => {
    let state = start(initial());
    const id = state.current;
    state = hpSettings(state, id, { enabled: true, max: null, current: null });
    assert.equal(state.order[0].hp.current, null);
    assert.throws(() => changeHp(state, id, 1, false));
    state = hpSettings(state, id, { enabled: true, max: 13, current: -2 });
    state = changeHp(state, id, 1, true);
    state = hpSettings(state, id, { ...state.order[0].hp, enabled: false });
    assert.equal(state.order[0].hp.current, -1);
    assert.equal(state.round, 1);
    assert.equal(current(state), 'Uno');
});

test('proiezione per account senza roster o PF e rimozione incondizionata con scontro nullo', () => {
    const campaign = { bindings: { a: 'first', b: 'inactive', c: 'invalid' },
        owners: { first: 'a', inactive: 'b' }, players: { first: { active: true }, inactive: { active: false } } };
    const state = start(prepareCombat([{ pg: 'first', name: 'PG uno' }]));
    assert.deepEqual(projection(state, campaign), { a: { round: 1, ownTurn: true } });
    assert.deepEqual(projection(null, campaign), {});
});

test('due giri di 200 partecipanti senza salti o duplicati', () => {
    let state = addParticipants(prepareCombat([]), [enemy('Gruppo sintetico', 0)], MAX_PARTICIPANTS);
    assert.throws(() => addParticipants(state, [enemy('Oltre', 0)]));
    state = start(state);
    for (const round of [1, 2]) {
        const acted = new Set();
        for (let index = 0; index < MAX_PARTICIPANTS; index++) {
            assert.equal(state.round, round);
            assert(!acted.has(state.current));
            acted.add(state.current);
            state = advance(state);
        }
        assert.equal(acted.size, MAX_PARTICIPANTS);
    }
});

test('profilo produzione esatto con rifiuto dell’altro origin, della query e del database', () => {
    for (const [role, folder] of [['master', 'alpha-040-combat-rc'], ['player', 'player-040-combat-rc']]) {
        const path = '/nightmares-master/' + folder + '/';
        const live = DEPLOYMENT.origin + path;
        assert.equal(resolveDeployment(new URL(live), role), 'campaign');
        assert.equal(resolveDeployment(new URL(live + 'index.html'), role), 'campaign');
        for (const uri of [live + '?preview=1', live + '#x', live + 'other.html',
            'https://nightmares-06d3-m0051-stage.web.app' + path,
            DEPLOYMENT.origin + '/wrong/' + folder + '/']) {
            assert.equal(resolveDeployment(new URL(uri), role), 'blocked');
        }
        assert.equal(resolveDeployment(new URL('http://127.0.0.1' + path + '?preview=1'), role), 'preview');
    }
    assert.doesNotThrow(() => assertFirebaseConfig(DEPLOYMENT));
    assert.throws(() => assertFirebaseConfig({ ...DEPLOYMENT, databaseURL: 'https://fixture.invalid' }));
});

test('catalogo SRD 3.5 riproducibile con 120 varianti per eta dei draghi', () => {
    assert.equal(BESTIARY.length, 565);
    assert.equal(new Set(BESTIARY.map(record => record.id)).size, BESTIARY.length);
    assert(BESTIARY.every(({ en, hp, dice, cr, url }) => en && en.length <= 80 && hp > 0 && dice && cr &&
        url.startsWith('https://github.com/olimot/srd-v3.5-md/blob/c7f30a0ce11a579f75456746f278a4c75f67b4c1/')));
    const dragons = BESTIARY.filter(record => record.en.includes('Dragon \u2014'));
    assert.equal(dragons.length, 120);
    const black = searchBestiary('Black Dragon great wyrm');
    assert.equal(black.length, 1);
    assert.equal(black[0].cr, '22');
    assert.equal(black[0].hp, 536);
});
