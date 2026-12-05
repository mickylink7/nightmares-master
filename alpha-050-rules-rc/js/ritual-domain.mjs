const ritualSeats = ['celebrant', 'assistant1', 'assistant2'];

const validId = (id, max) => typeof id === 'string' && id.length <= max &&
    /^[A-Za-z0-9_-]+$/.test(id) && !/^\d+$/.test(id) &&
    !['constructor', 'prototype', '__proto__'].includes(id);

function requireRitual(condition, code) {
    if (!condition) throw Error(code);
}

function requireSession(session, id = session?.id) {
    requireRitual(session?.state === 'active' && session.id === id && validId(id, 80), 'RITUAL_SESSION');
}

function requireOpen(ritual, session, revision) {
    requireRitual(ritual?.phase === 'open', 'RITUAL_PHASE');
    requireSession(session, ritual.sessionId);
    requireRitual(ritual.revision === revision, 'RITUAL_REVISION');
}

function participant(session, pg, share) {
    requireRitual(validId(pg, 80), 'RITUAL_PARTICIPANT');
    const uid = session.owners?.[pg];
    requireRitual(validId(uid, 128) && !uid.startsWith('local-test-') && session.bindings?.[uid] === pg &&
        session.players?.[pg]?.active === true && session.attendance?.[pg] === true, 'RITUAL_PARTICIPANT');
    requireRitual(Number.isInteger(share) && share > 0, 'RITUAL_SHARE');
    return { pg, uid, share };
}

const spellLevel = level => Number.isInteger(level) && level >= 0 && level <= 9;

// Master commands consume the current authenticated campaign snapshot.
export function configureRitual(previous, session, expectedRevision, terms) {
    if (previous) requireOpen(previous, session, expectedRevision);
    else {
        requireSession(session);
        requireRitual(expectedRevision === 0, 'RITUAL_REVISION');
    }

    const { spell, level, slot, celebrant, assistants = [] } = terms;
    requireRitual(typeof spell === 'string' && spell === spell.trim() &&
        spell.length >= 1 && spell.length <= 120 && !/[\r\n\t]/.test(spell) &&
        spellLevel(level) && spellLevel(slot), 'RITUAL_SPELL');
    requireRitual(Array.isArray(assistants) && assistants.length <= 2, 'RITUAL_PARTICIPANTS');

    const helpers = assistants.map(({ pg, share }) => participant(session, pg, share));
    const total = Math.max(1, slot);
    const lead = participant(session, celebrant, total - helpers.reduce((sum, seat) => sum + seat.share, 0));
    const seats = [lead, ...helpers];
    requireRitual(new Set(seats.map(seat => seat.pg)).size === seats.length, 'RITUAL_PARTICIPANTS');

    const participants = Object.fromEntries(seats.map((seat, index) => [ritualSeats[index], seat]));
    const unchanged = previous?.spell === spell && previous.level === level && previous.slot === slot &&
        ritualSeats.every(key => {
            const old = previous.participants[key], next = participants[key];
            return old?.pg === next?.pg && old?.uid === next?.uid && old?.share === next?.share;
        });
    if (unchanged) return previous;
    requireRitual(Number.isSafeInteger(expectedRevision + 1), 'RITUAL_REVISION');
    return { sessionId: session.id, phase: 'open', revision: expectedRevision + 1, spell, level, slot, total, participants };
}

export function acceptRitual(ritual, session, revision, uid, pg) {
    requireOpen(ritual, session, revision);
    const key = ritualSeats.find(seat => ritual.participants[seat]?.pg === pg);
    const own = ritual.participants[key];
    requireRitual(own && own.uid === uid && participant(session, pg, own.share).uid === uid, 'RITUAL_PARTICIPANT');
    requireRitual(own.acceptedRevision === undefined, 'RITUAL_ACCEPTED');
    return { ...ritual, participants: { ...ritual.participants, [key]: { ...own, acceptedRevision: revision } } };
}

export function cancelRitual(ritual, session, revision) {
    requireOpen(ritual, session, revision);
    return { ...ritual, phase: 'cancelled' };
}

export function resolveRitual(ritual, session, revision, evidence) {
    requireOpen(ritual, session, revision);
    for (const seat of Object.values(ritual.participants)) {
        requireRitual(participant(session, seat.pg, seat.share).uid === seat.uid, 'RITUAL_PARTICIPANT');
        requireRitual(seat.acceptedRevision === revision, 'RITUAL_ACCEPTANCES');
    }
    const { preparedMinutes, allPresentAndQualified, spellAccessible, conditionsAdequate, uninterrupted } = evidence;
    requireRitual(Number.isSafeInteger(preparedMinutes) && preparedMinutes >= 10 &&
        allPresentAndQualified === true && spellAccessible === true &&
        typeof conditionsAdequate === 'boolean' && typeof uninterrupted === 'boolean', 'RITUAL_PREPARATION');
    return {
        ...ritual, phase: 'resolved',
        preparation: { preparedMinutes, allPresentAndQualified, spellAccessible, conditionsAdequate, uninterrupted },
    };
}

// The sheet supplies its existing limit and Concentration calculation at application time.
export function evaluateRitualShare(ritual, pg, { load, personalLimit, concentrationBonus }) {
    requireRitual(ritual?.phase === 'resolved', 'RITUAL_PHASE');
    const key = ritualSeats.find(seat => ritual.participants[seat]?.pg === pg);
    requireRitual(key, 'RITUAL_PARTICIPANT');
    const after = load + ritual.participants[key].share;
    requireRitual(Number.isSafeInteger(load) && load >= 0 && Number.isSafeInteger(after) &&
        Number.isSafeInteger(personalLimit) && personalLimit > 0 &&
        Number.isSafeInteger(concentrationBonus), 'RITUAL_SHEET');
    const excess = Math.max(0, after - personalLimit);
    const ritualBonus = key === 'celebrant' && ritual.preparation.conditionsAdequate && ritual.preparation.uninterrupted ? 2 : 0;
    const dc = excess ? 15 + ritual.level + excess : null;
    requireRitual((dc === null || Number.isSafeInteger(dc)) &&
        Number.isSafeInteger(concentrationBonus + ritualBonus), 'RITUAL_SHEET');
    return { before: load, after, personalLimit, excess, dc, ritualBonus, concentrationBonus: concentrationBonus + ritualBonus };
}
