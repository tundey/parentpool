// All the sums and dates. No page or database code, so it can be tested on its own.
// A month is saved as "2026-12" and a day as "2026-12-28". Neither has a time or a timezone, so neither can shift.

const two = n => String(n).padStart(2, '0');
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const monthOf = (d = new Date()) => dayOf(d).slice(0, 7);

const count = m => { const [y, n] = m.split('-').map(Number); return y * 12 + n - 1; };
export const addMonths = (m, n) => { const t = count(m) + n; return `${Math.floor(t / 12)}-${two(t % 12 + 1)}`; };
export const monthsBetween = (a, b) => count(b) - count(a);
// The n months that end with m, oldest first.
export const lastMonths = (m, n) => Array.from({ length: n }, (_, i) => addMonths(m, i - n + 1));

const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = m => NAMES[Number(m.slice(5, 7)) - 1];
// The year is left off when it is the current one.
export const monthText = (m, now = monthOf()) => monthName(m) + (m.slice(0, 4) === now.slice(0, 4) ? '' : ' ' + m.slice(0, 4));
export const monthYear = m => `${monthName(m)} ${m.slice(0, 4)}`;
export const dayText = d => `${monthName(d).slice(0, 3)} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

export const total = list => list.reduce((sum, p) => sum + Number(p.amount || 0), 0);
export const paidBy = people => people.reduce((sum, p) => sum + total(p.payments), 0);
export const cashOnHand = pool => paidBy(pool.contributors) - paidBy(pool.recipients);

export const lastMonth = person => person.payments.reduce((m, p) => p.month > m ? p.month : m, '');
export const lastPayment = person => [...person.payments].sort(newestFirst)[0] || null;
export const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.month.localeCompare(a.month) || String(b.id).localeCompare(String(a.id));

// How many months someone still owes, counting this one. Someone who has never paid counts as one.
export const monthsBehind = (person, now = monthOf()) => { const m = lastMonth(person); return m ? Math.max(0, monthsBetween(m, now)) : 1; };
// The months still open, oldest first, up to and including this one.
export const openMonths = (person, now = monthOf()) => { const n = monthsBehind(person, now); return n ? lastMonths(now, n) : []; };
// "October, November and December 2026", or with a year on each side when the list crosses New Year.
export const monthList = months => listNames(months.map((m, i) => months[i + 1]?.slice(0, 4) === m.slice(0, 4) ? monthName(m) : monthYear(m)));
// The month a new payment is most likely for: the one after the latest already covered.
export const nextMonth = (person, now = monthOf()) => { const m = lastMonth(person); return m ? addMonths(m, 1) : now; };
export const monthTotals = person => person.payments.reduce((t, p) => { t[p.month] = (t[p.month] || 0) + Number(p.amount || 0); return t; }, {});

export const inOrder = people => [...people].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
export const allPayments = pool => [
  ...pool.contributors.flatMap(p => p.payments.map(x => ({ ...x, kind: 'contributors', person: p }))),
  ...pool.recipients.flatMap(p => p.payments.map(x => ({ ...x, kind: 'recipients', person: p })))].sort(newestFirst);

export const listNames = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
