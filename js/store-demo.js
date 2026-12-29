// Preview mode: a made-up family held in memory. Nothing is saved and no email is sent.
// The live version, store-firebase.js, will offer the same functions.
import { monthOf, addMonths } from './calc.js';
const clone = x => JSON.parse(JSON.stringify(x));
const id = () => Math.random().toString(36).slice(2, 12);

// Sample payments are counted back from the current month, so the preview always looks current.
const now = monthOf();
const run = (amount, day, method, from, to, notes = {}) => Array.from({ length: from - to + 1 }, (_, i) => {
  const back = from - i, month = addMonths(now, -back);
  return { id: id(), month, date: `${month}-${String(day).padStart(2, '0')}`, amount, method, notes: notes[back] || '' };
});
const pool = {
  updated: new Date().toISOString(),
  contributors: [
    { id: 'c1', name: 'Sam Carter', email: 'sam@example.com', method: 'Zelle', order: 1, payments: run(300, 1, 'Zelle', 13, 0) },
    { id: 'c2', name: 'Renee Carter', email: 'renee@example.com', method: 'Venmo', order: 2, payments: run(250, 1, 'Venmo', 13, 0, { 4: 'Sent from the joint account' }) },
    { id: 'c3', name: 'Marcus Carter', email: 'marcus@example.com', method: 'Zelle', order: 3, payments: run(250, 5, 'Zelle', 13, 1) },
    { id: 'c4', name: 'Joy Bennett', email: 'joy@example.com', method: 'Venmo', order: 4, payments: run(200, 9, 'Venmo', 13, 3) }
  ],
  recipients: [
    { id: 'r1', name: 'Rose Carter', email: 'rose@example.com', method: 'Zelle', order: 1, payments: run(450, 12, 'Zelle', 13, 1) },
    { id: 'r2', name: 'Walter Carter', email: '', method: 'Other', order: 2, payments: run(400, 12, 'Other', 13, 1, { 1: 'Cash, dropped off in person' }) }
  ]
};
const people = {
  admin: { name: 'Sam Carter', email: 'sam@example.com', admin: true },
  member: { name: 'Renee Carter', email: 'renee@example.com', admin: false }
};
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
  pool.updated = new Date().toISOString();
}
export async function deletePayment(kind, pid, paymentId) {
  const p = find(kind, pid); p.payments = p.payments.filter(x => x.id !== paymentId);
  pool.updated = new Date().toISOString();
}
export const sendEmails = async list => list.length;
