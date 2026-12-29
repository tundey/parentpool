import * as K from './calc.js';
import * as I from './install.js';
import * as store from './store-demo.js';   // store-firebase.js takes over once the screens are approved

const $ = (s, r = document) => r.querySelector(s), page = $('#page'), nav = $('#nav');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = n => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const first = p => p.name.split(' ')[0];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const METHODS = ['Zelle', 'Venmo', 'Other'];
const FIRST_YEAR = 2026, thisYear = new Date().getFullYear();
$('#foot').innerHTML = `ParentPool © ${thisYear > FIRST_YEAR ? FIRST_YEAR + '–' + thisYear : FIRST_YEAR} <a href="mailto:tundey@gmail.com">Tundey Akinsanya</a>`;

let user = null, pool = null;
const person = id => [...pool.contributors, ...pool.recipients].find(p => p.id === id);
const kindOf = id => pool.recipients.some(p => p.id === id) ? 'recipients' : 'contributors';

/* ---------- small shared pieces ---------- */
let toastTimer;
function toast(t) { $('#toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').textContent = '', 4200); }
const LOGO = `<img class="day" src="img/logo.svg" alt="ParentPool"><img class="night" src="img/logo-light.svg" alt="ParentPool">`;
const opt = (v, t, now) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(t)}</option>`;

// Opens a form in a dialog. onSave gets the form's values, and anything it throws is shown in place.
function form({ title, body, save, onSave, danger = false, ready }) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form novalidate><h2>${esc(title)}</h2>${body}<p class="err" role="alert"></p><div class="actions"><button type="button" class="cancel">${save ? 'Cancel' : 'Done'}</button>${save ? `<button class="${danger ? 'danger' : 'go'}">${esc(save)}</button>` : ''}</div></form>`;
  document.body.append(d); d.showModal();
  const f = $('form', d), err = $('.err', d), close = () => { d.close(); d.remove(); };
  d.addEventListener('cancel', e => { e.preventDefault(); close(); }); $('.cancel', d).onclick = close;
  f.onsubmit = async e => {
    e.preventDefault(); if (!save) return;
    const bad = [...f.elements].find(x => !x.checkValidity());
    if (bad) { err.textContent = `${bad.closest('label')?.firstChild.textContent.trim() || 'A field'}: ${bad.validationMessage}`; bad.focus(); return; }
    const b = $('.actions button:last-child', d); err.textContent = ''; b.disabled = true;
    try { await onSave(Object.fromEntries(new FormData(f))); close(); } catch (x) { console.error(x); err.textContent = x?.message || 'Something went wrong. Nothing was saved.'; }
    b.disabled = false;
  };
  ready?.(f);
}
async function reload(msg) { pool = await store.getPool(); route(); if (msg) toast(msg); }

/* ---------- pictures ---------- */
// One marker for each contributor, floating on the pool: filled once they have paid for this month.
function poolArt(paid) {
  const n = paid.length, y = x => 150 - 15 * Math.sin((x - 20) / 600 * Math.PI * 4);
  // The wave rises from the bottom edge, so it has no hard side and stays clear of the words.
  const wave = 'M-14 266C34 240 44 135 95 135' + Array.from({ length: 54 }, (_, i) => { const x = 100 + i * 10; return `L${x} ${y(x).toFixed(1)}`; }).join('');
  return `<svg viewBox="0 0 600 232" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><g class="rise"><path d="${wave}V270H-10Z" fill="var(--deep)"/><path d="${wave}" fill="none" stroke="var(--orange)" stroke-width="16" stroke-linejoin="round"/>
  ${paid.map((ok, i) => { const x = 200 + 340 * (n === 1 ? .5 : i / (n - 1)); return `<circle cx="${x}" cy="${y(x).toFixed(1)}" r="14" fill="${ok ? '#fff' : 'var(--band)'}" stroke="#fff" stroke-width="5"/>`; }).join('')}</g></svg>`;
}
// The linked o's from the logo, floating in the pool.
function doorArt() {
  const R = 104, w = 52, d = 2 * R, cx = 300 - d / 2, cy = 372;
  const ring = (x, s, c) => `<circle cx="${x}" cy="${cy}" r="${R}" fill="none" stroke="${c}" stroke-width="${s}"/>`;
  const wave = (y, a, p) => `M-20 ${y}` + Array.from({ length: 34 }, (_, i) => { const x = -20 + i * 20; return `L${x} ${(y - a * Math.sin(x / 300 * Math.PI + p)).toFixed(1)}`; }).join('') + 'V800H-20Z';
  const o = 'var(--orange)', b = 'var(--band)', gap = w + 22;
  return `<svg viewBox="0 0 600 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><clipPath id="low"><rect y="${cy}" width="600" height="400"/></clipPath><clipPath id="high"><rect width="600" height="${cy + .5}"/></clipPath></defs>
  <g class="rise">${ring(cx, w, o)}<g clip-path="url(#low)">${ring(cx + d, gap, b)}</g>${ring(cx + d, w, o)}<g clip-path="url(#high)">${ring(cx, gap, b)}${ring(cx, w, o)}</g>${[cx - R, cx + R, cx + d + R].map(x => `<rect x="${x - w / 2 + .3}" y="${cy - 2}" width="${w - .6}" height="4" fill="${o}"/>`).join('')}</g>
  <path d="${wave(446, 16, 0)}" fill="#14606d"/><path d="${wave(500, 18, 1.8)}" fill="#0f525e"/><path d="${wave(572, 20, 3.4)}" fill="var(--deep)"/></svg>`;
}

