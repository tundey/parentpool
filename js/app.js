import * as K from './calc.js';
import * as I from './install.js';
import * as B from './backup.js';
import * as R from './remind.js';
import { html as mailHtml } from './mail.js';
import { lock, unlock, isLocked, makePassword } from './lock.js';
import { letters, money, first, plural } from './letters.js';
import { firebaseConfig } from './config.js';

const $ = (s, r = document) => r.querySelector(s), page = $('#page'), nav = $('#nav');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const active = kind => K.inOrder(pool[kind]).filter(p => p.active !== false);
// ?preview opens the live site with the made-up family. No account is needed and nothing is saved.
const live = firebaseConfig && !new URLSearchParams(location.search).has('preview');
const source = await (live ? import('./store-firebase.js') : import('./store-demo.js')).catch(e => {
  page.innerHTML = '<p class="loading">ParentPool could not reach Firebase. Check your connection and reload the page.</p>'; throw e; });
// Changes need a connection. Without this check a save would wait silently until one returned.
const CHANGES = /^(save|delete|remove|restore|send)/;
const store = Object.fromEntries(Object.entries(source).map(([k, f]) => [k, source.demo || !CHANGES.test(k) ? f : async (...x) => {
  if (!navigator.onLine) throw new Error('You are offline. Reconnect to save this.');
  let t; const slow = new Promise((_, no) => { t = setTimeout(() => no(new Error(k === 'sendMail' ? 'This is taking longer than expected. The emails may still go out, so check before sending again.' : 'Your connection is slow. This may still save, so reload before trying again.')), k === 'sendMail' ? 70000 : 15000); });
  try { return await Promise.race([f(...x), slow]); } finally { clearTimeout(t); }
}]));
function problem(e) {
  if (/permission-denied/.test(e?.code)) return 'You do not have access to do that.';
  if (/unavailable/.test(e?.code)) return 'ParentPool could not be reached. Check your connection and try again.';
  return e?.message || 'Something went wrong. Nothing was saved.';
}
const METHODS = ['Zelle', 'Venmo', 'Other'];
const FIRST_YEAR = 2026, thisYear = new Date().getFullYear();
$('#foot').innerHTML = `ParentPool © ${thisYear > FIRST_YEAR ? FIRST_YEAR + '–' + thisYear : FIRST_YEAR} <a href="mailto:tundey@gmail.com">Tundey Akinsanya</a>`;

let user = null, pool = null, mailOff = false;
const person = id => [...pool.contributors, ...pool.recipients].find(p => p.id === id);
const kindOf = id => pool.recipients.some(p => p.id === id) ? 'recipients' : 'contributors';

/* ---------- small shared pieces ---------- */
let toastTimer;
function toast(t) { $('#toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').textContent = '', Math.max(4200, t.length * 75)); }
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
    try { await onSave(Object.fromEntries(new FormData(f)), f); close(); } catch (x) { console.error(x); err.textContent = problem(x); }
    b.disabled = false;
  };
  ready?.(f);
}
async function reload(msg) { pool = await store.getPool(); route(); if (msg) toast(msg); }

