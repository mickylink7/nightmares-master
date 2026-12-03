import assert from 'node:assert/strict';
import test from 'node:test';
import { travelDataset } from '../../alpha-050-rules-rc/js/travel-data.mjs';
import { calculateRoute } from '../../alpha-050-rules-rc/js/travel-domain.mjs';

const meridien = 'meridien';
const sacra = 'sacra-delle-origini';
const torre = 'torre-della-veglia';
const passo = 'passo-del-colle-reciso';
const west = 'stazione-ovest';
const central = 'stazione-centrale';
const east = 'stazione-est';
const accesses = [sacra, torre];

const expectedNames = {
    alabastra: 'Alabastra',
    crestwood: 'Crestwood',
    meridien: 'Meridien',
    [torre]: 'Torre della Veglia',
    [sacra]: 'Sacra delle Origini',
    [passo]: 'Passo del Colle Reciso',
    'isola-della-deriva': 'Isola della Deriva',
    'conca-di-darsen': 'Conca di Darsen',
    vhalmere: 'Vhalmere',
    'ponte-di-kelm': 'Ponte di Kelm',
    'posta-di-orsen': 'Posta di Orsen',
    [west]: 'Stazione Ovest',
    [central]: 'Stazione Centrale',
    [east]: 'Stazione Est',
};
const expectedConnections = [
    ['crestwood', 'vhalmere', 22, 'land'],
    ['vhalmere', 'ponte-di-kelm', 14, 'land'],
    ['ponte-di-kelm', 'posta-di-orsen', 12, 'land'],
    ['posta-di-orsen', 'conca-di-darsen', 12, 'land'],
    ['crestwood', west, 345, 'land'],
    [west, central, 40, 'monorail', 150],
    [central, east, 40, 'monorail', 150],
    [east, 'alabastra', 275, 'land'],
    ['crestwood', passo, 210, 'land'],
    [passo, sacra, 40, 'land'],
    [passo, torre, 40, 'land'],
    [sacra, meridien, 350, 'restricted-land'],
    [torre, meridien, 350, 'restricted-land'],
    ['alabastra', 'isola-della-deriva', 500, 'land'],
];

function route(origin, destination, options) {
    const result = calculateRoute({ origin, destination, ...options });
    assert.equal(result.ok, true, [origin, destination, result.code].join(' / '));
    return result;
}

test('dataset v1.0 contains exactly the approved nodes and undirected connections', () => {
    const key = ([a, b, ...details]) => JSON.stringify([[a, b].sort(), ...details]);
    assert.equal(travelDataset.version, '1.0');
    assert.equal(travelDataset.nodes.length, 14);
    assert.deepEqual(Object.fromEntries(travelDataset.nodes.map(({ id, name }) => [id, name])), expectedNames);
    assert.deepEqual(
        travelDataset.connections.map(({ from, to, distanceKm, type, movementMinutes }) => (
            key(movementMinutes === undefined
                ? [from, to, distanceKm, type]
                : [from, to, distanceKm, type, movementMinutes])
        )).sort(),
        expectedConnections.map(key).sort(),
    );
    assert.deepEqual(travelDataset.monorailStop, { nodeId: central, minutes: 60 });
});

test('qualifies the 16 reference itineraries in both directions', () => {
    const references = [
        ['crestwood', 'conca-di-darsen', 60, 0],
        ['crestwood', passo, 210, 0],
        ['crestwood', sacra, 250, 0],
        ['crestwood', torre, 250, 0],
        ['crestwood', meridien, 600, 0],
        ['crestwood', 'alabastra', 700, 360],
        ['conca-di-darsen', 'alabastra', 760, 360],
        ['conca-di-darsen', torre, 310, 0],
        ['conca-di-darsen', meridien, 660, 0],
        [sacra, torre, 80, 0],
        ['alabastra', torre, 950, 360],
        ['alabastra', sacra, 950, 360],
        ['alabastra', meridien, 1300, 360],
        ['alabastra', 'isola-della-deriva', 500, 0],
        ['crestwood', 'isola-della-deriva', 1200, 360],
        [meridien, 'isola-della-deriva', 1800, 360],
    ];
    for (const [first, second, distanceKm, minutes] of references) {
        for (const [origin, destination] of [[first, second], [second, first]]) {
            const options = origin === meridien ? { previousMeridienAccess: sacra } : {};
            const result = route(origin, destination, options);
            assert.deepEqual([result.totalDistanceKm, result.monorailMinutes], [distanceKm, minutes],
                result.itinerary.join(' -> '));
        }
    }
});

