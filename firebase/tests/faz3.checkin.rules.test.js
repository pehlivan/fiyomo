// FIYOMO — Faz 3 buluşma günü check-in kuralları (Emulator, demo-fiyomo; canlıya dokunmaz).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, serverTimestamp, Timestamp, deleteField } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const HOST = 'hostUid00001', GUEST = 'guestUid0001', EVE = 'eveUid000001';
const MID = 'inv1_' + GUEST;
const DAY = 86400000;
// İstanbul yerel tarihi (UTC+3), bugünden gün farkıyla: "YYYY-MM-DDT21:00"
const localWhen = (days = 0, hm = '21:00') => new Date(Date.now() + 3 * 3600000 + days * DAY).toISOString().slice(0, 10) + 'T' + hm;

let env;
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));
const matchRef = fs => doc(fs, 'matches', MID);
const seedMatch = (extra = {}) => seed(fs => setDoc(doc(fs, 'matches', MID), {
  inviteId: 'inv1', hostUid: HOST, participantUids: [HOST, GUEST], participantNames: ['Host', 'Guest'],
  movie: 'Film', cinema: 'Salon', when: localWhen(0), status: 'matched', createdAt: Timestamp.now(), ...extra
}));
// main.js checkIn ile aynı yazım (ikinci gelen metAt da yazar)
const checkIn = (uid, met = false) => updateDoc(matchRef(db(uid)),
  { [`checkins.${uid}`]: serverTimestamp(), ...(met ? { metAt: serverTimestamp() } : {}) });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe('buluşma günü check-in', () => {
  test('iki katılımcı da plan günü check-in yapabilir', async () => {
    await seedMatch();
    await assertSucceeds(checkIn(GUEST));
    await assertSucceeds(checkIn(HOST, true));
  });
  test('metAt yalnızca ikinci gelende ve zorunlu olarak yazılır', async () => {
    await seedMatch();
    await assertFails(checkIn(GUEST, true));        // ilk gelen buluştu diyemez
    await assertSucceeds(checkIn(GUEST));
    await assertFails(checkIn(HOST));               // ikinci gelen metAt'sız yazamaz
    await assertFails(updateDoc(matchRef(db(HOST)), { [`checkins.${HOST}`]: serverTimestamp(), metAt: Timestamp.fromMillis(0) }));
    await assertSucceeds(checkIn(HOST, true));
  });
  test('gece yarısını geçen seans: ertesi gün 06:00 öncesine kadar açık', async () => {
    // Bugün 00:00-06:00 arasındaysak dünkü plan hâlâ açık olmalı; değilse kapalı.
    const istanbulHour = new Date(Date.now() + 3 * 3600000).getUTCHours();
    await seedMatch({ when: localWhen(-1, '23:30') });
    if (istanbulHour < 6) await assertSucceeds(checkIn(GUEST));
    else await assertFails(checkIn(GUEST));
  });
  test('aynı kişi ikinci kez yazamaz veya geri alamaz', async () => {
    await seedMatch();
    await assertSucceeds(checkIn(GUEST));
    await assertFails(checkIn(GUEST));
    await assertFails(checkIn(GUEST, true));
    await assertFails(updateDoc(matchRef(db(GUEST)), { [`checkins.${GUEST}`]: deleteField() }));
  });
  test('başkası adına check-in yapılamaz', async () => {
    await seedMatch();
    await assertFails(updateDoc(matchRef(db(HOST)), { [`checkins.${GUEST}`]: serverTimestamp() }));
    await assertFails(updateDoc(matchRef(db(EVE)), { [`checkins.${EVE}`]: serverTimestamp() }));
  });
  test('plan gününden önce veya çok sonra yapılamaz', async () => {
    await seedMatch({ when: localWhen(1) });
    await assertFails(checkIn(GUEST));
    await seedMatch({ when: localWhen(-3) });
    await assertFails(checkIn(GUEST));
  });
  test('sahte zaman veya başka alanla birlikte yazılamaz', async () => {
    await seedMatch();
    await assertFails(updateDoc(matchRef(db(GUEST)), { [`checkins.${GUEST}`]: Timestamp.fromMillis(Date.now() - DAY) }));
    await assertFails(updateDoc(matchRef(db(GUEST)), { [`checkins.${GUEST}`]: serverTimestamp(), movie: 'Başka' }));
  });
  test('engellenmiş eşleşmede veya tarihi olmayan planda yapılamaz', async () => {
    await seedMatch({ status: 'blocked', blockedBy: HOST });
    await assertFails(checkIn(GUEST));
    await seedMatch({ when: '' });
    await assertFails(checkIn(GUEST));
  });
  test('check-in sonrası mesaj özeti ve engelleme çalışmaya devam eder', async () => {
    await seedMatch();
    await assertSucceeds(checkIn(GUEST));
    await assertSucceeds(updateDoc(matchRef(db(HOST)), { lastMessageAt: serverTimestamp(), lastMessageText: 'Geldim!', lastSenderUid: HOST }));
    await assertSucceeds(updateDoc(matchRef(db(HOST)), { status: 'blocked', blockedBy: HOST }));
  });
});