/* ---------- sending emails, or only saying what would be sent ---------- */
let onMailSwitch = () => {};
function showMailOff(off = mailOff) {
  mailOff = off; const b = $('#mailoff'); b.hidden = !(off && user?.admin); if (b.hidden) return b.replaceChildren();
  b.innerHTML = '<span>Emails are off. Nothing is being sent to anyone.</span><button class="text">Turn emails on</button>';
  $('button', b).onclick = e => { e.target.disabled = true; switchMail(false).catch(x => { console.error(x); toast(problem(x)); e.target.disabled = false; }); };
}
async function readMailOff() { if (user?.admin) try { showMailOff((await store.getSettings()).mailOff === true); } catch (e) { console.warn(e); } else showMailOff(false); }
async function switchMail(off) {
  await store.saveSettings({ mailOff: off }); showMailOff(off); onMailSwitch();
  toast(off ? 'Emails are off. You will see who would have been emailed instead.' : 'Emails are on.');
}
// Every email an admin sends goes through here. The switch is read again each time, because another admin may have changed it.
// If it cannot be read, nothing is sent.
async function sendMail(request, to, { subject }) {
  showMailOff((await store.getSettings()).mailOff === true);
  const did = mailOff ? { held: true, names: to.map(first) } : await store.sendMail(request);
  return did.held ? { ...did, subject: subject.replace('ParentPool: ', '') } : did;
}
const heldText = ({ names, subject }) => `Emails are off, so nothing was sent. “${subject}” would have gone to ${K.listNames(names)}.`;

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
  <nav aria-label="Main">${[['dashboard', 'Dashboard'], ['history', 'History'], ...(user.admin ? [['reminders', 'Reminders'], ['people', 'People'], ['backup', 'Backup']] : [])].map(([h, t]) => `<a href="#${h}"${h === view ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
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

/* ---------- offline and new versions ---------- */
if (live) I.startWorker();
const showOffline = () => { $('#offline').hidden = navigator.onLine || store.demo; };
addEventListener('online', showOffline); addEventListener('offline', showOffline); showOffline();
// Publishing to GitHub Pages replaces the text below with a fingerprint of the site and saves the same text in version.txt.
// An app left open compares the two when it comes back into view, and offers a reload if they differ.
const BUILD = '__BUILD__', stamped = /^[0-9a-f]{12}$/.test(BUILD);
let checked = Date.now(), later = 0;
async function checkUpdate() {
  if (document.hidden || !navigator.onLine || Date.now() < later || !$('#update').hidden) return;
  if (stamped) {
    if (Date.now() - checked < 60000) return;
    checked = Date.now();
    try { const r = await fetch('version.txt?check=' + checked, { cache: 'no-store' }), now = r.ok ? (await r.text()).trim() : ''; if (!/^[0-9a-f]{12}$/.test(now) || now === BUILD) return; } catch { return; }
  } else if (firebaseConfig || !user) return;   // the preview shows a sample of the message
  $('#update').innerHTML = '<span>New version available</span><button class="go">Reload</button><button class="text">Later</button>'; $('#update').hidden = false;
  $('#update .go').onclick = () => location.reload();
  $('#update .text').onclick = () => { $('#update').hidden = true; later = Date.now() + 4 * 36e5; };
}
document.addEventListener('visibilitychange', checkUpdate); addEventListener('online', checkUpdate); setInterval(checkUpdate, 15 * 6e4);

/* ---------- sign in ---------- */
function login(why = '') {
  nav.innerHTML = '';
  const G = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.500c3.500 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.600c0-1.600-.2-3.100-.4-4.600H24v9h12.900c-.6 3-2.200 5.500-4.700 7.200l7.700 6C44.400 38 47 31.800 47 24.600z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 010-9.200l-8-6.200a24 24 0 000 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';
  page.innerHTML = `<div class="door"><div class="side">${LOGO.replaceAll('class="', 'class="logo ')}<h1>Looking after our parents, together</h1><p>See what everyone has put in, what has been sent, and what is left in the pool.</p>
  <button class="google">${G}Sign in with Google</button><p class="small muted">Only family members on the approved list can sign in.</p><p class="err" role="alert">${esc(why)}</p>
  ${store.demo ? `<div class="look"><h2>Preview</h2><p>Look around with a made-up family. Nothing is saved.</p><ul><li><button data-as="admin">Sam, an admin<small>Records payments and sends reminders</small></button></li><li><button data-as="member">Renee, a family member<small>Can look, but not change anything</small></button></li></ul></div>` : ''}</div>
  <div class="art">${doorArt()}</div></div>`;
  $('.google', page).onclick = async () => { const err = $('.door .err'); err.textContent = ''; try { await store.signIn('admin'); } catch (e) { console.error(e); err.textContent = problem(e); } };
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
  return `<li class="row"><div><h3><a href="#history-${esc(p.id)}">${esc(p.name)}</a></h3><p class="small muted">${last ? `${money(last.amount)} ${giving ? 'on' : 'sent'} ${K.dayText(last.date)}${last.method === 'Other' ? '' : ' by ' + esc(last.method)}` : 'No payments recorded'}</p>${user.admin && giving && behind && p.reminded ? `<p class="small muted">Reminded ${ago(p.reminded)}</p>` : ''}</div>
  ${strip(p, giving ? 'paid' : 'sent')}<div><span class="st${behind ? ' wait' : ''}">${status}</span></div>
  ${user.admin ? `<div class="actions">${giving ? `${behind && p.email ? `<button data-remind="${esc(p.id)}">Remind</button>` : ''}<button data-add="${esc(p.id)}">Add payment</button>` : `<button data-add="${esc(p.id)}">Send allowance</button>`}</div>` : ''}</li>`;
}
function dashboard() {
  const now = K.monthOf(), givers = active('contributors'), takers = active('recipients'), late = givers.filter(p => K.monthsBehind(p)), unsent = takers.filter(p => K.monthsBehind(p));
  const said = [
    !givers.length ? '' : !late.length ? `Everyone has contributed for ${K.monthName(now)}.` : late.length === givers.length ? `No one has contributed for ${K.monthName(now)} yet.` : `Still waiting on ${K.listNames(late.map(first))} for ${K.monthName(now)}.`,
    !takers.length ? '' : unsent.length ? `${unsent.length > 1 ? `Allowances for ${K.listNames(unsent.map(first))} have` : `${first(unsent[0])}’s allowance has`} not been sent this month.` : 'This month’s allowances have been sent.'].join(' ');
  page.innerHTML = `<div class="band${user.admin ? '' : ' view'}">${poolArt(givers.map(p => !K.monthsBehind(p)))}<div class="wrap"><h1>${money(K.cashOnHand(pool))} in the pool</h1><p>${esc(said)}</p>
  ${user.admin ? '<div class="actions"><button class="go" data-new="contributors">Add a contribution</button><button data-new="recipients">Send allowances</button></div>' : ''}</div></div>
  <div class="wrap${user.admin ? '' : ' view'}"><section><div class="head"><h2>Contributors</h2><div class="actions"><p class="muted">${givers.length - late.length} of ${givers.length} paid for ${K.monthName(now)}</p>${user.admin && late.filter(p => p.email).length > 1 ? `<button data-remindall="1">Remind ${late.filter(p => p.email).length} people</button>` : ''}</div></div>${givers.length ? `<ul class="rows">${givers.map(p => row(p, 'contributors')).join('')}</ul>` : `<p class="empty">No contributors yet.${user.admin ? ` <a href="#people">Add people</a>${pool.recipients.length ? '' : ', or <a href="#backup">bring over your existing data</a>'}` : ''}</p>`}</section>
  <section><div class="head"><h2>Allowances</h2><p class="muted">${takers.length - unsent.length} of ${takers.length} sent for ${K.monthName(now)}</p></div>${takers.length ? `<ul class="rows">${takers.map(p => row(p, 'recipients')).join('')}</ul>` : `<p class="empty">No one receives an allowance yet.${user.admin ? ' <a href="#people">Add people</a>' : ''}</p>`}</section>
  <section><div class="head"><h2>Recent activity</h2><a href="#history">See all activity</a></div>${log(K.allPayments(pool).slice(0, 5), false)}</section></div>`;
  wire();
}

/* ---------- history ---------- */
function log(list, edit) {
  if (!list.length) return '<p class="empty">Nothing recorded yet.</p>';
  return `<table class="log"><thead><tr><th>Date</th><th>Person</th><th>For</th><th>Method</th><th>Notes</th><th class="num">Amount</th>${edit ? '<th><span class="sr">Actions</span></th>' : ''}</tr></thead><tbody>${list.map(x => `<tr><td>${K.dayText(x.date)}</td><td class="who">${esc(x.person.name)}</td><td data-l="For">${K.monthYear(x.month)}</td><td>${esc(x.method)}</td><td class="note-cell">${esc(x.notes)}</td><td class="num ${x.kind === 'contributors' ? 'in' : 'out'}">${x.kind === 'contributors' ? '+' : '−'}${money(x.amount)}</td>${edit ? `<td class="do"><div class="actions"><button class="text" data-edit="${esc(x.id)}" aria-label="Edit ${esc(x.person.name)}, ${K.monthYear(x.month)}">Edit</button><button class="text" data-delete="${esc(x.id)}" aria-label="Delete ${esc(x.person.name)}, ${K.monthYear(x.month)}">Delete</button></div></td>` : ''}</tr>`).join('')}</tbody></table>`;
}
function history(id) {
  const p = id && person(id), list = K.allPayments(pool).filter(x => !p || x.person.id === p.id);
  const into = K.total(list.filter(x => x.kind === 'contributors')), out = K.total(list.filter(x => x.kind === 'recipients'));
  page.innerHTML = `<div class="wrap"><section><div class="head"><h1>${p ? esc(p.name) : 'All activity'}</h1><label class="pick">Show<select id="who">${opt('', 'Everyone', id || '')}<optgroup label="Contributors">${K.inOrder(pool.contributors).map(x => opt(x.id, x.name, id)).join('')}</optgroup><optgroup label="Allowances">${K.inOrder(pool.recipients).map(x => opt(x.id, x.name, id)).join('')}</optgroup></select></label></div>
  <ul class="facts">${!p || into ? `<li><b>${money(into)}</b>contributed</li>` : ''}${!p || out ? `<li><b>${money(out)}</b>sent in allowances</li>` : ''}${p ? `<li><b>${list.length}</b>${list.length === 1 ? 'payment' : 'payments'}</li>` : `<li><b>${money(into - out)}</b>left in the pool</li>`}</ul>${log(list, user.admin)}</section></div>`;
  $('#who').onchange = e => { location.hash = e.target.value ? 'history-' + e.target.value : 'history'; };
  wire();
}

/* ---------- payments ---------- */
// Shows an email exactly as it is sent. It sits in its own shadow root, so the app's styles cannot change it.
function showMail(box, m) {
  box.innerHTML = '<p class="small"><span class="muted">Subject:</span> <b></b></p><div class="paper"></div>'; $('b', box).textContent = m.subject;
  $('.paper', box).attachShadow({ mode: 'open' }).innerHTML = mailHtml(m, f => 'img/' + f);
}
const mailed = ({ sent, failed, ...did }) => did.held ? ' ' + heldText(did) : store.demo ? ` In the live app, ${sent === 1 ? 'an email' : plural(sent, 'email')} would go out now.` : `${sent ? ` ${plural(sent, 'email')} sent.` : ''}${failed.length ? ` The email to ${K.listNames(failed)} could not be sent.` : ''}`;

const monthOptions = m => { const list = K.lastMonths(K.addMonths(K.monthOf(), 12), 25); if (!list.includes(m)) list.push(m); return list.sort().map(x => opt(x, `${K.monthName(x).slice(0, 3)} ${x.slice(0, 4)}`, m)).join(''); };
// Records allowances for one parent or several at once. Those saved together go out in a single email.
function allowanceForm(only) {
  const list = active('recipients'), unsent = list.filter(p => K.monthsBehind(p)).map(p => p.id);
  if (!list.length) { location.hash = 'people'; return toast('Add someone who receives an allowance first.'); }
  const on = only || (unsent.length ? unsent : list.map(p => p.id)), start = list.filter(p => on.includes(p.id)).map(p => K.nextMonth(p)).sort()[0];
  form({
    title: 'Send allowances', save: 'Save',
    body: `<p class="muted">Send the money with your bank or payment app, then record it here.</p>
    <div class="fields"><label>For the month of<select name="month">${monthOptions(start)}</select></label><label>Date sent<input type="date" name="date" required max="${K.dayOf()}" value="${K.dayOf()}"></label></div>
    <div class="gives">${list.map(p => { const last = K.lastPayment(p), m = p.method || 'Zelle'; return `<div class="give" data-give="${esc(p.id)}"><label class="check"><input type="checkbox" name="to" value="${esc(p.id)}"${on.includes(p.id) ? ' checked' : ''}><span><b>${esc(p.name)}</b><small>${last ? `Last sent ${money(last.amount)} for ${K.monthText(last.month)}` : 'Nothing sent yet'}</small></span></label>
      <label>Amount<span class="money"><input class="amt" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${esc(last?.amount ?? '')}" aria-label="Amount for ${esc(p.name)}"></span></label><label>Method<select class="how" aria-label="Method for ${esc(p.name)}">${methods(m).map(x => opt(x, x, m)).join('')}</select></label></div>`; }).join('')}</div>
    <p class="sums"><span><b class="all"></b> total</span><span><b class="left"></b> left in the pool</span></p><p class="note"></p>
    <label>Notes (optional)<input name="notes" maxlength="200"></label><label class="check"><input type="checkbox" name="mail" checked><span class="mailtext"></span></label>`,
    ready: f => {
      const row = id => f.querySelector(`[data-give="${CSS.escape(id)}"]`);
      f.chosen = () => list.filter(p => $('[name=to]', row(p.id)).checked).map(p => ({ p, amount: Number($('.amt', row(p.id)).value || 0), method: $('.how', row(p.id)).value }));
      const show = () => {
        list.forEach(p => { const off = !$('[name=to]', row(p.id)).checked; row(p.id).classList.toggle('off', off); $('.amt', row(p.id)).disabled = $('.how', row(p.id)).disabled = off; });
        const got = f.chosen(), all = got.reduce((n, x) => n + Math.round(x.amount * 100), 0) / 100, left = Math.round((K.cashOnHand(pool) - all) * 100) / 100, twice = got.filter(x => K.monthTotals(x.p)[f.month.value]).map(x => first(x.p));
        $('.all', f).textContent = money(all); $('.left', f).textContent = money(left);
        $('.note', f).textContent = [twice.length ? `${K.listNames(twice)} already ${twice.length > 1 ? 'have' : 'has'} an allowance for ${K.monthYear(f.month.value)}.` : '', left < 0 ? `This is ${money(-left)} more than the pool has.` : ''].filter(Boolean).join(' ');
        $('.go', f).textContent = got.length > 1 ? `Save ${got.length} allowances` : 'Save allowance'; $('.go', f).disabled = !got.length;
        $('.mailtext', f).textContent = got.length > 1 ? `Send the contributors one email about ${got.length === 2 ? 'both' : 'all of them'}` : 'Email the contributors';
      };
      f.addEventListener('input', show); show();
    },
    onSave: async (v, f) => {
      const got = f.chosen(), ids = await store.savePayments('recipients', got.map(x => ({ personId: x.p.id, payment: { month: v.month, date: v.date, amount: x.amount, method: x.method, notes: v.notes.trim() } })));
      const items = ids.map((paymentId, i) => ({ personId: got[i].p.id, paymentId })); let mail = '';
      // The allowances are already saved here, so a failed email must not look like a failed save.
      if (v.mail && active('contributors').some(c => c.email)) try { mail = mailed(await sendMail({ type: 'sent', ...(items.length > 1 ? { items } : items[0]) }, active('contributors').filter(c => c.email), letters.sent(got[0].p, got.map(g => ({ to: g.p, x: { ...v, amount: g.amount } }))))); } catch (e) { console.error(e); mail = ' The email could not be sent.'; }
      await reload(`${got.length > 1 ? `Allowances for ${K.listNames(got.map(x => first(x.p)))}` : `${first(got[0].p)}’s allowance`} saved.${mail}`);
    }
  });
}
// Adds a contribution, or edits any payment. Months carry their year, so a January payment made in December is saved for the right January.
function paymentForm(kind, id, old) {
  const giving = kind === 'contributors', people = old ? K.inOrder(pool[kind]) : active(kind), now = K.monthOf();
  if (!people.length) { location.hash = 'people'; return toast('Add a contributor first.'); }
  const start = id || (people.find(p => K.monthsBehind(p)) || people[0]).id;
  form({
    title: old ? 'Edit payment' : 'Add a contribution', save: old ? 'Save changes' : 'Save contribution',
    body: `<div class="fields"><label class="wide">${giving ? 'From' : 'To'}<select name="who" ${old ? 'disabled' : ''}>${people.map(p => opt(p.id, p.name, start)).join('')}</select></label>
    <label>For the month of<select name="month"></select></label><label>${giving ? 'Date received' : 'Date sent'}<input type="date" name="date" required max="${K.dayOf()}" value="${old?.date || K.dayOf()}"></label>
    <label>Amount<span class="money"><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required></span></label><label>Method<select name="method"></select></label>
    <label class="wide">Notes (optional)<input name="notes" maxlength="200" value="${esc(old?.notes)}"></label></div><p class="note"></p>
    ${old ? '' : `<label class="check"><input type="checkbox" name="mail" checked><span></span></label>`}`,
    ready: f => {
      const fill = () => {
        const p = person(f.who.value), last = K.lastPayment(p);
        f.month.innerHTML = monthOptions(old?.month || K.nextMonth(p)); f.amount.value = old?.amount ?? last?.amount ?? '';
        const m = old?.method || p.method || 'Zelle'; f.method.innerHTML = methods(m).map(x => opt(x, x, m)).join('');
        if (!old) { $('.check', f).hidden = !p.email; $('.check span', f).textContent = `Email ${first(p)} a confirmation`; }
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
      const paymentId = await store.savePayment(kind, p.id, x), said = old ? 'Changes saved.' : `${first(p)}’s contribution saved.`;
      let mail = '';
      // The payment is already saved here, so a failed email must not look like a failed save.
      if (v.mail && p.email) try { mail = mailed(await sendMail({ type: 'receipt', personId: p.id, paymentId }, [p], letters.receipt(p, x))); } catch (e) { console.error(e); mail = ' The email could not be sent.'; }
      await reload(said + mail);
    }
  });
}
const ago = t => { const n = Math.round((new Date(K.dayOf() + 'T12:00') - new Date(K.dayOf(new Date(t)) + 'T12:00')) / 864e5); return n < 1 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
// One person, or everyone who is behind when no id is given. The email shown is exactly what goes out.
async function remind(id) {
  const { howToPay = '' } = await store.getSettings(), late = active('contributors').filter(p => K.monthsBehind(p)), who = id ? [person(id)] : late;
  form({
    title: id ? `Remind ${first(who[0])}` : 'Remind everyone who is behind', save: 'Send',
    body: `${id ? `<p class="muted">This goes to ${esc(who[0].email)}.${who[0].reminded ? ` Last reminded ${ago(who[0].reminded)}.` : ''}</p>` : `<fieldset class="picks"><legend>Send to</legend>${who.map(p => `<label class="check"><input type="checkbox" name="to" value="${esc(p.id)}"${p.email ? ' checked' : ' disabled'}><span><b>${esc(p.name)}</b><small>${plural(K.monthsBehind(p), 'month')} due. ${!p.email ? 'No email saved. Add one on the People page.' : p.reminded ? `Last reminded ${ago(p.reminded)}.` : 'Not reminded yet.'}</small></span></label>`).join('')}</fieldset><p class="small muted">Each person gets their own email and does not see who else was reminded.</p>`}
    <label>Add a note (optional)<textarea name="note" rows="2" maxlength="500"></textarea></label>
    <label><span>How to pay <small>Saved for next time</small></span><textarea name="pay" rows="2" maxlength="300">${esc(howToPay)}</textarea></label>
    <section class="letter" aria-label="Email preview"><label class="pick">Preview for<select class="for"></select></label><div class="mail"></div></section>`,
    ready: f => {
      const chosen = () => id ? who : who.filter(p => [...f.querySelectorAll('[name=to]:checked')].some(x => x.value === p.id));
      const show = () => {
        const list = chosen(), sel = $('.for', f), p = list.find(x => x.id === sel.value) || list[0], box = $('.mail', f);
        $('.actions .go', f).textContent = list.length > 1 ? `Send ${list.length} reminders` : 'Send reminder'; $('.actions .go', f).disabled = !list.length;
        sel.innerHTML = list.map(x => opt(x.id, x.name, p.id)).join(''); $('.pick', f).hidden = list.length < 2;
        if (!p) { box.innerHTML = '<p class="muted">Choose at least one person.</p>'; return; }
        showMail(box, letters.reminder(p, f.pay.value.trim(), f.note.value.trim()));
      };
      f.addEventListener('input', show); f.chosen = chosen; show();
    },
    onSave: async (v, f) => {
      const list = f.chosen(), pay = v.pay.trim(), note = v.note.trim();
      if (pay !== howToPay) await store.saveSettings({ howToPay: pay });
      const did = await sendMail({ type: 'reminder', ids: list.map(p => p.id), note }, list, letters.reminder(list[0], pay, note)), { names: got, failed } = did;
      if (did.held) return reload(heldText(did));
      if (!got.length) throw new Error('No email could be sent. Try again in a few minutes.');
      const names = K.listNames(got);
      await reload(store.demo ? `In the live app, ${names} would get ${list.length > 1 ? 'these emails' : 'this email'} now.` : `Reminder sent to ${names}.${failed.length ? ` The email to ${K.listNames(failed)} could not be sent.` : ''}`);
    }
  });
}
function wire() {
  const on = (key, fn) => page.querySelectorAll(`[data-${key}]`).forEach(b => b.onclick = () => fn(b.dataset[key]));
  const pay = id => K.allPayments(pool).find(x => x.id === id);
  on('new', kind => kind === 'recipients' ? allowanceForm() : paymentForm(kind)); on('add', id => kindOf(id) === 'recipients' ? allowanceForm([id]) : paymentForm('contributors', id)); const nudge = id => remind(id).catch(e => { console.error(e); toast(problem(e)); }); on('remind', nudge); on('remindall', () => nudge());
  on('edit', id => { const x = pay(id); paymentForm(x.kind, x.person.id, x); });
  on('delete', id => { const x = pay(id); form({ title: 'Delete this payment?', save: 'Delete payment', danger: true, body: `<p>${esc(x.person.name)}, ${money(x.amount)} for ${K.monthYear(x.month)}. The pool balance will change. This cannot be undone.</p>`, onSave: async () => { await store.deletePayment(x.kind, x.person.id, x.id); await reload('Payment deleted.'); } }); });
}

/* ---------- automatic reminders ---------- */
async function reminders() {
  const saved = await store.getSettings(); if (!here('reminders')) return;
  showMailOff(saved.mailOff === true);
  const start = R.auto(saved.auto), nth = d => d + (d > 3 && d < 21 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th');
  page.innerHTML = `<div class="wrap"><section><h1>Reminders</h1></section>
  <section><label class="switch"><input type="checkbox" role="switch" id="mailon"${mailOff ? '' : ' checked'}><span><b>Send emails</b><small>Turn this off to test. Confirmations, allowance notices and reminders are held back, and the app shows who would have received them.</small></span></label></section><section class="cols"><form id="auto" novalidate>
  <label class="switch"><input type="checkbox" role="switch" name="on"${start.on ? ' checked' : ''}><span><b>Automatic reminders</b><small>Emails contributors who have not paid for the month.</small></span></label>
  <div class="fields"><label>Day of the month<select name="day">${Array.from({ length: R.LAST_DAY }, (_, i) => opt(String(i + 1), nth(i + 1), String(start.day))).join('')}</select></label>
  <label>Time (${R.ZONE_NAME})<select name="hour">${Array.from({ length: 13 }, (_, i) => opt(String(i + 8), R.hourText(i + 8), String(start.hour))).join('')}</select></label></div>
  <div><label class="check"><input type="checkbox" name="follow"${start.follow ? ' checked' : ''}><span class="followtext"></span></label>
  <label class="check"><input type="checkbox" name="summary"${start.summary ? ' checked' : ''}><span>Email admins a summary each time<small>Who was reminded, who was not and why. It comes even when everyone has paid.</small></span></label>
  <label class="check"><input type="checkbox" name="heads"${start.heads ? ' checked' : ''}><span>Email admins the day before<small>Lists who is about to be reminded, so you can add any missing payments first.</small></span></label></div>
  <label><span>How to pay <small>Included in every reminder</small></span><textarea name="pay" rows="3" maxlength="300">${esc(saved.howToPay)}</textarea></label>
  <p class="err" role="alert"></p><div class="actions"><button class="go">Save changes</button><button type="button" class="see">See the emails</button></div></form>
  <aside class="next" aria-live="polite"></aside></section></div>`;
  const f = $('#auto'), read = () => ({ on: f.on.checked, day: Number(f.day.value), hour: Number(f.hour.value), follow: f.follow.checked, summary: f.summary.checked, heads: f.heads.checked });
  const same = () => JSON.stringify(read()) === JSON.stringify(R.auto(saved.auto)) && f.pay.value === (saved.howToPay || '');
  const show = () => {
    $('#mailon').checked = !mailOff;
    const a = read(), [one, two] = R.upcoming(a), who = R.audience(pool, one), when = r => `${K.dayText(r.date)} at ${R.hourText(a.hour)}`;
    $('.followtext', f).textContent = `Send one follow-up on the ${nth(a.day + R.FOLLOW_DAYS)} to anyone still unpaid`;
    $('.go', f).disabled = same();
    $('.next').innerHTML = !a.on ? `<h2>Off</h2><p>No reminders go out by themselves. You can still send them from the dashboard.</p><p class="small muted">If you switch this on, the first would go out ${when(one)}.</p>`
      : mailOff ? `<h2>Paused</h2><p>Emails are off, so automatic reminders will not go out. Any that come due while emails are off are skipped, not sent later.</p><p class="small muted">With emails on, the next would be ${when(one)}.</p>`
      : `<h2>${same() ? 'Next reminders' : 'After you save'}</h2><p class="big">${when(one)}</p><p>${who.send.length ? `Based on payments so far, ${esc(K.listNames(who.send.map(first)))} would get one for ${K.monthName(one.month)}.` : `Everyone has already paid for ${K.monthName(one.month)}, so no one would get one.`}</p>${who.skip.map(x => `<p class="small muted">${esc(x.person.name)} would be skipped: ${x.why}.</p>`).join('')}<p class="small muted">Payments are checked again just before sending, so anyone you have marked as paid by then is left out.</p><p>Then ${when(two)}${two.first ? '' : ', only to people still unpaid'}.</p>`;
  };
  f.addEventListener('input', show); show();
  onMailSwitch = () => { if (f.isConnected) show(); };
  $('#mailon').onchange = async e => {
    const b = e.target; b.disabled = true;
    try { await switchMail(!b.checked); } catch (x) { console.error(x); b.checked = !mailOff; toast(problem(x)); }
    b.disabled = false;
  };
  f.onsubmit = async e => {
    e.preventDefault(); const a = read(), b = $('.go', f); b.disabled = true; $('.err', f).textContent = '';
    try { await store.saveSettings({ auto: a, howToPay: f.pay.value.trim() }); await reload(a.on && mailOff ? 'Saved. Emails are off, so nothing goes out until you turn them on.' : a.on ? `Saved. The next reminders are set for ${K.dayText(R.upcoming(a, 1)[0].date)} at ${R.hourText(a.hour)}.${store.demo ? ' This preview will not send them.' : ''}` : 'Saved. Automatic reminders are off.'); }
    catch (x) { console.error(x); $('.err', f).textContent = problem(x); b.disabled = false; }
  };
  $('.see', f).onclick = () => {
    const [one] = R.upcoming(read(), 1), who = R.audience(pool, one), p = who.send[0];
    form({ title: 'The emails', body: `<p class="muted">As they would look on ${K.dayText(one.date)}, based on payments so far.</p>${p ? `<h3>To ${esc(p.name)}</h3><div class="letter one"></div>` : '<p>No one would get a reminder.</p>'}${f.summary.checked ? '<h3>To admins</h3><div class="letter two"></div>' : ''}`,
      ready: d => { if (p) showMail($('.one', d), letters.reminder(p, f.pay.value.trim(), '', one.month)); if (f.summary.checked) showMail($('.two', d), letters.summary(who, one.month)); } });
  };
}

/* ---------- people ---------- */
// A method saved by the old app that is not on the list stays available for that person.
const methods = now => !now || METHODS.includes(now) ? METHODS : [...METHODS, now];
const GROUPS = { contributors: ['Contributors', 'Add a contributor', 'They put money into the pool.'], recipients: ['Allowances', 'Add a recipient', 'They receive an allowance from the pool.'] };
const contact = p => [p.email, p.phone].filter(Boolean).map(esc).join('<br>') || 'No email or phone';
function group(kind) {
  const [title, add, about] = GROUPS[kind], list = active(kind), gone = K.inOrder(pool[kind]).filter(p => p.active === false);
  const line = (p, i) => `<li class="crew${i < 0 ? ' gone' : ''}"><div><h3>${esc(p.name)}</h3><p class="small muted">${p.payments.length ? `<a href="#history-${esc(p.id)}">${plural(p.payments.length, 'payment')}</a>` : 'No payments yet'}</p></div><p class="small">${contact(p)}</p><p class="small">Prefers ${esc(p.method === 'Other' ? 'another method' : p.method)}</p>
  <div class="actions">${i < 0 || list.length < 2 ? '' : `<button class="arrow" data-up="${esc(p.id)}" aria-label="Move ${esc(p.name)} up"${i ? '' : ' disabled'}>↑</button><button class="arrow" data-down="${esc(p.id)}" aria-label="Move ${esc(p.name)} down"${i < list.length - 1 ? '' : ' disabled'}>↓</button>`}<button data-person="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button></div></li>`;
  return `<section><div class="head"><div><h2>${title}</h2><p class="muted">${about}</p></div><button data-newperson="${kind}">${add}</button></div>${list.length ? `<ul class="rows">${list.map(line).join('')}</ul>` : '<p class="empty">No one here yet.</p>'}
  ${gone.length ? `<details><summary>No longer active (${gone.length})</summary><ul class="rows">${gone.map(p => line(p, -1)).join('')}</ul></details>` : ''}</section>`;
}
async function people() {
  const list = await store.listSignIns(); if (!here('people')) return;
  page.innerHTML = `<div class="wrap"><section><h1>People</h1></section>${group('contributors')}${group('recipients')}
  <section><div class="head"><div><h2>Who can sign in</h2><p class="muted">Only these Google accounts can open ParentPool. Being on the lists above does not let someone sign in.</p></div><button id="newsign">Allow someone</button></div>
  <ul class="rows">${list.map(s => `<li class="crew sign"><div><h3>${esc(s.email)}</h3></div><p>${s.admin ? 'Admin, can change everything' : 'Family member, can only look'}</p><div class="actions">${s.email === user.email ? '<span class="muted small">This is you</span>' : `<button data-role="${esc(s.email)}">${s.admin ? 'Make family member' : 'Make admin'}</button><button class="danger" data-unsign="${esc(s.email)}">Remove</button>`}</div></li>`).join('')}</ul></section></div>`;
  wire();
  const on = (key, fn) => page.querySelectorAll(`[data-${key}]`).forEach(b => b.onclick = () => fn(b.dataset[key]));
  on('newperson', kind => personForm(kind)); on('person', id => personForm(kindOf(id), person(id)));
  const move = async (id, by) => { const kind = kindOf(id), ids = active(kind).map(p => p.id), i = ids.indexOf(id); ids.splice(i, 1); ids.splice(i + by, 0, id);
    await store.saveOrder(kind, [...ids, ...pool[kind].filter(p => p.active === false).map(p => p.id)]); pool = await store.getPool(); await people();
    const [a, b] = [by < 0 ? 'up' : 'down', by < 0 ? 'down' : 'up'].map(k => page.querySelector(`[data-${k}="${CSS.escape(id)}"]`)); (a?.disabled ? b : a)?.focus(); };
  on('up', id => move(id, -1)); on('down', id => move(id, 1));
  on('role', email => { const s = list.find(x => x.email === email);
    form({ title: s.admin ? 'Make this person a family member?' : 'Make this person an admin?', save: s.admin ? 'Make family member' : 'Make admin', body: `<p>${esc(email)} will ${s.admin ? 'still see everything, but will not be able to change anything.' : 'be able to record and delete payments, change people, and restore backups.'}</p>`, onSave: async () => { await store.saveSignIn({ email, admin: !s.admin }); await reload('Saved.'); } }); });
  on('unsign', email => form({ title: 'Remove this sign-in?', save: 'Remove sign-in', danger: true, body: `<p>${esc(email)} will no longer be able to open ParentPool. Their payments stay.</p>`, onSave: async () => { await store.removeSignIn(email); await reload('Sign-in removed.'); } }));
  $('#newsign').onclick = () => form({ title: 'Allow someone to sign in', save: 'Allow sign-in', body: `<label>Google account email<input name="email" type="email" required maxlength="120" autocomplete="off"></label><label class="check"><input type="checkbox" name="admin"><span>Admin: can record payments and change people</span></label>`,
    onSave: async v => { const email = v.email.trim().toLowerCase(); if (list.some(s => s.email === email)) throw new Error('That email can already sign in.'); await store.saveSignIn({ email, admin: !!v.admin }); await reload(`${email} can now sign in.`); } });
}
function personForm(kind, p) {
  const giving = kind === 'contributors', m = p?.method || 'Zelle';
  form({ title: p ? `Edit ${p.name}` : GROUPS[kind][1], save: p ? 'Save changes' : 'Add', body: `<div class="fields"><label class="wide">Name<input name="name" required pattern=".*\\S.*" title="Enter a name" maxlength="80" autocomplete="off" value="${esc(p?.name)}"></label>
    <label>Email${giving ? '' : ' (optional)'}<input name="email" type="email" maxlength="120" autocomplete="off" value="${esc(p?.email)}"></label><label>Phone (optional)<input name="phone" type="tel" maxlength="40" autocomplete="off" value="${esc(p?.phone)}"></label>
    <label class="wide">Preferred method<select name="method">${methods(m).map(x => opt(x, x, m)).join('')}</select></label></div>${giving ? '<p class="small muted">Without an email, they will not get confirmations or reminders.</p>' : ''}
    ${p ? `<label class="check"><input type="checkbox" name="active"${p.active === false ? '' : ' checked'}><span>Active</span></label><p class="small muted">Inactive people leave the dashboard and get no emails. Their payments still count.</p>${p.payments.length ? '' : '<button type="button" class="danger gone">Remove this person</button>'}` : ''}`,
    // Asks on top of this form, so Cancel comes back to it with nothing lost.
    ready: f => { const b = $('.gone', f); if (!b) return; $('.cancel', f).before(b);
      b.onclick = () => form({ title: `Remove ${p.name}?`, save: 'Remove person', danger: true, body: '<p>They have no payments, so the pool balance will not change. This cannot be undone.</p>',
        onSave: async () => { await store.removePerson(kind, p.id); $('.cancel', f).click(); await reload(`${p.name} removed.`); } }); },
    onSave: async v => { const name = v.name.trim(); await store.savePerson(kind, { ...(p ? { id: p.id } : {}), name, email: v.email.trim().toLowerCase(), phone: v.phone.trim(), method: v.method, active: p ? !!v.active : true }); await reload(p ? 'Changes saved.' : `${name} added.`); } });
}

/* ---------- backup ---------- */
const sums = x => { const all = K.allPayments(x); return `<ul class="facts"><li><b>${x.contributors.length}</b>${x.contributors.length === 1 ? 'contributor' : 'contributors'}</li><li><b>${x.recipients.length}</b>${x.recipients.length === 1 ? 'recipient' : 'recipients'}</li><li><b>${all.length}</b>${all.length === 1 ? 'payment' : 'payments'}</li><li><b>${money(K.cashOnHand(x))}</b>in the pool</li></ul>`; };
const moment = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
async function backup() {
  const [copies, before] = await Promise.all([store.listCopies(), store.getOldPool()]); if (!here('backup')) return;
  page.innerHTML = `<div class="wrap"><section><h1>Backup</h1></section><section><div class="head"><h2>Download a backup</h2></div>${sums(pool)}<p>Saves every person and payment to one file. The file is locked with a password you choose, because it holds names, emails and phone numbers. The sign-in list is not included.</p><div class="actions after"><button class="go" id="save">Download backup</button></div></section>
  <section><div class="head"><h2>Restore a backup</h2></div><p>Replaces every person and payment with what is in the file. Locked backups ask for their password. Older files without one still work, including exports from the old ParentPool. You will see what is in the file before anything changes.</p><div class="actions after"><label class="btn file">Choose a file<input type="file" id="file" accept=".json,application/json"></label></div><p class="err" id="bad" role="alert"></p></section>
  ${before ? `<section><div class="head"><h2>Bring over the old app’s data</h2></div><p>Replaces every person and payment here with what is in the old ParentPool right now. The old app’s data is not changed. Until everyone has switched, payments added in the old app do not show up here by themselves.</p><div class="actions after"><button id="bring">See what would come over</button></div><p class="err" id="badold" role="alert"></p></section>` : ''}
  ${copies.length ? `<section><div class="head"><div><h2>Copies made before a restore</h2><p class="muted">Each restore keeps a copy of what it replaced.</p></div></div><ul class="rows">${copies.map((c, i) => `<li class="crew sign"><div><h3>${moment(c.made)}</h3></div><p>${plural(K.allPayments(c.pool).length, 'payment')}, ${money(K.cashOnHand(c.pool))} in the pool</p><div class="actions"><button data-copy="${i}">Restore this copy</button></div></li>`).join('')}</ul></section>` : ''}</div>`;
  $('#save').onclick = download;
  $('#file').onchange = async e => {
    const file = e.target.files[0]; if (!file) return; $('#bad').textContent = '';
    try {
      if (file.size > 5e6) throw new Error('That file is too large to be a ParentPool backup.');
      const text = await file.text(); let d; try { d = JSON.parse(text); } catch { /* unpack reports it */ }
      if (isLocked(d)) openLocked(d, file.name); else confirmRestore(B.unpack(text), file.name);
    } catch (x) { $('#bad').textContent = problem(x); }
    e.target.value = '';
  };
  if (before) $('#bring').onclick = () => { try { confirmRestore(B.unpack(before), 'the old ParentPool'); } catch (x) { $('#badold').textContent = x.message; } };
  page.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const c = copies[b.dataset.copy]; confirmRestore({ pool: c.pool, odd: [] }, `the copy from ${moment(c.made)}`); });
}
function download() {
  form({ title: 'Download a backup', save: 'Download backup', body: `<p>The file is locked with a password you choose here. You need it to restore the backup.</p>
    <div class="fields"><label>Password<small>At least 12 characters</small><input name="p" type="password" minlength="12" maxlength="200" required autocomplete="new-password"></label><label>Password again<small>To catch typing mistakes</small><input name="q" type="password" required autocomplete="new-password"></label></div>
    <div class="actions left"><button type="button" class="made">Make one for me</button><label class="check"><input type="checkbox" class="show"><span>Show password</span></label></div>
    <p class="note"><b>Save the password in your password manager.</b> ParentPool does not keep it. If you lose it, nobody can open this backup.</p>`,
    ready: f => { const show = on => { $('.show', f).checked = on; f.p.type = f.q.type = on ? 'text' : 'password'; }; $('.show', f).onchange = e => show(e.target.checked);
      $('.made', f).onclick = () => { f.p.value = f.q.value = makePassword(); show(true); $('.err', f).textContent = ''; f.p.focus(); f.p.select(); }; },
    onSave: async v => {
      if (v.p !== v.q) throw new Error('The two passwords do not match.');
      const name = B.fileName(), file = JSON.stringify(await lock(B.pack(pool), v.p), null, 1);
      if (store.demo) return toast(`The live app would download ${name}, locked with that password.`);
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([file], { type: 'application/json' })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast(`Downloaded ${name}.`);
    } });
}
const openLocked = (d, name) => form({ title: 'Open this backup', save: 'Open', body: `<p class="muted">${esc(name)} is locked. Nothing changes until you have seen what is in it.</p><label>Password for this backup<input name="p" type="password" required autocomplete="off"></label>`,
  onSave: async v => confirmRestore(B.unpack(JSON.stringify(await unlock(d, v.p))), name) });
