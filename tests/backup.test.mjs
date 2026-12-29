import test from 'node:test';
import assert from 'node:assert/strict';
import { readDay, readMonth, unpack, pack } from '../js/backup.js';
import { cashOnHand } from '../js/calc.js';

const tx = (Id, EffectiveMonth, DateRecorded, Amount = 100) => ({ Id, EffectiveMonth, DateRecorded, Amount, Method: 'Zelle', Notes: '' });
const file = (c, r = []) => JSON.stringify({ Year: 2026, Contributors: c, Recipients: r });

test('old months come out right from any timezone', () => {
  for (const s of ['2026-08-01T04:00:00.000Z', '2026-08-01T00:00:00.000Z', '2026-07-31T23:00:00.000Z', '2026-08-01T07:00:00Z', '2026-08-01T00:00:00', '2026-08-01']) assert.equal(readMonth(s), '2026-08', s);
  assert.equal(readMonth('2026-12-31T23:00:00.000Z'), '2027-01');
});
test('days are read as written, and impossible ones are refused', () => {
  assert.equal(readDay('2026-06-08 09:30:00'), '2026-06-08'); assert.equal(readDay('6-8-2026'), '2026-06-08');
  assert.equal(readDay('2026-02-30'), ''); assert.equal(readDay('soon'), '');
});
test('an old export keeps its people, payments and balance', () => {
  const { pool, old, odd } = unpack(file([{ Id: '1', Name: 'Ann', EmailAddress: 'a@example.com', PreferredPaymentMethod: 'Venmo', SortOrder: 2, Transactions: [tx('1', '2026-08-01T04:00:00.000Z', '2026-08-03', 300)] }], [{ Id: '1', Name: 'Bea', Transactions: [tx('1', '2026-08-01T04:00:00.000Z', '2026-08-10', 120)] }]));
  assert.equal(old, true); assert.equal(odd.length, 0); assert.equal(cashOnHand(pool), 180);
  assert.equal(pool.contributors[0].method, 'Venmo'); assert.equal(pool.contributors[0].payments[0].month, '2026-08');
  const ids = [...pool.contributors, ...pool.recipients].flatMap(p => [p.id, ...p.payments.map(x => x.id)]); assert.equal(new Set(ids).size, 4);
});
test('payments saved in the wrong year by the old app are pointed out', () => {
  const { odd } = unpack(file([{ Id: 'a', Name: 'Ann', Transactions: [tx('x', '2026-01-01T05:00:00.000Z', '2026-12-28'), tx('y', '2027-12-01T05:00:00.000Z', '2027-01-03'), tx('z', '2026-12-01T05:00:00.000Z', '2026-12-02')] }]));
  assert.deepEqual(odd.map(o => o.id), ['x', 'y']);
});
test('a new backup survives a round trip', () => {
  const { pool } = unpack(file([{ Id: 'a', Name: 'Ann', Transactions: [tx('x', '2026-08-01', '2026-08-02')] }])); pool.contributors[0].active = false;
  const again = unpack(JSON.stringify(pack(pool))); assert.deepEqual(again.pool, pool); assert.equal(again.old, false);
});
test('files that are not backups are refused', () => {
  for (const s of ['hello', '{}', 'null', '[]', file([{ Id: 'a', Transactions: [] }]), file([{ Id: 'a', Name: 'Ann', Transactions: [tx('x', 'nope', '2026-08-02')] }])]) assert.throws(() => unpack(s), Error, s);
});
test('locked backups open only with their password, and hide what is inside', async () => {
  const { lock, unlock, isLocked, makePassword } = await import('../js/lock.js'), { pool } = unpack(file([{ Id: 'a', Name: 'Zoë', EmailAddress: 'zoe@example.com', Transactions: [tx('x', '2026-08-01', '2026-08-02')] }]));
  const word = makePassword(), box = JSON.parse(JSON.stringify(await lock(pack(pool), word)));
  assert.match(word, /^([A-HJKMNP-Z2-9]{4}-){3}[A-HJKMNP-Z2-9]{4}$/); assert.notEqual(makePassword(), word);
  assert.equal(isLocked(box), true); assert.equal(isLocked(pack(pool)), false); assert.doesNotMatch(JSON.stringify(box), /zoe@example|"contributors"/i);
  assert.deepEqual(unpack(JSON.stringify(await unlock(box, word))).pool, pool);
  await assert.rejects(unlock(box, word + 'x'), /does not open/); await assert.rejects(unlock({ ...box, data: 'AAAA' + box.data.slice(4) }, word), /does not open/); await assert.rejects(unlock({ ...box, salt: '%' }, word), /damaged/);
  assert.notEqual((await lock(pack(pool), word)).data, box.data);
});
