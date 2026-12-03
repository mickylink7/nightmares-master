const nodes = [
    { id: 'alabastra', name: 'Alabastra' },
    { id: 'crestwood', name: 'Crestwood' },
    { id: 'meridien', name: 'Meridien' },
    { id: 'torre-della-veglia', name: 'Torre della Veglia' },
    { id: 'sacra-delle-origini', name: 'Sacra delle Origini' },
    { id: 'passo-del-colle-reciso', name: 'Passo del Colle Reciso' },
    { id: 'isola-della-deriva', name: 'Isola della Deriva' },
    { id: 'conca-di-darsen', name: 'Conca di Darsen' },
    { id: 'vhalmere', name: 'Vhalmere' },
    { id: 'ponte-di-kelm', name: 'Ponte di Kelm' },
    { id: 'posta-di-orsen', name: 'Posta di Orsen' },
    { id: 'stazione-ovest', name: 'Stazione Ovest' },
    { id: 'stazione-centrale', name: 'Stazione Centrale' },
    { id: 'stazione-est', name: 'Stazione Est' },
];

// Each connection can be used in both directions.
const connections = [
    { from: 'crestwood', to: 'vhalmere', distanceKm: 22, type: 'land' },
    { from: 'vhalmere', to: 'ponte-di-kelm', distanceKm: 14, type: 'land' },
    { from: 'ponte-di-kelm', to: 'posta-di-orsen', distanceKm: 12, type: 'land' },
    { from: 'posta-di-orsen', to: 'conca-di-darsen', distanceKm: 12, type: 'land' },
    { from: 'crestwood', to: 'stazione-ovest', distanceKm: 345, type: 'land' },
    { from: 'stazione-ovest', to: 'stazione-centrale', distanceKm: 40, type: 'monorail', movementMinutes: 150 },
    { from: 'stazione-centrale', to: 'stazione-est', distanceKm: 40, type: 'monorail', movementMinutes: 150 },
    { from: 'stazione-est', to: 'alabastra', distanceKm: 275, type: 'land' },
    { from: 'crestwood', to: 'passo-del-colle-reciso', distanceKm: 210, type: 'land' },
    { from: 'passo-del-colle-reciso', to: 'sacra-delle-origini', distanceKm: 40, type: 'land' },
    { from: 'passo-del-colle-reciso', to: 'torre-della-veglia', distanceKm: 40, type: 'land' },
    { from: 'sacra-delle-origini', to: 'meridien', distanceKm: 350, type: 'restricted-land' },
    { from: 'torre-della-veglia', to: 'meridien', distanceKm: 350, type: 'restricted-land' },
    { from: 'alabastra', to: 'isola-della-deriva', distanceKm: 500, type: 'land' },
];

export const travelDataset = Object.freeze({
    version: '1.0',
    nodes: Object.freeze(nodes.map(Object.freeze)),
    connections: Object.freeze(connections.map(Object.freeze)),
    landRatesKmPerDay: Object.freeze({ walking: 30, horse: 50, cart: 25, caravan: 20 }),
    monorailStop: Object.freeze({ nodeId: 'stazione-centrale', minutes: 60 }),
});
