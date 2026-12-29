// What the email functions do, apart from Firebase and Resend themselves, so it can be tested on its own.
import { poolFrom, emails } from './shared/shape.js';
import { letters, first } from './shared/letters.js';
import * as R from './shared/remind.js';

export class Refused extends Error { constructor(code, message) { super(message); this.code = code; } }
const active = p => p.active !== false && p.email;

// Checks the caller against the same list the app and the database rules use.
export async function check(db, auth, needAdmin) {
  if (!auth) throw new Refused('unauthenticated', 'Sign in first.');
  const list = (await db.doc('config/settings').get()).data() || {}, email = auth.token?.email?.toLowerCase();
  if (!email || auth.token.email_verified !== true || !emails(list.allowedEmails).includes(email)) throw new Refused('permission-denied', 'This account is not on the family list.');
  if (needAdmin && !emails(list.adminEmails).includes(email)) throw new Refused('permission-denied', 'Only an admin can send emails.');
}
async function load(db) {
  const [people, reminded, settings] = await Promise.all([db.collection('people').get(), db.doc('admin/reminded').get(), db.doc('admin/settings').get()]);
  return { pool: poolFrom(people.docs.map(d => ({ ...d.data(), id: d.id })), reminded.data()), settings: settings.data() || {} };
}
// Sends one at a time and carries on past any that fail.
async function sendAll(send, list) {
  const sent = [], failed = [];
  for (const x of list) try { await send(x); sent.push(x.person); await x.after?.(); } catch (e) { console.error('Email not sent', e); if (!sent.includes(x.person)) failed.push(x.person); }
  return { sent, failed };
}
const mark = (db, id, now) => () => db.doc('admin/reminded').set({ [id]: now.toISOString() }, { merge: true });

// Emails an admin sends by clicking. The app says which one, and the email is written here from the saved data.
export async function clicked(db, send, auth, data, now = new Date()) {
  await check(db, auth, true);
  const bad = () => { throw new Refused('invalid-argument', 'That email could not be worked out. Reload the page and try again.'); };
  const { pool, settings } = await load(db), { type, personId, paymentId, items, ids, note = '' } = data || {};
  let list = [];
  if (type === 'receipt' || type === 'sent') {
    // Allowances saved together arrive as a list. One payment can also come on its own.
    const asked = type === 'sent' && items !== undefined ? items : [{ personId, paymentId }]; if (!Array.isArray(asked) || !asked.length || asked.length > 20) bad();
    const found = asked.map(a => { const to = pool[type === 'receipt' ? 'contributors' : 'recipients'].find(x => x.id === a?.personId), x = to?.payments.find(y => y.id === a.paymentId); if (!x) bad(); return { to, x }; });
    list = type === 'receipt' ? found.filter(i => i.to.email).map(i => ({ person: i.to, ...letters.receipt(i.to, i.x) })) : pool.contributors.filter(active).map(q => ({ person: q, ...letters.sent(q, found) }));
  } else if (type === 'reminder') {
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || typeof note !== 'string' || note.length > 500) bad();
    const { month } = R.clock(now);
    list = pool.contributors.filter(p => ids.includes(p.id) && active(p) && R.behind(p, month)).map(p => ({ person: p, ...letters.reminder(p, settings.howToPay, note.trim(), month), after: mark(db, p.id, now) }));
    if (!list.length) throw new Refused('failed-precondition', 'No one chosen is behind any more. Reload the page to see the latest payments.');
  } else bad();
  // Emails can be switched off for testing. Nothing is sent and no one is marked as reminded.
  if (settings.mailOff === true) return { held: true, sent: 0, names: list.map(x => first(x.person)), failed: [] };
  const { sent, failed } = await sendAll(send, list.map(x => ({ ...x, copy: true })));
  return { sent: sent.length, names: sent.map(first), failed: failed.map(first) };
}

// Runs every hour, and does something only at the chosen hour on a reminder day, or the day before.
export async function hourly(db, send, now) {
  const saved = (await db.doc('admin/settings').get()).data() || {}, a = R.auto(saved.auto), c = R.clock(now), date = R.today(now);
  if (!a.on || c.hour !== a.hour) return 'nothing due';
  const next = R.upcoming(a, 1, now)[0], tomorrow = new Date(Date.parse(date + 'T12:00Z') + 864e5).toISOString().slice(0, 10);
  const due = R.rounds(a).includes(c.day) ? 'reminders' : a.heads && next.date === tomorrow ? 'heads' : '';
  if (!due) return 'nothing due';
  if (saved.mailOff === true) return `${due} skipped: emails are off`;
  // Claims this round before sending anything. If Google runs the job twice, the second one stops here.
  const run = db.doc(`runs/${date}-${due}`);
  try { await run.create({ at: now.toISOString() }); } catch (e) { if (e.code === 6 || e.code === 'already-exists') return 'already done'; throw e; }
  const { pool, settings } = await load(db), lists = (await db.doc('config/settings').get()).data() || {};
  const admins = emails(lists.adminEmails).filter(e => emails(lists.allowedEmails).includes(e)).map(email => ({ name: '', email }));
  const tell = m => sendAll(send, admins.map(person => ({ person, ...m, key: `${date}-${due}-${person.email}` })));
  if (due === 'heads') {
    const who = R.audience(pool, next); if (who.send.length) await tell(letters.heads(who, next.month, R.hourText(a.hour)));
    return `heads-up about ${who.send.length}`;
  }
  const who = R.audience(pool, { month: c.month, date });
  const { sent, failed } = await sendAll(send, who.send.map(p => ({ person: p, ...letters.reminder(p, settings.howToPay, '', c.month), key: `${date}-${p.id}`, after: mark(db, p.id, now) })));
  if (a.summary) await tell(letters.summary({ send: sent, skip: [...failed.map(person => ({ person, why: 'the email could not be sent' })), ...who.skip] }, c.month));
  await run.set({ sent: sent.length, failed: failed.length }, { merge: true });
  return `${sent.length} sent, ${failed.length} failed`;
}
