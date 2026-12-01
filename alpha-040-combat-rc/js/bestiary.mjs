// Open Game Content, see ../BESTIARIO-LICENZA.md.
const BASE = 'https://www.d20srd.org/srd/monsters/';
export const BESTIARY = Object.freeze([
    ['Bugbear', 'Bugbear', 16, '3d8+3', 'bugbear'],
    ['Ghoul', 'Ghoul', 13, '2d12', 'ghoul'],
    ['Gnoll', 'Gnoll', 11, '2d8+2', 'gnoll'],
    ['Goblin', 'Goblin', 5, '1d8+1', 'goblin'],
    ['Hobgoblin', 'Hobgoblin', 6, '1d8+2', 'hobgoblin'],
    ['Kobold', 'Coboldo', 4, '1d8', 'kobold'],
    ['Wolf', 'Lupo', 13, '2d8+4', 'wolf'],
    ['Ogre', 'Ogre', 29, '4d8+11', 'ogre'],
    ['Orc', 'Orco', 5, '1d8+1', 'orc'],
    ['Dire Rat', 'Ratto crudele', 5, '1d8+1', 'direRat'],
    ['Human Warrior Skeleton', 'Scheletro umano guerriero', 6, '1d12', 'skeleton'],
    ['Troll', 'Troll', 63, '6d8+36', 'troll'],
    ['Human Commoner Zombie', 'Zombie umano comune', 16, '2d12+3', 'zombie'],
].map(([en, it, hp, dice, slug]) => Object.freeze({ en, it, hp, dice, url: BASE + slug + '.htm' })));

function normalize(value) {
    return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

export function searchBestiary(query) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return BESTIARY.filter(record => words.every(word => normalize(record.en + ' ' + record.it).includes(word)));
}
