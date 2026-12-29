// Preview mode: a made-up family held in memory. Nothing is saved and no email is sent.
// store-firebase.js offers the same functions for the live app.
import { monthOf, addMonths } from './calc.js';
const clone = x => JSON.parse(JSON.stringify(x));
const id = () => Math.random().toString(36).slice(2, 12);

// Sample payments are counted back from the current month, so the preview always looks current.
const now = monthOf();
const run = (amount, day, method, from, to, notes = {}) => Array.from({ length: from - to + 1 }, (_, i) => {
  const back = from - i, month = addMonths(now, -back);
  return { id: id(), month, date: `${month}-${String(day).padStart(2, '0')}`, amount, method, notes: notes[back] || '' };
});
let pool = {
  updated: new Date().toISOString(),
  contributors: [
    { id: 'c1', name: 'Sam Carter', email: 'sam@example.com', phone: '(301) 555-0111', method: 'Zelle', order: 1, payments: run(300, 1, 'Zelle', 13, 0) },
    { id: 'c2', name: 'Renee Carter', email: 'renee@example.com', phone: '(301) 555-0122', method: 'Venmo', order: 2, payments: run(250, 1, 'Venmo', 13, 0, { 4: 'Sent from the joint account' }) },
    { id: 'c3', name: 'Marcus Carter', email: 'marcus@example.com', phone: '(410) 555-0133', method: 'Zelle', order: 3, payments: run(250, 5, 'Zelle', 13, 1) },
    { id: 'c4', name: 'Joy Bennett', email: 'joy@example.com', phone: '(202) 555-0144', method: 'Venmo', order: 4, reminded: new Date(Date.now() - 20 * 864e5).toISOString(), payments: run(200, 9, 'Venmo', 13, 3) }
  ],
  recipients: [
    { id: 'r1', name: 'Rose Carter', email: 'rose@example.com', phone: '(301) 555-0155', method: 'Zelle', order: 1, payments: run(450, 12, 'Zelle', 13, 1) },
    { id: 'r2', name: 'Walter Carter', email: '', phone: '', method: 'Other', order: 2, payments: run(400, 12, 'Other', 13, 1, { 1: 'Cash, dropped off in person' }) }
  ]
};
const people = {
  admin: { name: 'Sam Carter', email: 'sam@example.com', admin: true },
  member: { name: 'Renee Carter', email: 'renee@example.com', admin: false }
};
let signIns = [{ email: 'sam@example.com', admin: true }, { email: 'renee@example.com', admin: false }, { email: 'marcus@example.com', admin: false }];
const copies = [];
const settings = { howToPay: 'Zelle: 301-555-0111 (Sam Carter)\nVenmo: @sam-carter-sample' };
const touch = () => { pool.updated = new Date().toISOString(); };
const find = (kind, pid) => pool[kind].find(p => p.id === pid);

let user = null, tell = () => {};
export const demo = true;
export const onUser = fn => { tell = fn; fn(user); };
export const signIn = async (as = 'admin') => { user = people[as]; tell(user); };
export const signOut = async () => { user = null; tell(null); };
export const getPool = async () => clone(pool);
export async function savePayment(kind, pid, payment) {
  const list = find(kind, pid).payments, i = list.findIndex(p => p.id === payment.id);
  if (i < 0) list.push({ ...payment, id: id() }); else list[i] = { ...payment };
  touch(); return payment.id || list.at(-1).id;
}
// Saves several people's payments together. list holds { personId, payment }. Returns the new ids in the same order.
export async function savePayments(kind, list) { const ids = []; for (const { personId, payment } of list) ids.push(await savePayment(kind, personId, payment)); return ids; }
export async function deletePayment(kind, pid, paymentId) {
  const p = find(kind, pid); p.payments = p.payments.filter(x => x.id !== paymentId);
  touch();
}
// Nothing is sent. This only says how many emails the live app would have sent.
export async function sendMail({ type, ids = [] }) {
  if (type === 'reminder') { const at = new Date().toISOString(); pool.contributors.filter(p => ids.includes(p.id)).forEach(p => { p.reminded = at; }); }
  return { sent: type === 'reminder' ? ids.length : type === 'receipt' ? 1 : pool.contributors.filter(p => p.active !== false && p.email).length, names: pool.contributors.filter(p => ids.includes(p.id)).map(p => p.name.split(' ')[0]), failed: [] };
}
export const getOldPool = async () => null;
export const getSettings = async () => ({ ...settings });
export const saveSettings = async s => { Object.assign(settings, s); };

export async function savePerson(kind, p) {
  const now = p.id && find(kind, p.id);
  if (now) Object.assign(now, p); else pool[kind].push({ ...p, id: id(), payments: [], order: Math.max(0, ...pool[kind].map(x => x.order || 0)) + 1 });
  touch();
}
// Refuses while there are payments, because removing them would change the balance.
export async function removePerson(kind, pid) {
  if (find(kind, pid).payments.length) throw new Error('This person has payments. Mark them as inactive instead.');
  pool[kind] = pool[kind].filter(p => p.id !== pid); touch();
}
export async function saveOrder(kind, ids) { pool[kind].forEach(p => { p.order = ids.indexOf(p.id) + 1; }); touch(); }

export const listSignIns = async () => clone(signIns).sort((a, b) => b.admin - a.admin || a.email.localeCompare(b.email));
export async function saveSignIn({ email, admin }) { signIns = [...signIns.filter(s => s.email !== email), { email, admin }]; }
export async function removeSignIn(email) { signIns = signIns.filter(s => s.email !== email); }

// Keeps a copy of what is there now before replacing it.
export async function restorePool(next) { copies.unshift({ id: id(), made: new Date().toISOString(), pool: clone(pool) }); pool = clone(next); touch(); }
export const listCopies = async () => clone(copies);