test('qualifies all 91 unordered pairs in both directions and under each Meridien access', () => {
    const locations = Object.keys(expectedNames);
    const ordinary = locations.filter(node => node !== meridien);
    const links = new Map(ordinary.map(from => [from, new Map(ordinary.map(to => [
        to, from === to ? 0 : Infinity,
    ]))]));
    const directed = new Map();
    for (const [a, b, km, type, minutes = 0] of expectedConnections) {
        directed.set(a + '/' + b, [km, type, minutes]);
        directed.set(b + '/' + a, [km, type, minutes]);
        if (type !== 'restricted-land') {
            links.get(a).set(b, km);
            links.get(b).set(a, km);
        }
    }
    for (const through of ordinary) {
        for (const from of ordinary) {
            for (const to of ordinary) {
                links.get(from).set(to, Math.min(links.get(from).get(to),
                    links.get(from).get(through) + links.get(through).get(to)));
            }
        }
    }

    function checkPath(result, from, to, expectedKm) {
        const { itinerary, segments } = result;
        assert.equal(itinerary[0], from);
        assert.equal(itinerary.at(-1), to);
        assert.ok(!itinerary.slice(1, -1).includes(meridien));
        assert.deepEqual(segments.map(segment => segment.to), itinerary.slice(1));
        assert.deepEqual(segments.map(segment => segment.from), itinerary.slice(0, -1));
        for (const segment of segments) {
            assert.deepEqual([segment.distanceKm, segment.type, segment.monorailMovementMinutes],
                directed.get(segment.from + '/' + segment.to));
        }
        assert.equal(segments.reduce((sum, segment) => sum + segment.distanceKm, 0), expectedKm);
        assert.equal(result.totalDistanceKm, expectedKm);
    }

    let pairs = 0;
    for (const [index, first] of locations.entries()) {
        for (const second of locations.slice(index + 1)) {
            pairs += 1;
            if (first === meridien || second === meridien) {
                const other = first === meridien ? second : first;
                for (const access of accesses) {
                    const expectedKm = 350 + links.get(other).get(access);
                    const outward = route(meridien, other, { previousMeridienAccess: access });
                    const inward = route(other, meridien, { waypoints: [access] });
                    checkPath(outward, meridien, other, expectedKm);
                    checkPath(inward, other, meridien, expectedKm);
                    assert.deepEqual(outward.itinerary, inward.itinerary.toReversed());
                    assert.equal(outward.itinerary[1], access);
                }
            } else {
                const expectedKm = links.get(first).get(second);
                const outward = route(first, second);
                const inward = route(second, first);
                checkPath(outward, first, second, expectedKm);
                checkPath(inward, second, first, expectedKm);
                assert.deepEqual(outward.itinerary, inward.itinerary.toReversed());
            }
        }
    }
    assert.equal(pairs, 91);
});

test('rates apply to land distance only, with full-precision aggregate travel days', () => {
    for (const [mode, days, mixedDays] of [
        ['walking', 2, 620 / 30],
        ['horse', 1.2, 12.4],
        ['cart', 2.4, 24.8],
        ['caravan', 3, 31],
        ['custom', 1.5, 15.5],
    ]) {
        const options = mode === 'custom' ? { mode, customKmPerDay: 40 } : { mode };
        const land = route('crestwood', 'conca-di-darsen', options);
        assert.deepEqual([land.landTravelDays, land.monorailMinutes], [days, 0]);
        const mixed = route('crestwood', 'alabastra', options);
        assert.deepEqual(
            [mixed.totalDistanceKm, mixed.landDistanceKm, mixed.monorailDistanceKm, mixed.landTravelDays,
                mixed.monorailMinutes],
            [700, 620, 80, mixedDays, 360],
        );
        const speed = 60 / days;
        for (const segment of mixed.segments) {
            assert.equal(segment.landTravelDays, segment.type === 'monorail' ? 0 : segment.distanceKm / speed);
        }
    }
    assert.equal(route('crestwood', 'conca-di-darsen').landTravelDays, 2);
});

test('the monorail stop counts once per full crossing, including across manual waypoints', () => {
    for (const [from, to] of [[west, east], [east, west]]) {
        const crossing = route(from, to, { waypoints: [central], mode: 'custom', customKmPerDay: 0.5 });
        assert.deepEqual([crossing.totalDistanceKm, crossing.monorailMinutes, crossing.landTravelDays],
            [80, 360, 0]);
        assert.deepEqual(crossing.segments.map(segment => [segment.monorailMovementMinutes,
            segment.technicalStopMinutes, segment.monorailMinutes]), [[150, 0, 150], [150, 60, 210]]);
        const returnTrip = route(from, from, { waypoints: [to] });
        assert.equal(returnTrip.monorailMinutes, 720);
        const turnAtCentral = route(from, from, { waypoints: [central] });
        assert.equal(turnAtCentral.monorailMinutes, 300);
    }
    for (const [from, to] of [[west, central], [central, west], [east, central], [central, east]]) {
        const partial = route(from, to);
        assert.deepEqual([partial.totalDistanceKm, partial.monorailMinutes, partial.segments[0].technicalStopMinutes],
            [40, 150, 0]);
    }
});

