export const damageSources = {
    melee: ['strength'],
    ranged: ['dexterity'],
    spellSave: ['spellDc'],
    spellNoSave: ['spellLevel', 'castingModifier'],
    effect: ['effectDc'],
};

const baseDcFor = {
    melee: ({ strength }) => 15 + strength,
    ranged: ({ dexterity }) => 15 + dexterity,
    spellSave: ({ spellDc }) => spellDc,
    spellNoSave: ({ spellLevel, castingModifier }) => 10 + spellLevel + castingModifier,
    effect: ({ effectDc }) => effectDc,
};

const minimums = { maxHp: 1, damage: 0, spellLevel: 0 };

function validNumber(key, value) {
    return Object.hasOwn(minimums, key)
        ? Number.isInteger(value) && value >= minimums[key]
        : Number.isFinite(value);
}

export function calculateTrauma({
    maxHp, damage, source, critical = false, immuneToCritical = false,
    nonlethal = false, explicitRisk = false, ...modifiers
} = {}) {
    const errors = {};
    if (!validNumber('maxHp', maxHp)) errors.maxHp = true;
    if (!validNumber('damage', damage)) errors.damage = true;

    const threshold = errors.maxHp ? null : Math.max(10, Math.ceil(maxHp / 2));
    const effectiveDamage = errors.damage ? null : damage;
    const validDamage = threshold !== null && effectiveDamage !== null;
    const fromCritical = validDamage && critical && !immuneToCritical && !nonlethal && damage > 0;
    const fromThreshold = validDamage && !nonlethal && damage >= threshold;
    const bonus = fromCritical && fromThreshold ? 2 : 0;
    const reasons = [];
    if (fromCritical) reasons.push('critical');
    if (fromThreshold) reasons.push('threshold');
    if (validDamage && explicitRisk) reasons.push('explicit');
    const requiresSave = validDamage ? reasons.length > 0 : null;

    let baseDc = null;
    if (!Object.hasOwn(damageSources, source)) {
        errors.source = true;
    } else {
        const fields = damageSources[source];
        for (const key of fields) {
            // A CD is needed to resolve a save. Missing fields are optional when there is no save.
            if (modifiers[key] === undefined && requiresSave !== true) continue;
            if (!validNumber(key, modifiers[key])) errors[key] = true;
        }
        if (fields.every(key => !errors[key] && modifiers[key] !== undefined)) {
            const computed = baseDcFor[source](modifiers);
            if (Number.isFinite(computed)) baseDc = computed;
            else errors.source = true;
        }
    }

    return {
        threshold, effectiveDamage, requiresSave, reasons, baseDc, bonus,
        finalDc: requiresSave && baseDc !== null ? baseDc + bonus : null,
        errors,
    };
}