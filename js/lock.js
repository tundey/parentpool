// Locks a backup with a password: AES-256-GCM, with the key made from the password by PBKDF2.
// The password is never stored or sent. Without it the file cannot be opened by anyone.
const ROUNDS = 600000;
const to64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function keyFor(password, salt, rounds) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export const isLocked = d => d?.app === 'ParentPool' && d.locked === 1;
export async function lock(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt, ROUNDS), new TextEncoder().encode(JSON.stringify(data)));
  return { app: 'ParentPool', locked: 1, note: 'A ParentPool backup, locked with a password. Open it with Restore a backup on the Backup page.', rounds: ROUNDS, salt: to64(salt), iv: to64(iv), data: to64(new Uint8Array(box)) };
}
export async function unlock(d, password) {
  let key, iv, box;
  try { const rounds = Number(d.rounds); if (!(rounds >= 100000 && rounds <= 5000000)) throw 0; iv = from64(d.iv); box = from64(d.data); key = await keyFor(password, from64(d.salt), rounds); } catch { throw new Error('That backup file is damaged.'); }
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, box))); }
  catch { throw new Error('That password does not open this backup. Check it and try again.'); }
}
// 16 random characters in groups of four, without ones that look alike, such as 0 and O.
export function makePassword() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', out = [];
  while (out.length < 16) for (const n of crypto.getRandomValues(new Uint8Array(32))) if (n < 248 && out.length < 16) out.push(letters[n % 31]);
  return out.join('').match(/.{4}/g).join('-');
}