function confirmRestore({ pool: next, old, odd }, from) {
  form({ title: 'Restore this backup?', save: 'Replace everything', danger: true, body: `<p class="muted">From ${esc(from)}${old && from !== 'the old ParentPool' ? ', exported by the old app' : ''}</p>${sums(next)}
  ${odd.length ? `<div class="note"><b>Check ${odd.length === 1 ? 'this payment' : `these ${odd.length} payments`} after restoring.</b> The month is more than six months from the date, so the year may be wrong.<ul>${odd.slice(0, 8).map(o => `<li>${esc(o.name)}: ${money(o.amount)} for ${K.monthYear(o.month)}, dated ${K.dayText(o.date)}</li>`).join('')}${odd.length > 8 ? `<li>and ${odd.length - 8} more</li>` : ''}</ul></div>` : ''}<p>This replaces what is there now: ${plural(K.allPayments(pool).length, 'payment')} and ${money(K.cashOnHand(pool))} in the pool. A copy is kept on this page.</p>`,
    onSave: async () => { await store.restorePool(next); await reload('Backup restored.'); } });
}

/* ---------- start ---------- */
// Admin pages load a little data first. This stops a slow one from drawing over the page opened after it.
const here = view => !!user?.admin && location.hash.slice(1) === view;
let last = '';
function route() {
  if (!user) return login();
  const hash = location.hash.slice(1), [view, id] = [hash.split('-')[0], hash.split('-').slice(1).join('-')], now = view === 'history' || (user.admin && ['reminders', 'people', 'backup'].includes(view)) ? view : 'dashboard';
  drawNav(now);
  const draw = { history: () => history(id && person(id) ? id : ''), reminders, people, backup, dashboard }[now];
  Promise.resolve(draw()).catch(e => { console.error(e); page.innerHTML = `<p class="loading">${esc(problem(e))}</p>`; });
  if (last && last !== hash) { scrollTo(0, 0); page.focus({ preventScroll: true }); }
  last = hash || 'dashboard';
}
addEventListener('hashchange', route);
store.onUser(async (u, why) => {
  const fresh = !!u && !user; user = u;
  if (!u) { last = ''; pool = null; showMailOff(false); login(why); return; }
  if (!pool) page.innerHTML = '<p class="loading">Loading ParentPool</p>';
  try { pool = await store.getPool(); } catch (e) { console.error(e); page.innerHTML = `<p class="loading">${esc(problem(e))}</p>`; return; }
  await readMailOff(); if (user !== u) return;
  route(); if (fresh) scrollTo(0, 0);
});
// Someone else may have added a payment while this was in the background or offline. Never redraws over something half typed.
let hiddenAt = 0;
const busy = () => $('dialog') || location.hash === '#reminders';
async function catchUp() {
  if (store.demo || !user || !pool || !navigator.onLine || busy()) return;
  try { const next = await store.getPool(); await readMailOff(); if (user && !busy()) { pool = next; route(); } } catch (e) { console.warn(e); }
}
addEventListener('online', catchUp);
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (Date.now() - hiddenAt >= 60000) catchUp(); });
