// How the pool is laid out in Firestore: one document per person in "people", with their payments inside it by id.
// Adding or changing one payment touches only that payment, so two admins saving at once cannot undo each other.
export const poolFrom = (docs, reminded = {}) => {
  const pool = { contributors: [], recipients: [] };
  for (const { id, kind, payments = {}, ...p } of docs) pool[kind]?.push({ id, ...p, ...(reminded[id] ? { reminded: reminded[id] } : {}), payments: Object.entries(payments).map(([pid, x]) => ({ ...x, id: pid })) });
  return pool;
};
// The sign-in list may be a real list or one line of text, as the old app allowed. Stray quotes, spaces and capitals are ignored.
// firestore.rules reads it the same way.
export const emails = v => [...new Set([].concat(v ?? []).join(',').toLowerCase().split(/[^a-z0-9@._%+-]+/).filter(Boolean))];
const payment = x => ({ month: x.month, date: x.date, amount: x.amount, method: x.method, notes: x.notes || '' });
const details = (kind, p) => ({ kind, name: p.name, email: p.email || '', phone: p.phone || '', method: p.method || 'Other', order: p.order || 0, active: p.active !== false });
const personDoc = (kind, p) => ({ ...details(kind, p), payments: Object.fromEntries(p.payments.map(x => [x.id, payment(x)])) });
export { payment, details, personDoc };
