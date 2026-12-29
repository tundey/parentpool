// When automatic reminders go out and who gets one. No page or database code: the scheduled Firebase function will use this file too.
import { addMonths, monthsBehind, inOrder } from './calc.js';
export const ZONE = 'America/New_York', ZONE_NAME = 'Eastern time', FOLLOW_DAYS = 7, QUIET_DAYS = 3;
export const DEFAULTS = { on: false, day: 5, hour: 15, follow: true, summary: true, heads: false };
// The last day offered is the 21st, so a follow-up a week later always falls in the same month.
export const LAST_DAY = 21;
export const auto = saved => ({ ...DEFAULTS, ...saved });
export const rounds = a => a.follow ? [a.day, a.day + FOLLOW_DAYS] : [a.day];
export const hourText = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

// The date and hour on the family's clock, whatever timezone the device or server is in.
export function clock(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }).formatToParts(now).map(x => [x.type, x.value]));
  return { month: `${p.year}-${p.month}`, day: Number(p.day), hour: Number(p.hour) };
}
export const today = now => { const c = clock(now); return `${c.month}-${String(c.day).padStart(2, '0')}`; };
// The next n rounds as [{ month, date, first }], starting after now.
export function upcoming(a, n = 2, now = new Date()) {
  const c = clock(now), list = [];
  for (let m = c.month; list.length < n; m = addMonths(m, 1)) rounds(a).forEach((d, i) => {
    if (m > c.month || d > c.day || (d === c.day && a.hour > c.hour)) list.push({ month: m, date: `${m}-${String(d).padStart(2, '0')}`, first: i === 0 });
  });
  return list.slice(0, n);
}
export const behind = monthsBehind;
const daysApart = (a, b) => Math.round((Date.parse(b + 'T12:00Z') - Date.parse(a + 'T12:00Z')) / 864e5);
// Who a round would write to, from the payments recorded so far, and who it would leave out and why.
export function audience(pool, { month, date }) {
  const send = [], skip = [];
  for (const p of inOrder(pool.contributors)) {
    if (p.active === false || !monthsBehind(p, month)) continue;
    if (!p.email) skip.push({ person: p, why: 'no email saved' });
    else if (p.reminded && daysApart(today(new Date(p.reminded)), date) <= QUIET_DAYS) skip.push({ person: p, why: 'reminded in the last few days' });
    else send.push(p);
  }
  return { send, skip };
}
