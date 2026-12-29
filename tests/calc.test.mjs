import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../js/calc.js';

const pay = (month, date, amount = 100) => ({ id: month, month, date, amount });
const who = (...payments) => ({ id: 'a', name: 'A', payments });

test('months cross the new year in both directions', () => {
  assert.equal(K.addMonths('2026-12', 1), '2027-01');
  assert.equal(K.addMonths('2027-01', -1), '2026-12');
  assert.deepEqual(K.lastMonths('2027-02', 4), ['2026-11', '2026-12', '2027-01', '2027-02']);
});
test('after December, the next month offered is January of the next year', () => {
  assert.equal(K.nextMonth(who(pay('2026-12', '2026-12-01')), '2026-12'), '2027-01');
});
test('a December payment made in January still counts for December', () => {
  const p = who(pay('2026-12', '2027-01-03'));
  assert.equal(K.monthsBehind(p, '2027-01'), 1);
  assert.equal(K.monthsBehind(p, '2026-12'), 0);
});
test('paying ahead is never behind, and never having paid is', () => {
  assert.equal(K.monthsBehind(who(pay('2027-03', '2026-12-28')), '2026-12'), 0);
  assert.equal(K.monthsBehind(who(), '2026-12'), 1);
});
test('days are shown exactly as saved', () => {
  assert.equal(K.dayText('2026-12-28'), 'Dec 28, 2026');
  assert.equal(K.dayText('2027-01-01'), 'Jan 1, 2027');
});
test('cash on hand is everything in less everything out', () => {
  assert.equal(K.cashOnHand({ contributors: [who(pay('2026-11', '2026-11-01', 300)), who(pay('2026-12', '2026-12-01', 250.5))], recipients: [who(pay('2026-12', '2026-12-02', 400))] }), 150.5);
});
test('open months run from the first unpaid one to now, across New Year', () => {
  const p = who(pay('2026-10', '2026-10-02'));
  assert.deepEqual(K.openMonths(p, '2027-01'), ['2026-11', '2026-12', '2027-01']);
  assert.equal(K.monthList(K.openMonths(p, '2027-01')), 'November, December 2026 and January 2027');
  assert.equal(K.monthList(K.openMonths(p, '2026-12')), 'November and December 2026');
  assert.deepEqual(K.openMonths(p, '2026-10'), []);
  assert.deepEqual(K.openMonths(who(), '2026-12'), ['2026-12']);
});
test('names read as a sentence', () => {
  assert.equal(K.listNames(['Marcus']), 'Marcus');
  assert.equal(K.listNames(['Marcus', 'Joy', 'Sam']), 'Marcus, Joy and Sam');
});
