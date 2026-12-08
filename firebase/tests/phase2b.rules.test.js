// FIYOMO — Faz 2b güvenlik kuralı testleri (users, publicProfiles, movieDates, ilgi sayacı)
// Çalıştırma: firebase/ klasöründe `npm test` (yalnızca yerel Emulator + demo-fiyomo).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection,
  serverTimestamp, writeBatch, increment, Timestamp
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const HOST = 'host', ALICE = 'alice', BOB = 'bob';
const INVITE = 'inv1';
const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/ACg8ocExample=s96-c';
const POSTER = 'https://image.tmdb.org/t/p/w342/abc.jpg';

let env;
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

// main.js publishSharedInvite ile aynı alanlar
const newInvite = (owner, extra = {}) => ({
  ownerUid: owner, authorName: 'Host', authorPhoto: GOOGLE_PHOTO, city: 'İstanbul',
  kind: 'tickets', movie: 'Örümcek-Adam', movieId: 969681, moviePoster: POSTER,
  cinema: 'Paribu Cineverse Kanyon', when: '2026-12-31T18:00:00.000Z',
  message: 'İki biletim var.', interestCount: 0, status: 'open',
  createdAt: serverTimestamp(), ...extra
});
const seededInvite = (extra = {}) => ({ ...newInvite(HOST), createdAt: Timestamp.now(), ...extra });
const newInterest = uid => ({
  userUid: uid, displayName: uid[0].toUpperCase() + uid.slice(1), photoURL: '',
  status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
});
const seededInterest = (uid, status) => ({
  userUid: uid, displayName: 'X', photoURL: '', status,
  createdAt: Timestamp.now(), updatedAt: Timestamp.now()
});
const inviteRef = fs => doc(fs, 'movieDates', INVITE);
const interestRef = (fs, uid) => doc(fs, 'movieDates', INVITE, 'interests', uid);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe('users', () => {
  test('sahibi uygulamanın alanlarını yazar', async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), 'users', ALICE),
      { uid: ALICE, email: 'a@example.com', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }));
  });
  test('bilinmeyen alan reddedilir', async () => {
    await assertFails(setDoc(doc(db(ALICE), 'users', ALICE), { uid: ALICE, isAdmin: true }));
  });
  test('başkasının belgesi okunamaz', async () => {
    await seed(fs => setDoc(doc(fs, 'users', BOB), { uid: BOB, email: 'b@example.com' }));
    await assertFails(getDoc(doc(db(ALICE), 'users', BOB)));
  });
});

describe('publicProfiles', () => {
  const profile = { uid: ALICE, displayName: 'Alice', photoURL: GOOGLE_PHOTO, age: 27, gender: 'Woman',
    city: 'İstanbul', district: 'Kadıköy', bio: 'Merhaba', languages: ['Türkçe'],
    favoriteGenres: ['Dram'], favoriteMovies: ['Yıldızlararası'],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  test('geçerli profil kaydedilir', async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), 'publicProfiles', ALICE), profile, { merge: true }));
  });
  test('18 yaş altı reddedilir', async () => {
    await assertFails(setDoc(doc(db(ALICE), 'publicProfiles', ALICE), { ...profile, age: 16 }));
  });
  test('rastgele foto adresi reddedilir', async () => {
    await assertFails(setDoc(doc(db(ALICE), 'publicProfiles', ALICE), { ...profile, photoURL: 'https://evil.example/x.png' }));
  });
  test('başkasının profili yazılamaz', async () => {
    await assertFails(setDoc(doc(db(BOB), 'publicProfiles', ALICE), profile));
  });
  test('eski belgedeki tanımsız alan, dokunulmadıkça güncellemeyi engellemez', async () => {
    await seed(fs => setDoc(doc(fs, 'publicProfiles', ALICE), { uid: ALICE, displayName: 'A', legacy: 'x' }));
    await assertSucceeds(setDoc(doc(db(ALICE), 'publicProfiles', ALICE), { displayName: 'Alice', updatedAt: serverTimestamp() }, { merge: true }));
  });
  test('giriş yapmış herkes okuyabilir', async () => {
    await seed(fs => setDoc(doc(fs, 'publicProfiles', ALICE), { uid: ALICE, displayName: 'A' }));
    await assertSucceeds(getDoc(doc(db(BOB), 'publicProfiles', ALICE)));
  });
});

