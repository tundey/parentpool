// Every email ParentPool sends. The app shows these as previews and the email functions send them, so both always match.
// Each has a subject, a title, and blocks that mail.js draws: a paragraph, how to pay, an amount, or a list of people.
import { dayText, lastPayment, monthList, monthName, monthOf, monthYear, openMonths } from './calc.js';
export const money = n => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const first = p => p.name.split(' ')[0];
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const THANKS = 'Thank you for supporting the parents!', REPLY = 'Questions? Just reply to this email.';
// Subjects are in title case. The headlines inside the emails are not.
const titled = s => s.replace(/\b[a-z]/g, c => c.toUpperCase());
const skipped = skip => skip.map(x => [x.person.name, x.why[0].toUpperCase() + x.why.slice(1)]);

export const letters = {
  receipt: (p, x) => ({ subject: 'ParentPool: Contribution Received', title: 'We received your contribution', foot: REPLY, blocks: [
    `Hello ${first(p)},`, { amount: money(x.amount), about: `For ${monthYear(x.month)}, received on ${dayText(x.date)}` }, THANKS] }),
  // items is a list of { to, x }: each parent and the payment. Allowances saved together share one email.
  sent: (p, items) => {
    const [{ to, x }] = items, when = `sent on ${dayText(x.date)}`;
    if (items.length === 1) return { subject: 'ParentPool: Allowance Sent', title: `An allowance was sent to ${to.name}`, foot: REPLY, blocks: [
      `Hello ${first(p)},`, { amount: money(x.amount), about: `For ${monthYear(x.month)}, ${when}` }, THANKS] };
    return { subject: 'ParentPool: Allowances Sent', title: `${monthName(x.month)} allowances were sent`, foot: REPLY, blocks: [
      `Hello ${first(p)},`, [`${items.length === 2 ? 'Both' : 'These'} allowances for `, { b: monthYear(x.month) }, ` were ${when}.`],
      { amounts: items.map(i => [i.to.name, money(i.x.amount)]), total: money(items.reduce((n, i) => n + Number(i.x.amount), 0)) }, THANKS] };
  },
  reminder: (p, pay, note, now = monthOf()) => {
    const last = lastPayment(p), open = openMonths(p, now), many = open.length > 1;
    return { subject: 'ParentPool: Contribution Reminder', title: 'A friendly reminder', foot: REPLY, blocks: [
      `Hello ${first(p)},`,
      [`Your ${many ? 'contributions' : 'contribution'} for `, { b: monthList(open) }, ` ${many ? 'have' : 'has'} not been received yet.${last ? ` Your last contribution was ${money(last.amount)} for ${monthYear(last.month)}, received on ${dayText(last.date)}.` : ''}`],
      note, pay && { pay: pay.split('\n').map(t => t.trim()).filter(Boolean) }, 'If you have already sent it, please let us know.', THANKS].filter(Boolean) };
  },
  summary: ({ send, skip }, month) => { const did = send.length ? plural(send.length, 'reminder') + ' sent' : skip.length ? 'No reminders sent' : 'No reminders needed';
    return { subject: `ParentPool: ${titled(did)}`, title: did, foot: 'Sent to ParentPool admins after each round of automatic reminders.', blocks: [
      send.length ? { head: 'Reminded today', rows: send.map(p => [p.name, monthList(openMonths(p, month))]) } : skip.length ? '' : `Everyone has contributed for ${monthYear(month)}.`,
      skip.length && { head: 'Not reminded', rows: skipped(skip) }, send.length && 'If someone has already paid, add their payment so they are not reminded again.'].filter(Boolean) }; },
  heads: ({ send, skip }, month, time) => ({ subject: `ParentPool: ${titled(plural(send.length, 'reminder'))} Going Out Tomorrow`, title: `${plural(send.length, 'reminder')} going out tomorrow`, foot: 'Sent to ParentPool admins the day before automatic reminders.', blocks: [
    `These people will be reminded tomorrow at ${time}.`, { head: 'Will be reminded', rows: send.map(p => [p.name, monthList(openMonths(p, month))]) },
    skip.length && { head: 'Will not be reminded', rows: skipped(skip) }, 'If anyone has already paid, add their payment before then and they will be left out.'].filter(Boolean) })
};