/* ---------- navigation ---------- */
const MODES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];
function drawNav(view) {
  const letters = user.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('');
  nav.innerHTML = `${store.demo ? `<div class="preview"><span>Preview with a made-up family, seen as ${user.admin ? 'an admin' : 'a family member'}. Nothing is saved.</span><button class="text swap">See it as ${user.admin ? 'a family member' : 'an admin'}</button></div>` : ''}
  <div class="wrap"><a href="#dashboard" aria-label="ParentPool dashboard">${LOGO}</a>
  <nav aria-label="Main">${[['dashboard', 'Dashboard'], ['history', 'History']].map(([h, t]) => `<a href="#${h}"${h === view ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  <div class="menu"><button aria-expanded="false" aria-label="${esc(user.name)}, account menu"><span class="face" aria-hidden="true">${esc(letters)}</span><span class="myname">${esc(user.name)}</span><svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 1.500l5 5 5-5"/></svg></button>
  <div class="drop" hidden><p class="small muted">${esc(user.email)}</p><div class="modes" role="group" aria-label="Colors">Colors<span>${MODES.map(([k, t]) => `<button data-pick="${k}" aria-pressed="${k === window.colors.get()}">${t}</button>`).join('')}</span></div>${I.installed() ? '' : '<button class="inst">Install app</button>'}<button class="out">Log out</button></div></div></div>`;
  const b = $('.menu>button', nav), m = $('.drop', nav), show = on => { m.hidden = !on; b.setAttribute('aria-expanded', on); };
  b.onclick = () => show(m.hidden);
  nav.querySelectorAll('[data-pick]').forEach(x => x.onclick = () => { window.colors.set(x.dataset.pick); nav.querySelectorAll('[data-pick]').forEach(y => y.setAttribute('aria-pressed', y === x)); });
  if ($('.inst', nav)) $('.inst', nav).onclick = () => { show(false); installApp(); };
  if ($('.swap', nav)) $('.swap', nav).onclick = () => store.signIn(user.admin ? 'member' : 'admin');
  $('.out', nav).onclick = () => store.signOut();
}
const closeMenu = () => { const m = $('.drop'); if (m && !m.hidden) { m.hidden = true; $('.menu>button').setAttribute('aria-expanded', false); } };
addEventListener('click', e => { if (!e.target.closest('.menu')) closeMenu(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
async function installApp() {
  const steps = await I.install(); if (!steps) return;
  form({ title: 'Install ParentPool', body: `<p>${store.demo ? 'The live app will install like this. This preview cannot.' : 'ParentPool opens from its own icon, like any other app.'}</p><ol>${steps.map(s => `<li>${s}</li>`).join('')}</ol>` });
}

/* ---------- sign in ---------- */
function login() {
  nav.innerHTML = '';
  const G = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.500c3.500 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.600c0-1.600-.2-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.700 7.200l7.700 6C44.400 38 47 31.800 47 24.600z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 010-9.200l-8-6.200a24 24 0 000 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';
  page.innerHTML = `<div class="door"><div class="side">${LOGO.replaceAll('class="', 'class="logo ')}<h1>Looking after our parents, together</h1><p>See what everyone has put in, what has been sent, and what is left in the pool.</p>
  <button class="google">${G}Sign in with Google</button><p class="small muted">Only family members on the approved list can sign in.</p>
  ${store.demo ? `<div class="look"><h2>Preview</h2><p>Look around with a made-up family. Nothing is saved.</p><ul><li><button data-as="admin">Sam, an admin<small>Records payments and sends reminders</small></button></li><li><button data-as="member">Renee, a family member<small>Can look, but not change anything</small></button></li></ul></div>` : ''}</div>
  <div class="art">${doorArt()}</div></div>`;
  $('.google', page).onclick = () => store.signIn('admin');
  page.querySelectorAll('[data-as]').forEach(b => b.onclick = () => store.signIn(b.dataset.as));
}

/* ---------- dashboard ---------- */
const strip = (p, word) => {
  const months = K.lastMonths(K.monthOf(), 6), paid = K.monthTotals(p);
  return `<div class="strip" role="img" aria-label="${esc(months.map(m => `${K.monthName(m)}: ${paid[m] ? money(paid[m]) + ' ' + word : 'nothing'}`).join(', '))}">${months.map((m, i) => `<span class="${paid[m] ? 'yes' : ''}${i === 5 ? ' now' : ''}"><i></i>${K.monthName(m).slice(0, 3)}</span>`).join('')}</div>`;
};
function row(p, kind) {
  const last = K.lastPayment(p), behind = K.monthsBehind(p), giving = kind === 'contributors';
  const status = !behind ? (giving ? 'Paid up' : 'Sent') : !last ? (giving ? 'No payments yet' : 'Nothing sent yet') : giving ? `${plural(behind, 'month')} due` : `${plural(behind, 'month')} to send`;
  return `<li class="row"><div><h3><a href="#history-${esc(p.id)}">${esc(p.name)}</a></h3><p class="small muted">${last ? `${money(last.amount)} ${giving ? 'on' : 'sent'} ${K.dayText(last.date)}${last.method === 'Other' ? '' : ' by ' + esc(last.method)}` : 'No payments recorded'}</p></div>
  ${strip(p, giving ? 'paid' : 'sent')}<div><span class="st${behind ? ' wait' : ''}">${status}</span></div>
  ${user.admin ? `<div class="actions">${giving ? `${behind && p.email ? `<button data-remind="${esc(p.id)}">Remind</button>` : ''}<button data-add="${esc(p.id)}">Add payment</button>` : `<button data-add="${esc(p.id)}">Send allowance</button>`}</div>` : ''}</li>`;
}
function dashboard() {
  const now = K.monthOf(), givers = K.inOrder(pool.contributors), takers = K.inOrder(pool.recipients), late = givers.filter(p => K.monthsBehind(p)), unsent = takers.filter(p => K.monthsBehind(p));
  const said = [
    !givers.length ? '' : !late.length ? `Everyone has contributed for ${K.monthName(now)}.` : late.length === givers.length ? `No one has contributed for ${K.monthName(now)} yet.` : `Still waiting on ${K.listNames(late.map(first))} for ${K.monthName(now)}.`,
    !takers.length ? '' : unsent.length ? `Allowances for ${K.listNames(unsent.map(first))} have not been sent this month.` : 'This month’s allowances have been sent.'].join(' ');
  page.innerHTML = `<div class="band${user.admin ? '' : ' view'}">${poolArt(givers.map(p => !K.monthsBehind(p)))}<div class="wrap"><h1>${money(K.cashOnHand(pool))} in the pool</h1><p>${esc(said)}</p>
  ${user.admin ? '<div class="actions"><button class="go" data-new="contributors">Add a contribution</button><button data-new="recipients">Send an allowance</button></div>' : ''}</div></div>
  <div class="wrap${user.admin ? '' : ' view'}"><section><div class="head"><h2>Contributors</h2><p class="muted">${givers.length - late.length} of ${givers.length} paid for ${K.monthName(now)}</p></div>${givers.length ? `<ul class="rows">${givers.map(p => row(p, 'contributors')).join('')}</ul>` : '<p class="empty">No contributors yet.</p>'}</section>
  <section><div class="head"><h2>Allowances</h2><p class="muted">${takers.length - unsent.length} of ${takers.length} sent for ${K.monthName(now)}</p></div>${takers.length ? `<ul class="rows">${takers.map(p => row(p, 'recipients')).join('')}</ul>` : '<p class="empty">No recipients yet.</p>'}</section>
  <section><div class="head"><h2>Latest payments</h2><a href="#history">See all payments</a></div>${log(K.allPayments(pool).slice(0, 5), false)}</section></div>`;
  wire();
}

/* ---------- history ---------- */
function log(list, edit) {
  if (!list.length) return '<p class="empty">No payments recorded.</p>';
  return `<table class="log"><thead><tr><th>Date</th><th>Person</th><th>For</th><th>Method</th><th>Notes</th><th class="num">Amount</th>${edit ? '<th><span class="sr">Actions</span></th>' : ''}</tr></thead><tbody>${list.map(x => `<tr><td>${K.dayText(x.date)}</td><td class="who">${esc(x.person.name)}</td><td data-l="For">${K.monthYear(x.month)}</td><td>${esc(x.method)}</td><td class="note-cell">${esc(x.notes)}</td><td class="num${x.kind === 'contributors' ? ' in' : ''}">${x.kind === 'contributors' ? '+' : '−'}${money(x.amount)}</td>${edit ? `<td class="do"><div class="actions"><button class="text" data-edit="${esc(x.id)}" aria-label="Edit ${esc(x.person.name)}, ${K.monthYear(x.month)}">Edit</button><button class="text" data-delete="${esc(x.id)}" aria-label="Delete ${esc(x.person.name)}, ${K.monthYear(x.month)}">Delete</button></div></td>` : ''}</tr>`).join('')}</tbody></table>`;
}
function history(id) {
  const p = id && person(id), list = K.allPayments(pool).filter(x => !p || x.person.id === p.id);
  const into = K.total(list.filter(x => x.kind === 'contributors')), out = K.total(list.filter(x => x.kind === 'recipients'));
  page.innerHTML = `<div class="wrap"><section><div class="head"><h1>${p ? esc(p.name) : 'All payments'}</h1><label class="pick">Show<select id="who">${opt('', 'Everyone', id || '')}<optgroup label="Contributors">${K.inOrder(pool.contributors).map(x => opt(x.id, x.name, id)).join('')}</optgroup><optgroup label="Allowances">${K.inOrder(pool.recipients).map(x => opt(x.id, x.name, id)).join('')}</optgroup></select></label></div>
  <ul class="facts">${!p || into ? `<li><b>${money(into)}</b>contributed</li>` : ''}${!p || out ? `<li><b>${money(out)}</b>sent in allowances</li>` : ''}${p ? `<li><b>${list.length}</b>${list.length === 1 ? 'payment' : 'payments'}</li>` : `<li><b>${money(into - out)}</b>left in the pool</li>`}</ul>${log(list, user.admin)}</section></div>`;
  $('#who').onchange = e => { location.hash = e.target.value ? 'history-' + e.target.value : 'history'; };
  wire();
}

/* ---------- payments ---------- */
const letters = {
  receipt: (p, x) => ({ to: p, subject: 'ParentPool: contribution received', text: [`Hello ${first(p)},`, `Your contribution of ${money(x.amount)} for ${K.monthYear(x.month)} was received on ${K.dayText(x.date)}.`, 'Thank you for supporting the parents!'] }),
  sent: (p, to, x) => ({ to: p, subject: 'ParentPool: allowance sent', text: [`Hello ${first(p)},`, `The ${K.monthYear(x.month)} allowance of ${money(x.amount)} was sent to ${to.name} on ${K.dayText(x.date)}.`, 'Thank you for supporting the parents!'] }),
  reminder: p => { const last = K.lastPayment(p); return { to: p, subject: 'ParentPool: contribution reminder', text: [`Hello ${first(p)},`, `Please send your contribution for ${K.monthYear(K.nextMonth(p))}.${last ? ` Your last one was for ${K.monthYear(last.month)}, received on ${K.dayText(last.date)}.` : ''}`, 'Thank you for supporting the parents!'] }; }
};
const mailed = n => store.demo ? ` In the live app, ${n === 1 ? 'an email' : plural(n, 'email')} would go out now.` : ` ${plural(n, 'email')} sent.`;

// Adds a payment, or edits one. Months carry their year, so a January payment made in December is saved for the right January.
function paymentForm(kind, id, old) {
  const giving = kind === 'contributors', people = K.inOrder(pool[kind]), now = K.monthOf();
  if (!people.length) return toast(giving ? 'There are no contributors yet.' : 'There are no recipients yet.');
  const start = id || (people.find(p => K.monthsBehind(p)) || people[0]).id;
  const months = m => { const list = K.lastMonths(K.addMonths(now, 12), 25); if (!list.includes(m)) list.push(m); return list.sort().map(x => opt(x, `${K.monthName(x).slice(0, 3)} ${x.slice(0, 4)}`, m)).join(''); };
  form({
    title: old ? 'Edit payment' : giving ? 'Add a contribution' : 'Send an allowance', save: old ? 'Save changes' : giving ? 'Save contribution' : 'Save allowance',
    body: `${giving || old ? '' : '<p class="muted">Send the money with your bank or payment app, then record it here.</p>'}<div class="fields"><label class="wide">${giving ? 'From' : 'To'}<select name="who" ${old ? 'disabled' : ''}>${people.map(p => opt(p.id, p.name, start)).join('')}</select></label>
    <label>For the month of<select name="month"></select></label><label>${giving ? 'Date received' : 'Date sent'}<input type="date" name="date" required max="${K.dayOf()}" value="${old?.date || K.dayOf()}"></label>
    <label>Amount<span class="money"><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required></span></label><label>Method<select name="method"></select></label>
    <label class="wide">Notes (optional)<input name="notes" maxlength="200" value="${esc(old?.notes)}"></label></div><p class="note"></p>
    ${old ? '' : `<label class="check"><input type="checkbox" name="mail" checked><span></span></label>`}`,
    ready: f => {
      const fill = () => {
        const p = person(f.who.value), last = K.lastPayment(p);
        f.month.innerHTML = months(old?.month || K.nextMonth(p)); f.amount.value = old?.amount ?? last?.amount ?? '';
        const m = old?.method || p.method || 'Zelle'; f.method.innerHTML = METHODS.map(x => opt(x, x, m)).join('');
        if (!old) { $('.check', f).hidden = giving && !p.email; $('.check span', f).textContent = giving ? `Email ${first(p)} a confirmation` : 'Email the contributors'; }
        check();
      };
      const check = () => {
        const p = person(f.who.value), left = K.cashOnHand(pool) + (old ? Number(old.amount) : 0) - Number(f.amount.value || 0), twice = K.monthTotals(p)[f.month.value] && f.month.value !== old?.month;
        $('.note', f).textContent = twice ? `${first(p)} already has a payment for ${K.monthYear(f.month.value)}.` : !giving && left < 0 ? `This is ${money(-left)} more than the pool has.` : '';
      };
      f.who.onchange = fill; f.addEventListener('input', check); fill();
    },
    onSave: async v => {
      const p = person(old ? start : v.who), x = { ...(old ? { id: old.id } : {}), month: v.month, date: v.date, amount: Number(v.amount), method: v.method, notes: v.notes.trim() };
      await store.savePayment(kind, p.id, x);
      let n = 0;
      if (v.mail) {
        const list = giving ? (p.email ? [letters.receipt(p, x)] : []) : pool.contributors.filter(c => c.email).map(c => letters.sent(c, p, x));
        // The payment is already saved here, so a failed email must not look like a failed save.
        try { n = list.length ? await store.sendEmails(list) : 0; } catch (e) { console.error(e); await reload('Payment saved, but the email could not be sent.'); return; }
      }
      await reload(`${old ? 'Changes saved.' : giving ? `${first(p)}’s contribution saved.` : `${first(p)}’s allowance saved.`}${n ? mailed(n) : ''}`);
    }
  });
}
function remind(id) {
  const p = person(id), m = letters.reminder(p);
  form({ title: `Remind ${first(p)}`, save: 'Send reminder', body: `<p class="muted">This goes to ${esc(p.email)}.</p><div class="letter"><b>${esc(m.subject)}</b>${m.text.map(t => `<p>${esc(t)}</p>`).join('')}</div>`,
    onSave: async () => { await store.sendEmails([m]); toast(store.demo ? `In the live app, ${first(p)} would get this email now.` : `Reminder sent to ${first(p)}.`); } });
}
function wire() {
  const on = (key, fn) => page.querySelectorAll(`[data-${key}]`).forEach(b => b.onclick = () => fn(b.dataset[key]));
  const pay = id => K.allPayments(pool).find(x => x.id === id);
  on('new', kind => paymentForm(kind)); on('add', id => paymentForm(kindOf(id), id)); on('remind', remind);
  on('edit', id => { const x = pay(id); paymentForm(x.kind, x.person.id, x); });
  on('delete', id => { const x = pay(id); form({ title: 'Delete this payment?', save: 'Delete payment', danger: true, body: `<p>${esc(x.person.name)}, ${money(x.amount)} for ${K.monthYear(x.month)}. The pool balance will change. This cannot be undone.</p>`, onSave: async () => { await store.deletePayment(x.kind, x.person.id, x.id); await reload('Payment deleted.'); } }); });
}

/* ---------- start ---------- */
let last = '';
function route() {
  if (!user) return login();
  const hash = location.hash.slice(1), [view, id] = [hash.split('-')[0], hash.split('-').slice(1).join('-')], now = view === 'history' ? 'history' : 'dashboard';
  drawNav(now);
  now === 'history' ? history(id && person(id) ? id : '') : dashboard();
  if (last && last !== hash) { scrollTo(0, 0); page.focus({ preventScroll: true }); }
  last = hash || 'dashboard';
}
addEventListener('hashchange', route);
store.onUser(async u => {
  const fresh = !!u && !user; user = u;
  if (u) pool = await store.getPool(); else last = '';
  route(); if (fresh) scrollTo(0, 0);
});
