// Everything that talks to Firebase. store-demo.js offers the same functions for preview mode.
import { firebaseConfig } from './config.js';
import { poolFrom, emails, payment, details, personDoc } from './shape.js';
const V = 'https://www.gstatic.com/firebasejs/13.5.1/';
const [{ initializeApp }, A, S, F] = await Promise.all(['app', 'auth', 'firestore', 'functions'].map(m => import(`${V}firebase-${m}.js`)));
const app = initializeApp(firebaseConfig), auth = A.getAuth(app), functions = F.getFunctions(app);
// Keeps a saved copy on the device, so the pool can be looked at without a connection.
let db; try { db = S.initializeFirestore(app, { localCache: S.persistentLocalCache({ tabManager: S.persistentMultipleTabManager() }) }); } catch { db = S.getFirestore(app); }
const { doc, collection, getDoc, getDocs, updateDoc, setDoc, writeBatch, FieldPath } = S;
const people = collection(db, 'people'), access = doc(db, 'config', 'settings'), settings = doc(db, 'admin', 'settings');
const signInList = d => ({ allowed: emails(d?.allowedEmails), admins: emails(d?.adminEmails) });
const newId = () => doc(people).id;
let admin = false, leaving = false;

export const demo = false;
// The sign-in list is the same one the old app uses, so both let in the same people.
export const onUser = fn => A.onAuthStateChanged(auth, async u => {
  if (leaving) return;   // the page is about to reload, and the reason is shown after that
  admin = false; if (!u) return fn(null, told());
  try {
    const list = signInList((await getDoc(access)).data()), mine = u.email.toLowerCase();
    if (!list.allowed.includes(mine)) throw { code: 'permission-denied' };
    admin = list.admins.includes(mine);
  } catch (e) {
    // Someone taken off the list also loses the copy saved on this device. A lost connection does not sign anyone out.
    if (e.code === 'permission-denied') return forget(`${u.email} is not on the family list. Ask an admin to add it, or sign in with another account.`);
    console.error(e); return fn(null, 'ParentPool could not check your account. Check your connection and reload the page.');
  }
  if (auth.currentUser?.uid === u.uid) fn({ name: u.displayName || u.email.split('@')[0], email: u.email.toLowerCase(), admin });
});
const told = () => { try { const t = sessionStorage.getItem('pp-told'); sessionStorage.removeItem('pp-told'); return t || ''; } catch { return ''; } };
// Signs out and removes the saved copy, in case the device is shared. The page then reloads and shows why, if there is a reason.
async function forget(why = '') {
  leaving = true;
  try { if (why) sessionStorage.setItem('pp-told', why); } catch { /* only the message is lost */ }
  await A.signOut(auth);
  try { await S.terminate(db); await S.clearIndexedDbPersistence(db); } catch (e) { console.warn(e); }
  location.replace(location.pathname);
}
export async function signIn() {
  const g = new A.GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' });
  try { await A.signInWithPopup(auth, g); } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return;
    if (e.code === 'auth/popup-blocked') throw new Error('Your browser blocked the Google window. Allow pop-ups for this site and try again.');
    if (e.code === 'auth/unauthorized-domain') throw new Error('This web address is not on the Firebase list of authorized domains yet.');
    throw e;
  }
}
export const signOut = () => forget();

export async function getPool() {
  const [list, reminded] = await Promise.all([getDocs(people), admin ? getDoc(doc(db, 'admin', 'reminded')).catch(e => { if (e.code === 'unavailable') return null; throw e; }) : null]);
  // Offline with nothing saved looks the same as an empty pool, so say so instead of showing $0.
  if (list.empty && list.metadata.fromCache) throw { code: 'unavailable' };
  return poolFrom(list.docs.map(d => ({ ...d.data(), id: d.id })), reminded?.data());
}
export async function savePayment(kind, pid, x) { const id = x.id || newId(); await updateDoc(doc(people, pid), new FieldPath('payments', id), payment(x)); return id; }
// Saves several people's payments together: either all of them are saved or none.
export async function savePayments(kind, list) {
  const b = writeBatch(db), ids = list.map(({ personId, payment: x }) => { const id = newId(); b.update(doc(people, personId), new FieldPath('payments', id), payment(x)); return id; });
  await b.commit(); return ids;
}
export const deletePayment = (kind, pid, id) => updateDoc(doc(people, pid), new FieldPath('payments', id), S.deleteField());

export async function savePerson(kind, p) {
  const { order, ...rest } = details(kind, p);
  if (p.id) return updateDoc(doc(people, p.id), rest);
  const top = Math.max(0, ...(await getDocs(people)).docs.map(d => d.data()).filter(d => d.kind === kind).map(d => d.order || 0));
  await setDoc(doc(people), { ...rest, order: top + 1, payments: {} });
}
export const removePerson = (kind, pid) => S.runTransaction(db, async t => {
  const ref = doc(people, pid), d = await t.get(ref);
  if (Object.keys(d.data()?.payments || {}).length) throw new Error('This person has payments. Mark them as inactive instead.');
  t.delete(ref);
});
export function saveOrder(kind, ids) { const b = writeBatch(db); ids.forEach((id, i) => b.update(doc(people, id), { order: i + 1 })); return b.commit(); }

export async function listSignIns() {
  const { allowed, admins } = signInList((await getDoc(access)).data());
  return allowed.map(email => ({ email, admin: admins.includes(email) })).sort((a, b) => b.admin - a.admin || a.email.localeCompare(b.email));
}
// Always saves real lists with one email in each place, which the old app reads too.
const changeSignIns = fn => S.runTransaction(db, async t => { const { allowed, admins } = signInList((await t.get(access)).data()); t.update(access, fn(allowed, admins)); });
const without = (list, email) => list.filter(e => e !== email);
export const saveSignIn = ({ email, admin: yes }) => changeSignIns((allowed, admins) => ({ allowedEmails: [...without(allowed, email), email], adminEmails: yes ? [...without(admins, email), email] : without(admins, email) }));
export const removeSignIn = email => changeSignIns((allowed, admins) => ({ allowedEmails: without(allowed, email), adminEmails: without(admins, email) }));

export const getSettings = async () => (await getDoc(settings)).data() || {};
export const saveSettings = s => setDoc(settings, s, { merge: true });
// The email functions write each email themselves from the saved data. This only says which ones to send.
export const sendMail = async request => (await F.httpsCallable(functions, 'mail')(request)).data;

// Keeps a copy of what is there now, then replaces it. All of it happens together or not at all.
export async function restorePool(next) {
  const now = await getDocs(people), b = writeBatch(db);
  if (now.size) b.set(doc(collection(db, 'copies')), { made: new Date().toISOString(), pool: JSON.stringify(poolFrom(now.docs.map(d => ({ ...d.data(), id: d.id })))) });
  const keep = new Set();
  for (const kind of ['contributors', 'recipients']) for (const p of next[kind]) { keep.add(p.id); b.set(doc(people, p.id), personDoc(kind, p)); }
  now.docs.forEach(d => { if (!keep.has(d.id)) b.delete(d.ref); });
  await b.commit();
}
export const listCopies = async () => (await getDocs(S.query(collection(db, 'copies'), S.orderBy('made', 'desc'), S.limit(10)))).docs.map(d => ({ id: d.id, made: d.data().made, pool: JSON.parse(d.data().pool) }));
// The old app keeps everything in one document. It is only ever read here.
export async function getOldPool() { const d = await getDoc(doc(db, 'pools', 'main-pool')); return d.exists() ? JSON.stringify(d.data()) : null; }
