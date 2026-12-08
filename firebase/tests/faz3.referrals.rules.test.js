// FIYOMO — Faz 3 davet bağlantısı kuralları (Emulator, demo-fiyomo; canlıya dokunmaz).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where,
  serverTimestamp, Timestamp, getCountFromServer
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const INVITER = 'inviterUid01', NEWBIE = 'newbieUid001', OLDIE = 'oldieUid0001', EVE = 'eveUid000001';
const DAY = 86400000;

let env;
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));
const ref = (fs, uid = NEWBIE) => doc(fs, 'referrals', uid);
// main.js recordReferral ile aynı alanlar
const referral = (inviterUid = INVITER) => ({ inviterUid, createdAt: serverTimestamp() });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(async fs => {
    await setDoc(doc(fs, 'publicProfiles', INVITER), { uid: INVITER, displayName: 'Davet eden' });
    await setDoc(doc(fs, 'users', NEWBIE), { uid: NEWBIE, createdAt: Timestamp.now() });
    await setDoc(doc(fs, 'users', OLDIE), { uid: OLDIE, createdAt: Timestamp.fromMillis(Date.now() - 3 * DAY) });
  });
});

describe('davet kaydı oluşturma', () => {
  test('yeni üye kendi kaydını bir kez oluşturur', async () => {
    await assertSucceeds(setDoc(ref(db(NEWBIE)), referral()));
    await assertFails(setDoc(ref(db(NEWBIE)), referral()));
    await assertFails(updateDoc(ref(db(NEWBIE)), { inviterUid: EVE }));
  });
  test('başkası adına kayıt açılamaz', async () => {
    await assertFails(setDoc(ref(db(EVE), NEWBIE), referral()));
  });
  test('kendini davet edemez', async () => {
    await seed(fs => setDoc(doc(fs, 'publicProfiles', NEWBIE), { uid: NEWBIE }));
    await assertFails(setDoc(ref(db(NEWBIE)), referral(NEWBIE)));
  });
  test('davet eden gerçek bir üye olmalı', async () => {
    await assertFails(setDoc(ref(db(NEWBIE)), referral('ghostUid0001')));
  });
  test('eski hesap davet kaydı açamaz', async () => {
    await assertFails(setDoc(ref(db(OLDIE), OLDIE), referral()));
  });
  test('kullanıcı belgesi yoksa açamaz', async () => {
    await assertFails(setDoc(ref(db(EVE), EVE), referral()));
  });
  test('fazla alan veya sahte zaman reddedilir', async () => {
    await assertFails(setDoc(ref(db(NEWBIE)), { ...referral(), bonus: 100 }));
    await assertFails(setDoc(ref(db(NEWBIE)), { inviterUid: INVITER, createdAt: Timestamp.fromMillis(0) }));
  });
});

describe('kayıt zamanı kilidi', () => {
  test('eski hesap createdAt alanını yenileyemez', async () => {
    await assertFails(setDoc(doc(db(OLDIE), 'users', OLDIE), { createdAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(setDoc(doc(db(OLDIE), 'users', OLDIE), { uid: OLDIE, updatedAt: serverTimestamp() }, { merge: true }));
  });
  test('yeni hesap ilk kez createdAt yazabilir', async () => {
    await assertSucceeds(setDoc(doc(db(EVE), 'users', EVE), { uid: EVE, email: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }));
  });
});

describe('okuma ve sayma', () => {
  beforeEach(async () => {
    await seed(async fs => {
      await setDoc(doc(fs, 'referrals', NEWBIE), { inviterUid: INVITER, createdAt: Timestamp.now() });
      await setDoc(doc(fs, 'referrals', 'otherUid0001'), { inviterUid: EVE, createdAt: Timestamp.now() });
    });
  });
  test('davet eden kendi davetlerini sayar', async () => {
    const q = query(collection(db(INVITER), 'referrals'), where('inviterUid', '==', INVITER));
    const snap = await assertSucceeds(getCountFromServer(q));
    if (snap.data().count !== 1) throw new Error('sayı 1 olmalı');
  });
  test('başkasının davetlerini sayamaz veya listeleyemez', async () => {
    await assertFails(getCountFromServer(query(collection(db(INVITER), 'referrals'), where('inviterUid', '==', EVE))));
    await assertFails(getDocs(collection(db(INVITER), 'referrals')));
  });
  test('yeni üye kendi kaydını okur ve silebilir, üçüncü kişi okuyamaz', async () => {
    await assertSucceeds(getDoc(ref(db(NEWBIE))));
    await assertFails(getDoc(ref(db(EVE))));
    await assertFails(deleteDoc(ref(db(INVITER))));
    await assertSucceeds(deleteDoc(ref(db(NEWBIE))));
  });
});
