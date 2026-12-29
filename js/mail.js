// Draws an email from letters.js, as HTML and as plain text. Tables and inline styles are what email apps understand.
// src turns a picture's name into its address: a file for the app's preview, or a picture attached to the real email.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const br = s => esc(s).replace(/\n/g, '<br>');
const FONT = 'font-family:Arial,Helvetica,sans-serif;', INK = 'color:#10282d;', SLATE = 'color:#52696e;', LINE = '1px solid #d8e2e3', GROUND = '#e4ecec', PANEL = '#eff5f5', TEAL = '#0b4650';
export const PICTURES = { logo: 'mail-logo.png', wave: 'mail-wave.png' };

const text = (t, size = 16, more = INK) => `<p style="margin:0 0 16px;${FONT}font-size:${size}px;line-height:1.5;${more}">${t}</p>`;
const panel = inner => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:0 0 20px"><tr><td bgcolor="${PANEL}" style="background:${PANEL};border-radius:10px;padding:18px 20px">${inner}</td></tr></table>`;
const line = (t, style) => `<p style="margin:0;${FONT}${style}">${t}</p>`;
function block(b) {
  if (typeof b === 'string') return text(br(b));
  if (Array.isArray(b)) return text(b.map(x => x.b ? `<b>${esc(x.b)}</b>` : br(x)).join(''));
  if (b.amount) return panel(line(esc(b.amount), `font-size:38px;line-height:1.1;font-weight:bold;${INK}`) + line(esc(b.about), `font-size:16px;line-height:1.5;padding-top:8px;${INK}`));
  if (b.amounts) { const row = (a, c, style, top) => `<tr><td align="left" style="${FONT}${style}${top ? `border-top:${LINE};` : ''}padding:11px 14px 11px 0">${esc(a)}</td><td align="right" style="${FONT}${style}${top ? `border-top:${LINE};` : ''}padding:11px 0">${esc(c)}</td></tr>`;
    return panel(`<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">${b.amounts.map(([a, c], i) => row(a, c, `font-size:18px;line-height:1.3;font-weight:bold;${INK}`, i)).join('')}${row('Total', b.total, `font-size:16px;line-height:1.3;${SLATE}`, true)}</table>`); }
  if (b.pay) return panel(line('How to pay', `font-size:14px;line-height:1.4;padding-bottom:8px;${SLATE}`) + b.pay.map(t => line(esc(t), `font-size:17px;line-height:1.55;font-weight:bold;${INK}`)).join(''));
  const cell = `${FONT}font-size:16px;line-height:1.4;${INK}border-top:${LINE};padding:10px 0;vertical-align:top;`;
  return `<h2 style="margin:0 0 8px;${FONT}font-size:16px;line-height:1.4;font-weight:normal;${SLATE}">${esc(b.head)}</h2><table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:0 0 22px">${b.rows.map(([a, c]) => `<tr><td align="left" style="${cell}padding-right:14px;font-weight:bold">${esc(a)}</td><td align="right" style="${cell}">${esc(c)}</td></tr>`).join('')}</table>`;
}
export const html = (m, src) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GROUND}" style="background:${GROUND}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:560px;background:#ffffff;border-collapse:separate;border-radius:14px;overflow:hidden">
<tr><td bgcolor="${TEAL}" align="left" style="background:${TEAL};border-radius:14px 14px 0 0;padding:26px 28px 14px"><img src="${src(PICTURES.logo)}" width="194" height="40" alt="ParentPool" style="display:block;border:0;${FONT}font-size:24px;font-weight:bold;color:#ffffff"></td></tr>
<tr><td style="padding:0;font-size:0;line-height:0"><img src="${src(PICTURES.wave)}" width="560" alt="" style="display:block;border:0;width:100%;height:auto"></td></tr>
<tr><td align="left" style="padding:18px 28px 28px"><h1 style="margin:0 0 18px;${FONT}font-size:27px;line-height:1.2;color:${TEAL}">${esc(m.title)}</h1>${m.blocks.map(block).join('')}
<p style="margin:24px 0 0;padding-top:16px;border-top:${LINE};${FONT}font-size:14px;line-height:1.5;${SLATE}">${esc(m.foot)}</p></td></tr></table></td></tr></table>`;

export const plain = m => [m.title, ...m.blocks.map(b => typeof b === 'string' ? b : Array.isArray(b) ? b.map(x => x.b || x).join('') : b.amount ? `${b.amount}\n${b.about}` : b.amounts ? [...b.amounts, ['Total', b.total]].map(r => r.join(': ')).join('\n') : b.pay ? `How to pay:\n${b.pay.join('\n')}` : `${b.head}:\n${b.rows.map(r => r.join(': ')).join('\n')}`), m.foot, 'ParentPool'].join('\n\n');
