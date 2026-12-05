export const identities = Object.freeze({
    'fixture-a4': 'RitualSyntheticAccount4',
    'fixture-b9': 'RitualSyntheticAccount9',
    'fixture-c12': 'RitualSyntheticAccount12',
    'fixture-d21': 'RitualSyntheticAccount21',
});

export const session = {
    id: 'fixture-session-37', state: 'active',
    owners: identities,
    bindings: Object.fromEntries(Object.entries(identities).map(([pg, uid]) => [uid, pg])),
    attendance: Object.fromEntries(Object.keys(identities).map(pg => [pg, true])),
    players: Object.fromEntries(Object.keys(identities).map(pg => [pg, { active: true }])),
};

export const terms = {
    spell: 'Fenomeno sintetico 42', level: 2, slot: 7, celebrant: 'fixture-a4',
    assistants: [{ pg: 'fixture-b9', share: 2 }, { pg: 'fixture-c12', share: 1 }],
};

export const preparation = {
    preparedMinutes: 13, allPresentAndQualified: true, spellAccessible: true,
    conditionsAdequate: true, uninterrupted: true,
};