test('Meridien is terminal and equal distances have a stable automatic tie break', () => {
    assert.deepEqual(route(sacra, torre).itinerary, [sacra, passo, torre]);
    assert.deepEqual(route('crestwood', meridien).itinerary, ['crestwood', passo, sacra, meridien]);
    assert.deepEqual(route('crestwood', meridien, { waypoints: [torre] }).itinerary,
        ['crestwood', passo, torre, meridien]);
    assert.deepEqual(route('isola-della-deriva', meridien).itinerary.slice(-2), [sacra, meridien]);
});

test('manual stop at Meridien requires an explicit return through the same access', () => {
    for (const [entry, exit] of [[sacra, torre], [torre, sacra]]) {
        const rejected = calculateRoute({ origin: 'crestwood', destination: exit, waypoints: [entry, meridien] });
        assert.deepEqual(rejected, { ok: false, code: 'MERIDIEN_RETURN_REQUIRED' });
        const returned = route('crestwood', entry, { waypoints: [entry, meridien] });
        assert.deepEqual(returned.itinerary, ['crestwood', passo, entry, meridien, entry]);
        assert.equal(returned.totalDistanceKm, 950);
        const continued = route('crestwood', exit, { waypoints: [meridien, entry] });
        assert.deepEqual(continued.itinerary, ['crestwood', passo, entry, meridien, entry, passo, exit]);
    }
    assert.deepEqual(calculateRoute({ origin: sacra, destination: 'alabastra', waypoints: [meridien] }),
        { ok: false, code: 'MERIDIEN_RETURN_REQUIRED' });
});

test('Meridien as origin requires the previous access or returns both conditional results', () => {
    const input = { origin: meridien, destination: 'isola-della-deriva' };
    const conditional = calculateRoute(input);
    assert.equal(conditional.code, 'MERIDIEN_ACCESS_REQUIRED');
    assert.equal(conditional.ok, false);
    assert.deepEqual(conditional.alternatives.map(option => option.previousMeridienAccess), accesses);
    for (const { previousMeridienAccess, result } of conditional.alternatives) {
        assert.equal(result.itinerary[1], previousMeridienAccess);
        assert.deepEqual(result, calculateRoute({ ...input, previousMeridienAccess }));
    }
    assert.deepEqual(route(meridien, torre, { previousMeridienAccess: sacra }).itinerary,
        [meridien, sacra, passo, torre]);
});

test('same endpoints return zero unless an intermediate stop requires travel', () => {
    for (const origin of ['crestwood', meridien]) {
        assert.deepEqual(route(origin, origin, { waypoints: [origin] }), {
            ok: true, itinerary: [origin], segments: [], totalDistanceKm: 0, landDistanceKm: 0,
            monorailDistanceKm: 0, landTravelDays: 0, monorailMinutes: 0,
        });
    }
    assert.equal(route('crestwood', 'crestwood', { waypoints: ['conca-di-darsen'] }).totalDistanceKm, 120);
});

test('invalid inputs return explicit errors, including unrepresentable durations', () => {
    const input = { origin: 'crestwood', destination: 'conca-di-darsen' };
    for (const invalid of [undefined, null, [], { ...input, waypoints: null }]) {
        assert.deepEqual(calculateRoute(invalid), { ok: false, code: 'INVALID_REQUEST' });
    }
    for (const invalid of [
        { ...input, origin: 'constructor' },
        { ...input, destination: 'dromo' },
        { ...input, waypoints: ['ponte-delle-origini'] },
        { ...input, waypoints: new Array(1) },
    ]) {
        assert.deepEqual(calculateRoute(invalid), { ok: false, code: 'UNKNOWN_LOCATION' });
    }
    for (const invalid of [undefined, null, '40', 0, -1, Infinity, NaN, Number.MIN_VALUE]) {
        const code = invalid === Number.MIN_VALUE ? 'DURATION_OUT_OF_RANGE' : 'INVALID_TRAVEL_RATE';
        assert.deepEqual(calculateRoute({ ...input, mode: 'custom', customKmPerDay: invalid }), { ok: false, code });
    }
    for (const mode of ['unlisted', null, { toString: null }]) {
        assert.deepEqual(calculateRoute({ ...input, mode }), { ok: false, code: 'INVALID_TRAVEL_RATE' });
    }
    assert.deepEqual(calculateRoute({ ...input, previousMeridienAccess: 'alabastra' }),
        { ok: false, code: 'INVALID_MERIDIEN_ACCESS' });
});

test('calculations leave input, dataset, and later simulations independent of results', () => {
    const request = Object.freeze({ origin: 'crestwood', destination: 'alabastra',
        waypoints: Object.freeze([central]), mode: 'custom', customKmPerDay: 40 });
    const first = calculateRoute(request);
    const second = calculateRoute(request);
    assert.deepEqual(first, second);
    first.segments[0].distanceKm = 0;
    first.itinerary.length = 0;
    assert.deepEqual(calculateRoute(request), second);
    assert.equal(travelDataset.connections.find(connection =>
        connection.from === 'crestwood' && connection.to === west).distanceKm, 345);
});
