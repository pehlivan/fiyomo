// FIYOMO — e-posta doğrulaması: doğrulanmamış hesap sosyal işlem yapamaz (verified()).
// Emulator, demo-fiyomo; canlıya dokunmaz.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, addDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const HOST = 'hostUid00001', FAKE = 'fakeUid00001', OK = 'okUid0000001';
const MATCH = 'inv1_' + FAKE;

let env;
// Doğrulanmamış e-posta hesabı (ör. ali@gmail.com yazıp bağlantıya hiç tıklamayan)
const unverified = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: false }).firestore();
// email_verified alanı hiç olmayan belirteç de doğrulanmamış sayılır
const noClaim = uid => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
const verified = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

const plan = uid => ({
  ownerUid: uid, authorName: 'Ali', authorPhoto: '', city: 'İstanbul', kind: 'tickets', movie: 'Film',
  movieId: 1, moviePoster: '', cinema: 'Salon', when: '2026-12-31T21:00', message: '',
  interestCount: 0, status: 'open', createdAt: serverTimestamp()
});
const interest = uid => ({ userUid: uid, displayName: 'Ali', photoURL: '', status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const review = uid => ({
  movieId: 7, movieTitle: 'Film', uid, authorName: 'Ali', rating: 4, text: 'Güzel', likeCount: 0,
  createdAt: serverTimestamp(), updatedAt: serverTimestamp()
});

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(async fs => {
    await setDoc(doc(fs, 'movieDates', 'inv1'), { ...plan(HOST), createdAt: Timestamp.now() });
    await setDoc(doc(fs, 'matches', MATCH), {
      inviteId: 'inv1', hostUid: HOST, participantUids: [HOST, FAKE], participantNames: ['Host', 'Ali'],
      movie: 'Film', cinema: 'Salon', when: '2026-12-31T21:00', status: 'matched', createdAt: Timestamp.now()
    });
    await setDoc(doc(fs, 'reviews', '7_' + HOST), { ...review(HOST), movieId: 7, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
  });
});

describe('doğrulanmamış hesap', () => {
  test('kendi profilini oluşturabilir (kayıt akışı bozulmaz)', async () => {
    const fs = unverified(FAKE);
    await assertSucceeds(setDoc(doc(fs, 'users', FAKE), { uid: FAKE, email: 'x@y.z', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(fs, 'publicProfiles', FAKE), { uid: FAKE, displayName: 'Ali', updatedAt: serverTimestamp() }));
  });
  test('plan açamaz', async () => {
    await assertFails(setDoc(doc(unverified(FAKE), 'movieDates', 'p2'), plan(FAKE)));
    await assertFails(setDoc(doc(noClaim(FAKE), 'movieDates', 'p3'), plan(FAKE)));
  });
  test('ilgi gönderemez', async () => {
    await assertFails(setDoc(doc(unverified(FAKE), 'movieDates', 'inv1', 'interests', FAKE), interest(FAKE)));
  });
  test('mesaj yazamaz', async () => {
    await assertFails(addDoc(collection(unverified(FAKE), 'matches', MATCH, 'messages'), { senderUid: FAKE, text: 'Selam', createdAt: serverTimestamp() }));
  });
  test('yorum yazamaz', async () => {
    await assertFails(setDoc(doc(unverified(FAKE), 'reviews', '7_' + FAKE), review(FAKE)));
  });
  test('engelleyebilir ve şikâyet edebilir (güvenlik)', async () => {
    const fs = unverified(FAKE);
    await assertSucceeds(updateDoc(doc(fs, 'matches', MATCH), { status: 'blocked', blockedBy: FAKE }));
    await assertSucceeds(addDoc(collection(fs, 'reports'), {
      reporterUid: FAKE, reportedUid: HOST, matchId: MATCH, reason: 'harassment', createdAt: serverTimestamp()
    }));
  });
});

describe('doğrulanmış hesap', () => {
  test('plan açar, ilgi gönderir, mesaj ve yorum yazar', async () => {
    await assertSucceeds(setDoc(doc(verified(OK), 'movieDates', 'p4'), plan(OK)));
    await assertSucceeds(setDoc(doc(verified(OK), 'movieDates', 'inv1', 'interests', OK), interest(OK)));
    await assertSucceeds(addDoc(collection(verified(FAKE), 'matches', MATCH, 'messages'), { senderUid: FAKE, text: 'Selam', createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(verified(OK), 'reviews', '7_' + OK), review(OK)));
  });
});
