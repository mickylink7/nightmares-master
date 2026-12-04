import { nameData } from './name-data.mjs';

export const races = Object.freeze(Object.keys(nameData));
export const sexes = Object.freeze(['male', 'female']);
export const ages = Object.freeze(['child', 'young', 'adult', 'elder']);

export function generateNames(filters, random = Math.random) {
    const { race, sex, age, includeSurname } = filters ?? {};
    if (!races.includes(race) || ![...sexes, 'random'].includes(sex) ||
        ![...ages, 'random'].includes(age) || typeof includeSurname !== 'boolean') {
        throw new RangeError('Seleziona filtri validi per generare i nomi.');
    }

    const { stems, endings, surnames } = nameData[race];
    const candidates = new Map();
    for (const selectedSex of sex === 'random' ? sexes : [sex]) {
        for (const selectedAge of age === 'random' ? ages : [age]) {
            for (const stem of stems[selectedSex]) {
                for (const ending of endings[selectedAge]) {
                    const givenName = stem + ending;
                    candidates.set(givenName, { givenName, race, sex: selectedSex, age: selectedAge });
                }
            }
        }
    }

    const available = [...candidates.values()];
    return Array.from({ length: 5 }, () => {
        const [name] = available.splice(Math.floor(random() * available.length), 1);
        const surname = includeSurname ? surnames[Math.floor(random() * surnames.length)] : null;
        return { ...name, surname, displayName: surname ? name.givenName + ' ' + surname : name.givenName };
    });
}