// Every email ParentPool sends. The app shows these as previews and the email functions send them, so both always match.
import { dayText, lastPayment, monthList, monthOf, monthYear, openMonths } from './calc.js';
export const money = n => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const first = p => p.name.split(' ')[0];
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const letters = {
  receipt: (p, x) => ({ to: p, subject: 'ParentPool: contribution received', text: [`Hello ${first(p)},`, `Your contribution of ${money(x.amount)} for ${monthYear(x.month)} was received on ${dayText(x.date)}.`, 'Thank you for supporting the parents!'] }),
  sent: (p, to, x) => ({ to: p, subject: 'ParentPool: allowance sent', text: [`Hello ${first(p)},`, `The ${monthYear(x.month)} allowance of ${money(x.amount)} was sent to ${to.name} on ${dayText(x.date)}.`, 'Thank you for supporting the parents!'] }),
  reminder: (p, pay, note, now = monthOf()) => {
    const last = lastPayment(p), open = openMonths(p, now);
    return { to: p, subject: 'ParentPool: contribution reminder', text: [`Hello ${first(p)},`,
      `This is a friendly reminder that your ${open.length > 1 ? 'contributions' : 'contribution'} for ${monthList(open)} ${open.length > 1 ? 'have' : 'has'} not been recorded yet.${last ? ` Your last one was ${money(last.amount)} for ${monthYear(last.month)}, received on ${dayText(last.date)}.` : ''}`,
      note, pay && `How to pay:\n${pay}`, 'If you have already sent it, please let us know.', 'Thank you for supporting the parents!'].filter(Boolean) };
  },
  summary: ({ send, skip }, month) => ({ subject: `ParentPool: ${send.length ? plural(send.length, 'reminder') + ' sent' : 'no reminders needed'}`, text: [
    send.length ? `Reminded today:\n${send.map(p => `${p.name}, for ${monthList(openMonths(p, month))}`).join('\n')}` : skip.length ? 'No reminders were sent today.' : `Everyone has contributed for ${monthYear(month)}.`,
    skip.length ? `Not reminded:\n${skip.map(x => `${x.person.name}, ${x.why}`).join('\n')}` : '', send.length ? 'If someone has already paid, add their payment so they are not reminded again.' : ''].filter(Boolean) }),
  heads: ({ send, skip }, month, time) => ({ subject: `ParentPool: ${plural(send.length, 'reminder')} going out tomorrow`, text: [
    `Tomorrow at ${time}, these people will be reminded about ${monthYear(month)}:\n${send.map(p => p.name).join('\n')}`,
    skip.length ? `Will not be reminded:\n${skip.map(x => `${x.person.name}, ${x.why}`).join('\n')}` : '', 'If anyone has already paid, add their payment before then and they will be left out.'].filter(Boolean) })
};
