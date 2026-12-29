// Checks who can see and change what. Needs Java and the Firestore emulator:
//   npm i --no-save firebase @firebase/rules-unit-testing
//   npx firebase-tools emulators:exec --only firestore --project demo-parentpool "node --test tests/rules.emulator.mjs"
import test, { before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment as init, assertFails as no, assertSucceeds as ok } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection } from 'firebase/firestore';
let env; const as = (n, v = true) => env.authenticatedContext(n, { email: n + '@x.com', email_verified: v }).firestore();
const person = { kind: 'contributors', name: 'Ann', email: '', phone: '', method: 'Zelle', order: 1, active: true, payments: {} };
before(async () => { env = await init({ projectId: 'demo-parentpool', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } }); });
beforeEach(async () => { await env.clearFirestore(); await env.withSecurityRulesDisabled(async c => { const d = c.firestore();
  await setDoc(doc(d, 'config/settings'), { allowedEmails: ['boss@x.com', 'kin@x.com'], adminEmails: ['boss@x.com', 'gone@x.com'] });
  for (const [p, v] of [['people/a', person], ['admin/settings', {}], ['copies/c', {}], ['pools/main-pool', {}], ['runs/r', {}]]) await setDoc(doc(d, p), v); }); });
after(() => env.cleanup());
test('family members can look but not change', async () => { const d = as('kin'); await ok(getDocs(collection(d, 'people'))); await ok(getDoc(doc(d, 'config/settings'))); await ok(getDoc(doc(d, 'pools/main-pool')));
  await no(updateDoc(doc(d, 'people/a'), { name: 'B' })); await no(deleteDoc(doc(d, 'people/a'))); await no(updateDoc(doc(d, 'config/settings'), { adminEmails: ['kin@x.com'] })); await no(setDoc(doc(d, 'pools/main-pool'), {})); for (const p of ['admin/settings', 'copies/c', 'runs/r']) await no(getDoc(doc(d, p))); });
test('strangers, removed admins, unverified and signed-out people see nothing', async () => { for (const d of [as('eve'), as('gone'), as('boss', false), env.unauthenticatedContext().firestore()]) for (const p of ['people/a', 'config/settings', 'admin/settings', 'pools/main-pool']) { await no(getDoc(doc(d, p))); await no(setDoc(doc(d, p), {})); } });
test('admins can manage people and settings', async () => { const d = as('boss'); await ok(setDoc(doc(d, 'people/b'), person)); await ok(updateDoc(doc(d, 'people/a'), { 'payments.x': { amount: 1 } })); await ok(deleteDoc(doc(d, 'people/b'))); await ok(setDoc(doc(d, 'admin/settings'), { howToPay: 'x' })); await ok(getDocs(collection(d, 'copies'))); await ok(setDoc(doc(d, 'copies/n'), {})); await no(getDoc(doc(d, 'runs/r')));
  await no(setDoc(doc(d, 'people/c'), { ...person, name: '' })); await no(setDoc(doc(d, 'people/c'), { ...person, kind: 'x' })); await no(setDoc(doc(d, 'people/c'), { ...person, extra: 1 })); });
test('an admin can change the sign-in list but not remove themselves', async () => { const r = doc(as('boss'), 'config/settings'); await ok(updateDoc(r, { allowedEmails: ['boss@x.com', 'new@x.com'] })); await no(updateDoc(r, { allowedEmails: ['new@x.com'] })); await no(updateDoc(r, { adminEmails: [] })); await no(deleteDoc(r)); });
test('the sign-in list works as text, untidy lists and capitals, but not for part of an email', async () => { for (const v of ['boss@x.com, kin@x.com', ['boss@x.com, kin@x.com'], ['"Boss@x.com" ', 'kin@x.com']]) {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'config/settings'), { allowedEmails: v, adminEmails: v })); await ok(getDoc(doc(as('boss'), 'config/settings'))); await ok(updateDoc(doc(as('boss'), 'people/a'), { name: 'Z' })); await no(getDoc(doc(as('oss'), 'people/a'))); } });
