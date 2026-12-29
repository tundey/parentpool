import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/remind.js';
const a = R.auto(), dates = (now, n = 3, x = a) => R.upcoming(x, n, new Date(now)).map(r => r.date);

test('the family settings: the 5th and 12th at 3 PM, off until switched on', () => {
  assert.deepEqual(R.rounds(a), [5, 12]); assert.equal(R.hourText(a.hour), '3 PM'); assert.equal(a.on, false); assert.equal(a.summary, true);
  assert.deepEqual(R.rounds(R.auto({ follow: false })), [5]);
});
test('rounds roll into the next month and year', () => {
  assert.deepEqual(dates('2026-12-29T01:58:00Z'), ['2027-01-05', '2027-01-12', '2027-02-05']);
});
test('3 PM is Eastern in winter and in summer', () => {
  assert.equal(dates('2027-01-05T19:59:00Z')[0], '2027-01-05'); assert.equal(dates('2027-01-05T20:00:00Z')[0], '2027-01-12');
  assert.equal(dates('2027-07-05T18:59:00Z')[0], '2027-07-05'); assert.equal(dates('2027-07-05T19:00:00Z')[0], '2027-07-12');
});
test('late evening Eastern is still the same day, though it is tomorrow in UTC', () => {
  assert.deepEqual(R.clock(new Date('2027-01-05T03:00:00Z')), { month: '2027-01', day: 4, hour: 22 });
  assert.equal(R.clock(new Date('2027-01-05T05:00:00Z')).hour, 0);
});
test('the latest day offered keeps its follow-up in the same month', () => {
  assert.deepEqual(dates('2027-02-01T12:00:00Z', 2, R.auto({ day: R.LAST_DAY })), ['2027-02-21', '2027-02-28']);
});
test('only active, unpaid people with an email and no recent reminder are written to', () => {
  const p = (name, month, x = {}) => ({ id: name, name, email: name + '@example.com', payments: month ? [{ id: name, month, date: month + '-01', amount: 1 }] : [], ...x });
  const pool = { contributors: [p('paid', '2027-01'), p('ahead', '2027-03'), p('late', '2026-12'), p('never'), p('gone', '2026-10', { active: false }), p('nomail', '2026-12', { email: '' }), p('recent', '2026-12', { reminded: '2027-01-03T17:00:00Z' }), p('older', '2026-12', { reminded: '2026-12-29T17:00:00Z' })], recipients: [] };
  const { send, skip } = R.audience(pool, { month: '2027-01', date: '2027-01-05' });
  assert.deepEqual(send.map(x => x.name).sort(), ['late', 'never', 'older']); assert.deepEqual(skip.map(x => x.person.name).sort(), ['nomail', 'recent']);
});
