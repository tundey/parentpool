// Backup files. Reads version 3 backups and exports from the old app, and checks everything before any of it is used.
import { dayOf, monthsBetween } from './calc.js';
const fresh = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20);
const two = n => String(n).padStart(2, '0');
const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y > 1999 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

// "2026-12-28", "2026-12-28 10:15:00" and "12-28-2026" all give "2026-12-28". The day is read as written.
export function readDay(v) {
  if (v && typeof v === 'object' && Number.isFinite(v.seconds)) v = dayOf(new Date(v.seconds * 1000));
  const s = String(v ?? '').trim(); let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/), y, n, d;
  if (m) [y, n, d] = m.slice(1).map(Number); else if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/))) [n, d, y] = m.slice(1).map(Number);
  return m && real(y, n, d) ? `${y}-${two(n)}-${two(d)}` : '';
}
// The old app saved a month as midnight on the 1st in the timezone of whoever recorded it, for example 2026-08-01T04:00:00.000Z.
// Adding 12 hours lands inside the right day from any timezone, so the month comes out the same everywhere.
export function readMonth(v) {
  if (v && typeof v === 'object' && Number.isFinite(v.seconds)) v = new Date(v.seconds * 1000).toISOString();
  const s = String(v ?? '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return s;
  if (/T.*(Z|[+-]\d\d:?\d\d)$/.test(s)) { const t = Date.parse(s); return isNaN(t) ? '' : new Date(t + 12 * 36e5).toISOString().slice(0, 7); }
  return readDay(s).slice(0, 7);
}

export const pack = pool => ({ app: 'ParentPool', version: 3, exported: new Date().toISOString(), contributors: pool.contributors, recipients: pool.recipients });
export const fileName = () => `parentpool-${dayOf()}.json`;

// Returns { pool, old, odd }. odd lists payments whose month is far from their date, which the old app could cause around New Year.
export function unpack(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('That file is not a ParentPool backup. It could not be read.'); }
  const old = Array.isArray(d?.Contributors) && Array.isArray(d?.Recipients), now = d?.app === 'ParentPool' && Array.isArray(d.contributors) && Array.isArray(d.recipients);
  if (!old && !now) throw new Error('That file is not a ParentPool backup.');
  const seen = new Set(), odd = [];
  // Ids become part of links and must be unique. Any that are missing, repeated or unusual are replaced.
  const id = v => { let s = String(v ?? ''); if (!/^[\w-]{1,60}$/.test(s) || seen.has(s)) s = fresh(); seen.add(s); return s; };
  const text1 = (v, n) => String(v ?? '').trim().slice(0, n);
  const people = list => list.map((p, i) => {
    const g = (a, b) => old ? p?.[a] : p?.[b], name = text1(g('Name', 'name'), 80);
    if (!name) throw new Error('A person in that file has no name. Nothing was changed.');
    const person = { id: id(g('Id', 'id')), name, email: text1(g('EmailAddress', 'email'), 120), phone: text1(g('PhoneNumber', 'phone'), 40), method: text1(g('PreferredPaymentMethod', 'method'), 40) || 'Other', order: Number(g('SortOrder', 'order')) || i + 1, active: old ? true : p.active !== false };
    person.payments = (g('Transactions', 'payments') || []).map(x => {
      const h = (a, b) => old ? x?.[a] : x?.[b], amount = Number(h('Amount', 'amount')), date = readDay(h('DateRecorded', 'date')), month = readMonth(h('EffectiveMonth', 'month'));
      if (!date || !month || !Number.isFinite(amount)) throw new Error(`A payment for ${name} has a date, month or amount that cannot be read. Nothing was changed.`);
      const pay = { id: id(h('Id', 'id')), month, date, amount, method: text1(h('Method', 'method'), 40) || 'Other', notes: text1(h('Notes', 'notes'), 200) };
      if (Math.abs(monthsBetween(month, date.slice(0, 7))) > 6) odd.push({ name, ...pay });
      return pay;
    });
    return person;
  });
  return { pool: { contributors: people(old ? d.Contributors : d.contributors), recipients: people(old ? d.Recipients : d.recipients) }, old, odd };
}
