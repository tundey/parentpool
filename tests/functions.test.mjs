import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, clicked, hourly } from '../functions/core.js';
import { html, plain } from '../js/mail.js';
import { letters } from '../js/letters.js';
import { FILES } from '../functions/sync.mjs';
import { personDoc, emails } from '../js/shape.js';

// A small stand-in for the Firestore admin library.
function fakeDb(data) {
  const snap = p => ({ id: p.split('/').at(-1), exists: p in data, data: () => data[p] && structuredClone(data[p]) });
  return { data, doc: p => ({ get: async () => snap(p), set: async (v, o) => { data[p] = o?.merge ? { ...data[p], ...v } : v; }, create: async v => { if (p in data) throw Object.assign(new Error('exists'), { code: 6 }); data[p] = v; } }),
    collection: c => ({ get: async () => ({ docs: Object.keys(data).filter(k => k.startsWith(c + '/')).map(snap) }) }) };
}
const pay = (id, month) => ({ id, month, date: month + '-01', amount: 200, method: 'Zelle' });
const who = (name, payments, x = {}) => personDoc('contributors', { name, email: name.toLowerCase() + '@x.com', payments, ...x });
const setup = (auto = {}) => fakeDb({
  'config/settings': { allowedEmails: ['boss@x.com', 'kin@x.com'], adminEmails: ['boss@x.com', 'gone@x.com'] },
  'admin/settings': { howToPay: 'Zelle 555', auto: { on: true, ...auto } },
  'people/a': who('Ann', [pay('p1', '2027-01')]), 'people/b': who('Ben', [pay('p2', '2026-11')]), 'people/c': who('Cat', [pay('p3', '2026-12')]), 'people/n': who('Nomail', [], { email: '' }), 'people/i': who('Idle', [], { active: false }),
  'people/r': personDoc('recipients', { name: 'Rose', email: '', payments: [pay('p4', '2027-01')] })
});
const post = (fail = []) => { const out = []; const f = async m => { if (fail.includes(m.person.email)) throw new Error('bounced'); out.push(m); }; f.out = out; return f; };
const auth = (email, email_verified = true) => ({ token: { email, email_verified } });
const boss = auth('boss@x.com'), at = s => new Date(s), DUE = at('2027-01-05T20:00:00Z');

