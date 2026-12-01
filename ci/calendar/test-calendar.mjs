import assert from 'node:assert/strict';
import test from 'node:test';
import { PERIODS, WEEK, START_DATE, MAX_DATE, advance, ageOn, crossedBirthdays, formatDate,
    nextBirthday, parts, toDate, validateState } from '../../player-030-calendar-rc/calendar.mjs';
import { makeCalendarBackup, readCalendarBackup } from '../../alpha-030-calendar-rc/js/calendar-store.js';
import { makeBackup, parseBackup } from '../../alpha-020-b06d2-rc/js/backup.js';

const clock = { date: START_DATE };
const birth = toDate(399, 3, 95);

test('rejects invalid years, days, periods and fractional coordinates', () => {
    for (const fields of [[-1, 0, 1], [10000, 0, 1], [0, 5, 1], [400, 0, 61], [400, 4, 6], [400, 3, 2.5]]) {
        assert.throws(() => toDate(...fields));
    }
    assert.throws(() => validateState({ revision: 1, clock: { date: START_DATE - 1 } }));
    assert.throws(() => validateState({ revision: 1, clock: { date: START_DATE, from: START_DATE } }));
});

test('round-trips all 365 days and all period boundaries', () => {
    for (let i = 0; i < 365; i++) {
        const { year, period, day } = parts(i);
        assert.equal(toDate(year, period, day), i);
        if (day === 1 && period !== 0) assert.equal(parts(i - 1).day, PERIODS[period - 1][1]);
    }
    assert.match(formatDate(START_DATE), /^Giorno 94 · Veglia · 400 d.C./);
});

test('only the 360 ordinary days have weekdays, then the year restarts', () => {
    for (let i = 0; i < 360; i++) assert.equal(parts(i).weekday, WEEK[i % 5]);
    for (let i = 360; i < 365; i++) assert.equal(parts(i).weekday, null);
    assert.deepEqual(parts(365), { year: 1, period: 0, day: 1, weekday: 'Soglia' });
});

test('computes age across the birthday and for future births', () => {
    assert.equal(ageOn(birth, START_DATE), 0);
    assert.equal(ageOn(birth, START_DATE + 1), 1);
    assert.equal(ageOn(START_DATE + 1, START_DATE), null);
    assert.equal(nextBirthday(birth, START_DATE), START_DATE + 1);
    assert.equal(nextBirthday(birth, START_DATE + 1), START_DATE + 366);
});

test('reports crossed birthdays once per character with an inclusive end', () => {
    assert.deepEqual(crossedBirthdays({ pg: birth }, START_DATE, START_DATE + 366),
        [{ id: 'pg', first: START_DATE + 1, last: START_DATE + 366, count: 2 }]);
    assert.deepEqual(crossedBirthdays({ pg: birth }, START_DATE + 1, START_DATE + 2), []);
    const outside = toDate(398, 4, 5);
    assert.equal(nextBirthday(outside, toDate(400, 3, 110)), toDate(400, 4, 5));
});

test('supports the quick advances and a multi-year custom advance', () => {
    for (const amount of [1, 5, 10, 1000]) {
        assert.deepEqual(advance(clock, amount), { from: START_DATE, date: START_DATE + amount });
    }
    for (const invalid of [0, -1, 1.5, MAX_DATE]) assert.throws(() => advance(clock, invalid));
    assert.throws(() => advance(null, 1));
});

test('backs up and restores the calendar with realm and integrity validation', async () => {
    const data = { revision: 1, clock, births: { pg: birth } };
    const envelope = await makeCalendarBackup(data, 'https://example.invalid');
    assert.deepEqual(await readCalendarBackup(JSON.stringify(envelope), 'https://example.invalid'), data);
    await assert.rejects(readCalendarBackup(JSON.stringify(envelope), 'https://other.invalid'), /CALENDAR_BACKUP/);
    envelope.calendar.clock.date++;
    await assert.rejects(readCalendarBackup(JSON.stringify(envelope), 'https://example.invalid'), /CALENDAR_BACKUP/);
});

test('an absent calendar is a compatible empty state alongside existing archive backups', async () => {
    const old = await makeBackup({ schemaVersion: 1, revision: 2 }, 'preview');
    assert.equal((await parseBackup(JSON.stringify(old), 'preview')).archive.revision, 2);
    assert.deepEqual(validateState(null), { revision: 0, clock: null, births: {} });
});