describe('movieDates oluşturma', () => {
  test('uygulamanın gönderdiği plan kabul edilir', async () => {
    await assertSucceeds(addDoc(collection(db(HOST), 'movieDates'), newInvite(HOST)));
  });
  test('başkası adına plan reddedilir', async () => {
    await assertFails(addDoc(collection(db(ALICE), 'movieDates'), newInvite(HOST)));
  });
  test('sayaç 0 dışında başlatılamaz', async () => {
    await assertFails(addDoc(collection(db(HOST), 'movieDates'), newInvite(HOST, { interestCount: 50 })));
  });
  test('TMDB dışı afiş reddedilir', async () => {
    await assertFails(addDoc(collection(db(HOST), 'movieDates'), newInvite(HOST, { moviePoster: 'https://evil.example/p.jpg' })));
  });
  test('elle yazılan film (movieId null, afiş boş) kabul edilir', async () => {
    await assertSucceeds(addDoc(collection(db(HOST), 'movieDates'), newInvite(HOST, { movieId: null, moviePoster: '' })));
  });
  test('bilinmeyen alan reddedilir', async () => {
    await assertFails(addDoc(collection(db(HOST), 'movieDates'), newInvite(HOST, { featured: true })));
  });
});

describe('movieDates güncelleme ve ilgi sayacı', () => {
  beforeEach(async () => { await seed(fs => setDoc(inviteRef(fs), seededInvite())); });

  test('ilgi gönderirken sayaç +1 (toplu yazma) kabul edilir', async () => {
    const fs = db(ALICE);
    const b = writeBatch(fs);
    b.set(interestRef(fs, ALICE), newInterest(ALICE));
    b.update(inviteRef(fs), { interestCount: increment(1) });
    await assertSucceeds(b.commit());
  });
  test('ilgi kaydı olmadan sayaç artırılamaz', async () => {
    await assertFails(updateDoc(inviteRef(db(ALICE)), { interestCount: increment(1) }));
  });
  test('sayaç +2 artırılamaz', async () => {
    const fs = db(ALICE);
    const b = writeBatch(fs);
    b.set(interestRef(fs, ALICE), newInterest(ALICE));
    b.update(inviteRef(fs), { interestCount: increment(2) });
    await assertFails(b.commit());
  });
  test('zaten bekleyen ilgisi varken tekrar +1 yapılamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(updateDoc(inviteRef(db(ALICE)), { interestCount: increment(1) }));
  });
  test('ilgiyi geri çekerken sayaç -1 kabul edilir', async () => {
    await seed(async fs => {
      await setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending'));
      await updateDoc(inviteRef(fs), { interestCount: 1 });
    });
    const fs = db(ALICE);
    const b = writeBatch(fs);
    b.update(interestRef(fs, ALICE), { status: 'withdrawn', updatedAt: serverTimestamp() });
    b.update(inviteRef(fs), { interestCount: increment(-1) });
    await assertSucceeds(b.commit());
  });
  test('başkası sayaç dışında alan değiştiremez', async () => {
    await assertFails(updateDoc(inviteRef(db(ALICE)), { movie: 'Başka film' }));
  });
  test('sahibi sayacı ve durumu güncelleyebilir', async () => {
    await assertSucceeds(updateDoc(inviteRef(db(HOST)), { interestCount: 3 }));
    await assertSucceeds(updateDoc(inviteRef(db(HOST)), { status: 'closed' }));
  });
  test('sahibi sahipliği değiştiremez', async () => {
    await assertFails(updateDoc(inviteRef(db(HOST)), { ownerUid: ALICE }));
  });
  test('sahibi sayacı negatife indiremez', async () => {
    await assertFails(updateDoc(inviteRef(db(HOST)), { interestCount: -1 }));
  });
  test('başkası planı silemez, sahibi silebilir', async () => {
    await assertFails(deleteDoc(inviteRef(db(ALICE))));
    await assertSucceeds(deleteDoc(inviteRef(db(HOST))));
  });
});