test('only verified admins on the family list can send', async () => {
  const db = setup(), send = post(), ask = { type: 'reminder', ids: ['b'] };
  for (const a of [undefined, auth('stranger@x.com'), auth('kin@x.com'), auth('gone@x.com'), auth('boss@x.com', false)]) await assert.rejects(clicked(db, send, a, ask, DUE), /Sign in|list|admin/);
  await assert.rejects(check(db, auth('stranger@x.com'), false)); await check(db, auth('kin@x.com'), false);
  assert.equal(send.out.length, 0);
});
test('the caller picks which email, never the address or the wording', async () => {
  const db = setup(), send = post();
  await clicked(db, send, boss, { type: 'reminder', ids: ['b'], note: '<img src=x>', email: 'evil@x.com', subject: 'Hi' }, DUE);
  assert.equal(send.out[0].person.email, 'ben@x.com'); assert.equal(send.out[0].subject, 'ParentPool: Contribution Reminder'); assert.equal(send.out[0].copy, true);
  assert.match(plain(send.out[0]), /December 2026 and January 2027.*Zelle 555/s); assert.match(html(send.out[0], f => f), /&lt;img src=x/); assert.doesNotMatch(html(send.out[0], f => f), /<img src=x/);
  for (const bad of [null, {}, { type: 'x' }, { type: 'reminder', ids: [] }, { type: 'reminder', ids: ['b'], note: 'x'.repeat(501) }, { type: 'receipt', personId: 'a', paymentId: 'nope' }]) await assert.rejects(clicked(db, send, boss, bad, DUE));
  await assert.rejects(clicked(db, send, boss, { type: 'reminder', ids: ['a', 'i', 'n'] }, DUE), /behind/);
});
test('receipts go to one person, and allowance notices to every active contributor with an email', async () => {
  const db = setup(), send = post(['ben@x.com']);
  assert.deepEqual(await clicked(db, send, boss, { type: 'receipt', personId: 'a', paymentId: 'p1' }), { sent: 1, names: ['Ann'], failed: [] });
  assert.deepEqual(await clicked(db, send, boss, { type: 'sent', personId: 'r', paymentId: 'p4' }), { sent: 2, names: ['Ann', 'Cat'], failed: ['Ben'] });
});
test('the 5th at 3 PM reminds the unpaid once, then sends admins a summary', async () => {
  const db = setup(), send = post(['cat@x.com']);
  assert.equal(await hourly(db, send, DUE), '1 sent, 1 failed');
  assert.deepEqual(send.out.map(m => m.person.email), ['ben@x.com', 'boss@x.com']); assert.equal(send.out[0].copy, undefined);
  assert.match(plain(send.out[1]), /Ben: December 2026 and January 2027[\s\S]*Cat: The email could not be sent[\s\S]*Nomail: No email saved/);
  assert.deepEqual(Object.keys(db.data['admin/reminded']), ['b']);
  assert.equal(await hourly(db, send, DUE), 'already done'); assert.equal(send.out.length, 2);
});
test('nothing goes out at another hour, on another day, or when switched off', async () => {
  for (const [auto, t] of [[{}, '2027-01-05T19:00:00Z'], [{}, '2027-01-05T21:00:00Z'], [{}, '2027-01-06T20:00:00Z'], [{ on: false }, '2027-01-05T20:00:00Z'], [{ follow: false }, '2027-01-12T20:00:00Z'], [{}, '2027-01-04T20:00:00Z']]) {
    const send = post(); assert.equal(await hourly(setup(auto), send, at(t)), 'nothing due'); assert.equal(send.out.length, 0); }
});
test('the follow-up goes a week later to those still unpaid, also in summer time', async () => {
  const db = setup(), send = post(); await hourly(db, send, DUE); db.data['people/b'].payments.p9 = pay('p9', '2027-01'); send.out.length = 0;
  await hourly(db, send, at('2027-01-12T20:00:00Z')); assert.deepEqual(send.out.map(m => m.person.email), ['cat@x.com', 'boss@x.com']);
  const july = post(); await hourly(setup(), july, at('2027-07-05T19:00:00Z')); assert.equal(july.out.length, 4);
});
test('the day-before email goes to admins only, and works for the 1st', async () => {
  const send = post(); await hourly(setup({ heads: true }), send, at('2027-01-04T20:00:00Z')); assert.deepEqual(send.out.map(m => m.person.email), ['boss@x.com']); assert.match(plain(send.out[0]), /3 PM[\s\S]*Ben: December 2026 and January 2027[\s\S]*Cat/);
  const first = post(); await hourly(setup({ heads: true, day: 1 }), first, at('2026-12-31T20:00:00Z')); assert.match(plain(first.out[0]), /January 2027/);
});
test('the functions folder has the current shared files', () => {
  for (const f of FILES) assert.ok(readFileSync(new URL('../functions/shared/' + f.split('/')[1], import.meta.url)).equals(readFileSync(new URL('../' + f, import.meta.url))), `${f}: run node functions/sync.mjs`);
});
test('the sign-in list works as a list or as text, but never matches part of an email', async () => {
  const good = [['boss@x.com', 'kin@x.com'], 'boss@x.com, kin@x.com', 'boss@x.com;kin@x.com', ['boss@x.com, kin@x.com'], ['"boss@x.com"', ' Kin@X.com ']];
  for (const v of good) { assert.deepEqual(emails(v), ['boss@x.com', 'kin@x.com']); const db = setup(); db.data['config/settings'] = { allowedEmails: v, adminEmails: v }; await check(db, boss, true); await assert.rejects(check(db, auth('ss@x.com'), false)); await assert.rejects(check(db, auth('boss@x.co'), false)); }
  assert.deepEqual(emails(undefined), []); assert.deepEqual(emails(''), []);
});
test('every email has a title, safe names, and nothing left blank', () => {
  const p = { name: 'Al <b>', payments: [] }, x = { amount: 50, month: '2027-01', date: '2027-01-02' }, none = { send: [], skip: [] }, some = { send: [p], skip: [{ person: p, why: 'no email saved' }] };
  for (const m of [letters.receipt(p, x), letters.sent(p, [{ to: p, x }]), letters.sent(p, [{ to: p, x }, { to: p, x }]), letters.reminder(p, 'A\n\nB', 'Note', '2027-01'), letters.reminder(p, '', '', '2027-01'), letters.summary(none, '2027-01'), letters.summary(some, '2027-01'), letters.summary({ send: [], skip: some.skip }, '2027-01'), letters.heads(some, '2027-01', '3 PM')]) {
    assert.ok(m.subject && m.title && m.foot); assert.doesNotMatch(m.subject, /(^| )[a-z]/); for (const out of [html(m, f => f), plain(m)]) assert.doesNotMatch(out, /undefined|null|NaN|\[object/); assert.doesNotMatch(html(m, f => f), /Al <b>/); }
});
test('allowances saved together go out in one email each', async () => {
  const db = setup(), send = post(); db.data['people/w'] = personDoc('recipients', { name: 'Walt', email: '', payments: [{ ...pay('p5', '2027-01'), amount: 400.5 }] });
  const two = [{ personId: 'r', paymentId: 'p4' }, { personId: 'w', paymentId: 'p5' }];
  assert.equal((await clicked(db, send, boss, { type: 'sent', items: two })).sent, 3); assert.equal(send.out.length, 3); assert.equal(send.out[0].subject, 'ParentPool: Allowances Sent');
  assert.match(plain(send.out[0]), /January allowances were sent[\s\S]*Both allowances for January 2027[\s\S]*Rose: \$200\nWalt: \$400\.50\nTotal: \$600\.50/); assert.match(html(send.out[0], f => f), /Walt[\s\S]*600\.50/);
  await clicked(db, send, boss, { type: 'sent', items: [two[0]] }); assert.equal(send.out[3].title, 'An allowance was sent to Rose');
  for (const items of [[], 'x', [null], [two[0], { personId: 'w', paymentId: 'nope' }], Array(21).fill(two[0])]) await assert.rejects(clicked(db, send, boss, { type: 'sent', items })); assert.equal(send.out.length, 6);
});
test('with emails switched off nothing is sent and no one is marked as reminded', async () => {
  const db = setup(), send = post(); db.data['admin/settings'].mailOff = true;
  assert.deepEqual(await clicked(db, send, boss, { type: 'reminder', ids: ['b', 'c'] }, DUE), { held: true, sent: 0, names: ['Ben', 'Cat'], failed: [] });
  assert.deepEqual((await clicked(db, send, boss, { type: 'sent', personId: 'r', paymentId: 'p4' })).names, ['Ann', 'Ben', 'Cat']);
  assert.equal(await hourly(db, send, DUE), 'reminders skipped: emails are off'); assert.equal(send.out.length, 0); assert.equal(db.data['admin/reminded'], undefined); assert.ok(!Object.keys(db.data).some(k => k.startsWith('runs/')));
  await assert.rejects(clicked(db, send, auth('kin@x.com'), { type: 'reminder', ids: ['b'] }, DUE), /admin/);
  db.data['admin/settings'].mailOff = false; assert.equal((await clicked(db, send, boss, { type: 'reminder', ids: ['b'] }, DUE)).sent, 1);
});
