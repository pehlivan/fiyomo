// FIYOMO — ölçüm kuralları: kaynak bağlantısı (signupSources) ve buluşma sonrası soru (meetSurveys).
// Emulator, demo-fiyomo; canlıya dokunmaz.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const NEW = 'newUser00001', OLD = 'oldUser00001', HOST = 'hostUid00001', GUEST = 'guestUid0001', EVE = 'eveUid000001';
const MID = 'inv1_' + GUEST;
const DAY = 86400000;

let env;
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe('signupSources (kaynak bağlantısı)', () => {
  beforeEach(() => seed(async fs => {
    await setDoc(doc(fs, 'users', NEW), { uid: NEW, createdAt: Timestamp.now() });
    await setDoc(doc(fs, 'users', OLD), { uid: OLD, createdAt: Timestamp.fromMillis(Date.now() - 3 * DAY) });
  }));
  // main.js recordSource ile aynı yazım
  const write = (uid, source, extra = {}) => setDoc(doc(db(uid), 'signupSources', uid), { source, createdAt: serverTimestamp(), ...extra });

  test('yeni üye kendi kaynağını bir kez yazabilir ve okuyabilir', async () => {
    await assertSucceeds(write(NEW, 'afis-kanyon'));
    await assertSucceeds(getDoc(doc(db(NEW), 'signupSources', NEW)));
    await assertFails(write(NEW, 'instagram'));                      // ikinci kez değiştirilemez
  });
  test('eski hesap kaynak yazamaz', async () => {
    await assertFails(write(OLD, 'afis-kanyon'));
  });
  test('başkası adına yazılamaz, okunamaz', async () => {
    await assertFails(setDoc(doc(db(EVE), 'signupSources', NEW), { source: 'x', createdAt: serverTimestamp() }));
    await seed(fs => setDoc(doc(fs, 'signupSources', NEW), { source: 'paylasim', createdAt: Timestamp.now() }));
    await assertFails(getDoc(doc(db(EVE), 'signupSources', NEW)));
  });
  test('kaynak etiketi biçimi denetlenir', async () => {
    await assertFails(write(NEW, 'Afiş Kanyon'));
    await assertFails(write(NEW, '-x'));
    await assertFails(write(NEW, 'a'.repeat(41)));
    await assertFails(write(NEW, 'ok', { email: 'x@y.z' }));         // fazladan alan yok
    await assertFails(setDoc(doc(db(NEW), 'signupSources', NEW), { source: 'ok', createdAt: Timestamp.fromMillis(0) }));
  });
});

describe('meetSurveys (buluşma sonrası soru)', () => {
  const seedMatch = (extra = {}) => seed(fs => setDoc(doc(fs, 'matches', MID), {
    inviteId: 'inv1', hostUid: HOST, participantUids: [HOST, GUEST], participantNames: ['Host', 'Guest'],
    movie: 'Film', cinema: 'Salon', when: '2026-12-08T21:00', status: 'matched', createdAt: Timestamp.now(),
    checkins: { [HOST]: Timestamp.now(), [GUEST]: Timestamp.now() }, metAt: Timestamp.now(), ...extra
  }));
  // main.js renderSurvey ile aynı yazım
  const answer = (uid, value = 'no', id = `${MID}_${uid}`, extra = {}) =>
    setDoc(doc(db(uid), 'meetSurveys', id), { matchId: MID, uid, answer: value, createdAt: serverTimestamp(), ...extra });

  test('buluşan iki katılımcı da bir kez cevap verebilir', async () => {
    await seedMatch();
    await assertSucceeds(answer(GUEST, 'no'));
    await assertSucceeds(answer(HOST, 'yes'));
    await assertSucceeds(getDoc(doc(db(GUEST), 'meetSurveys', `${MID}_${GUEST}`)));
  });
  test('cevap değiştirilemez ve silinemez', async () => {
    await seedMatch();
    await assertSucceeds(answer(GUEST, 'no'));
    await assertFails(answer(GUEST, 'yes'));
    await assertFails(updateDoc(doc(db(GUEST), 'meetSurveys', `${MID}_${GUEST}`), { answer: 'yes' }));
    await assertFails(deleteDoc(doc(db(GUEST), 'meetSurveys', `${MID}_${GUEST}`)));
  });
  test('buluşma (metAt) olmadan cevap verilemez', async () => {
    await seedMatch({ metAt: null, checkins: { [GUEST]: Timestamp.now() } });
    await assertFails(answer(GUEST));
  });
  test('katılımcı olmayan veya başkası adına cevap verilemez', async () => {
    await seedMatch();
    await assertFails(answer(EVE, 'no'));
    await assertFails(setDoc(doc(db(HOST), 'meetSurveys', `${MID}_${GUEST}`), { matchId: MID, uid: GUEST, answer: 'no', createdAt: serverTimestamp() }));
  });
  test('belge kimliği, cevap değeri ve alanlar denetlenir', async () => {
    await seedMatch();
    await assertFails(answer(GUEST, 'no', 'baska-kimlik'));
    await assertFails(answer(GUEST, 'belki'));
    await assertFails(answer(GUEST, 'no', undefined, { note: 'x' }));
  });
  // main.js renderSurvey bu davranışa dayanır: cevap yokken okuma reddedilir → soru gösterilir.
  test('henüz cevap yokken okuma reddedilir, cevaptan sonra okunur', async () => {
    await seedMatch();
    await assertFails(getDoc(doc(db(GUEST), 'meetSurveys', `${MID}_${GUEST}`)));
    await assertSucceeds(answer(GUEST, 'yes'));
    await assertSucceeds(getDoc(doc(db(GUEST), 'meetSurveys', `${MID}_${GUEST}`)));
  });
  test('başkasının cevabı okunamaz', async () => {
    await seedMatch();
    await assertSucceeds(answer(GUEST, 'no'));
    await assertFails(getDoc(doc(db(HOST), 'meetSurveys', `${MID}_${GUEST}`)));
  });
});
