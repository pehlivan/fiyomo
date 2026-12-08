// FIYOMO — Faz 2 film yorumları ve beğeni kuralları (Emulator, demo-fiyomo; canlıya dokunmaz).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  serverTimestamp, writeBatch, increment, Timestamp
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const ALICE = 'alice', BOB = 'bob', EVE = 'eve';
const MOVIE = 157336;
const RID = `${MOVIE}_${ALICE}`;

let env;
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

// main.js saveReview ile aynı alanlar
const review = (uid = ALICE, extra = {}) => ({
  movieId: MOVIE, movieTitle: 'Yıldızlararası', movieYear: '2014', moviePoster: '/abc.jpg',
  uid, authorName: 'Alice', authorPhoto: '', rating: 5, text: 'Muhteşem!',
  likeCount: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra
});
const seededReview = (extra = {}) => ({ ...review(), createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...extra });
const reviewRef = (fs, id = RID) => doc(fs, 'reviews', id);
const likeRef = (fs, uid, id = RID) => doc(fs, 'reviews', id, 'likes', uid);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe('yorum yazma', () => {
  test('geçerli yorum kaydedilir ve herkes okur', async () => {
    await assertSucceeds(setDoc(reviewRef(db(ALICE)), review()));
    await assertSucceeds(getDoc(reviewRef(db(BOB))));
    await assertSucceeds(getDocs(query(collection(db(BOB), 'reviews'), where('movieId', '==', MOVIE))));
  });
  test('giriş yapmayan okuyamaz', async () => {
    await seed(fs => setDoc(doc(fs, 'reviews', RID), seededReview()));
    await assertFails(getDoc(reviewRef(env.unauthenticatedContext().firestore())));
  });
  test('belge kimliği film_kullanıcı olmalı', async () => {
    await assertFails(setDoc(reviewRef(db(ALICE), `999_${ALICE}`), review()));
    await assertFails(setDoc(reviewRef(db(ALICE), `${MOVIE}_${BOB}`), review()));
  });
  test('başkası adına yorum yazılamaz', async () => {
    await assertFails(setDoc(reviewRef(db(EVE), `${MOVIE}_${EVE}`), review(ALICE)));
  });
  test('puan 1-5 tam sayı olmalı', async () => {
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { rating: 6 })));
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { rating: 0 })));
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { rating: 4.5 })));
  });
  test('500 karakterden uzun yorum reddedilir', async () => {
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { text: 'x'.repeat(501) })));
  });
  test('beğeni sayısı 0 ile başlamalı, ek alan reddedilir', async () => {
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { likeCount: 50 })));
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { isFeatured: true })));
  });
  test('afiş yalnızca TMDB yolu olabilir', async () => {
    await assertFails(setDoc(reviewRef(db(ALICE)), review(ALICE, { moviePoster: 'https://evil.example/x.jpg' })));
  });
  test('sahibi düzenler ama beğeni sayısını değiştiremez', async () => {
    await seed(fs => setDoc(doc(fs, 'reviews', RID), seededReview({ likeCount: 3 })));
    await assertSucceeds(updateDoc(reviewRef(db(ALICE)), { rating: 4, text: 'Yine de çok iyi', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(reviewRef(db(ALICE)), { likeCount: 99, updatedAt: serverTimestamp() }));
  });
  test('başkası düzenleyemez ve silemez; sahibi siler', async () => {
    await seed(fs => setDoc(doc(fs, 'reviews', RID), seededReview()));
    await assertFails(updateDoc(reviewRef(db(EVE)), { text: 'hack', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(reviewRef(db(EVE))));
    await assertSucceeds(deleteDoc(reviewRef(db(ALICE))));
  });
});

describe('beğeni', () => {
  beforeEach(async () => { await seed(fs => setDoc(doc(fs, 'reviews', RID), seededReview())); });
  const like = fs => {
    const b = writeBatch(fs);
    b.set(likeRef(fs, BOB), { uid: BOB, createdAt: serverTimestamp() });
    b.update(reviewRef(fs), { likeCount: increment(1) });
    return b.commit();
  };
  test('beğeni + sayaç tek batch ile kabul edilir', async () => {
    await assertSucceeds(like(db(BOB)));
  });
  test('beğeniyi geri alma (-1) kabul edilir', async () => {
    await like(db(BOB));
    const fs = db(BOB);
    const b = writeBatch(fs);
    b.delete(likeRef(fs, BOB));
    b.update(reviewRef(fs), { likeCount: increment(-1) });
    await assertSucceeds(b.commit());
  });
  test('sayaç olmadan beğeni yazılamaz', async () => {
    await assertFails(setDoc(likeRef(db(BOB), BOB), { uid: BOB, createdAt: serverTimestamp() }));
  });
  test('beğeni olmadan sayaç artırılamaz / +2 yapılamaz', async () => {
    await assertFails(updateDoc(reviewRef(db(BOB)), { likeCount: increment(1) }));
    const fs = db(BOB);
    const b = writeBatch(fs);
    b.set(likeRef(fs, BOB), { uid: BOB, createdAt: serverTimestamp() });
    b.update(reviewRef(fs), { likeCount: increment(2) });
    await assertFails(b.commit());
  });
  test('aynı kişi iki kez beğenemez', async () => {
    await like(db(BOB));
    await assertFails(like(db(BOB)));
  });
  test('kendi yorumunu beğenemez', async () => {
    const fs = db(ALICE);
    const b = writeBatch(fs);
    b.set(likeRef(fs, ALICE), { uid: ALICE, createdAt: serverTimestamp() });
    b.update(reviewRef(fs), { likeCount: increment(1) });
    await assertFails(b.commit());
  });
  test('başkası adına beğeni yazılamaz', async () => {
    const fs = db(EVE);
    const b = writeBatch(fs);
    b.set(likeRef(fs, BOB), { uid: BOB, createdAt: serverTimestamp() });
    b.update(reviewRef(fs), { likeCount: increment(1) });
    await assertFails(b.commit());
  });
});

describe('yorum şikâyeti', () => {
  beforeEach(async () => { await seed(fs => setDoc(doc(fs, 'reviews', RID), seededReview())); });
  const rep = extra => ({ reporterUid: BOB, reportedUid: ALICE, reviewId: RID, reason: 'inappropriate', createdAt: serverTimestamp(), ...extra });
  test('yorum sahibini şikâyet etmek kabul edilir', async () => {
    await assertSucceeds(addDoc(collection(db(BOB), 'reports'), rep()));
  });
  test('yorum başkasına aitse reddedilir', async () => {
    await assertFails(addDoc(collection(db(BOB), 'reports'), rep({ reportedUid: EVE })));
  });
});
