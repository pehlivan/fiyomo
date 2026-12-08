// FIYOMO — Faz 1 güvenlik kuralı testleri (mesajlar, engelleme, şikâyet)
// Çalıştırma: firebase/ klasöründe Emulator ile (yalnızca demo-fiyomo; canlıya dokunmaz).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, addDoc, collection,
  query, orderBy, limit, serverTimestamp, writeBatch, Timestamp
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const HOST = 'host', ALICE = 'alice', EVE = 'eve';
const MATCH = 'inv1_alice';

let env;
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = fn => env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));

const seededMatch = (extra = {}) => ({
  inviteId: 'inv1', hostUid: HOST, participantUids: [HOST, ALICE], participantNames: ['Host', 'Alice'],
  movie: 'Film', cinema: 'Salon', when: '2026-12-31T18:00:00.000Z', status: 'matched',
  createdAt: Timestamp.now(), ...extra
});
const msg = (uid, text = 'Merhaba!') => ({ senderUid: uid, text, createdAt: serverTimestamp() });
const matchRef = fs => doc(fs, 'matches', MATCH);
const msgs = fs => collection(fs, 'matches', MATCH, 'messages');

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seed(fs => setDoc(doc(fs, 'matches', MATCH), seededMatch()));
});

describe('messages', () => {
  test('katılımcı mesaj gönderir ve özeti günceller (tek batch)', async () => {
    const fs = db(ALICE);
    const b = writeBatch(fs);
    b.set(doc(msgs(fs)), msg(ALICE));
    b.update(matchRef(fs), { lastMessageAt: serverTimestamp(), lastMessageText: 'Merhaba!', lastSenderUid: ALICE });
    await assertSucceeds(b.commit());
  });
  test('katılımcı mesajları dinleyebilir', async () => {
    await assertSucceeds(getDocs(query(msgs(db(HOST)), orderBy('createdAt'), limit(200))));
  });
  test('dışarıdan biri okuyamaz ve yazamaz', async () => {
    await assertFails(getDocs(msgs(db(EVE))));
    await assertFails(addDoc(msgs(db(EVE)), msg(EVE)));
  });
  test('başkası adına gönderilemez', async () => {
    await assertFails(addDoc(msgs(db(ALICE)), msg(HOST)));
  });
  test('boş veya çok uzun mesaj reddedilir', async () => {
    await assertFails(addDoc(msgs(db(ALICE)), msg(ALICE, '')));
    await assertFails(addDoc(msgs(db(ALICE)), msg(ALICE, 'x'.repeat(1001))));
  });
  test('ek alan reddedilir', async () => {
    await assertFails(addDoc(msgs(db(ALICE)), { ...msg(ALICE), isAdmin: true }));
  });
  test('mesaj düzenlenemez ve silinemez', async () => {
    await seed(fs => setDoc(doc(fs, 'matches', MATCH, 'messages', 'm1'), { senderUid: ALICE, text: 'a', createdAt: Timestamp.now() }));
    const ref = doc(db(ALICE), 'matches', MATCH, 'messages', 'm1');
    await assertFails(updateDoc(ref, { text: 'b' }));
    await assertFails(deleteDoc(ref));
  });
  test('engellenmiş sohbete mesaj gönderilemez', async () => {
    await seed(fs => setDoc(doc(fs, 'matches', MATCH), seededMatch({ status: 'blocked', blockedBy: HOST })));
    await assertFails(addDoc(msgs(db(ALICE)), msg(ALICE)));
    await assertFails(addDoc(msgs(db(HOST)), msg(HOST)));
  });
});

describe('match güncelleme', () => {
  test('özet başkası adına yazılamaz', async () => {
    await assertFails(updateDoc(matchRef(db(ALICE)), { lastMessageAt: serverTimestamp(), lastMessageText: 'x', lastSenderUid: HOST }));
  });
  test('diğer alanlar değiştirilemez', async () => {
    await assertFails(updateDoc(matchRef(db(ALICE)), { movie: 'Başka' }));
    await assertFails(updateDoc(matchRef(db(ALICE)), { participantUids: [ALICE, EVE] }));
  });
  test('dışarıdan biri güncelleyemez', async () => {
    await assertFails(updateDoc(matchRef(db(EVE)), { status: 'blocked', blockedBy: EVE }));
  });
  test('katılımcı engeller, yalnızca kendisi kaldırır', async () => {
    await assertSucceeds(updateDoc(matchRef(db(ALICE)), { status: 'blocked', blockedBy: ALICE }));
    await assertFails(updateDoc(matchRef(db(HOST)), { status: 'matched', blockedBy: deleteField() }));
    await assertSucceeds(updateDoc(matchRef(db(ALICE)), { status: 'matched', blockedBy: deleteField() }));
  });
  test('başkası adına engelleme yapılamaz', async () => {
    await assertFails(updateDoc(matchRef(db(ALICE)), { status: 'blocked', blockedBy: HOST }));
  });
  test('engellendikten sonra da okunabilir, silinemez', async () => {
    await seed(fs => setDoc(doc(fs, 'matches', MATCH), seededMatch({ status: 'blocked', blockedBy: HOST })));
    await assertSucceeds(getDoc(matchRef(db(ALICE))));
    await assertFails(deleteDoc(matchRef(db(ALICE))));
  });
});

describe('favori filmler', () => {
  const films = n => Array.from({ length: n }, (_, i) => ({ id: 100 + i, title: `Film ${i}`, poster: '/abc.jpg' }));
  const base = { uid: ALICE, displayName: 'Alice', updatedAt: serverTimestamp() };
  test('10 favori film kaydedilir', async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), 'publicProfiles', ALICE),
      { ...base, favoriteFilms: films(10), favoriteMovies: films(10).map(f => f.title) }, { merge: true }));
  });
  test('10\'dan fazla favori reddedilir', async () => {
    await assertFails(setDoc(doc(db(ALICE), 'publicProfiles', ALICE), { ...base, favoriteFilms: films(11) }, { merge: true }));
  });
  test('liste olmayan değer reddedilir', async () => {
    await assertFails(setDoc(doc(db(ALICE), 'publicProfiles', ALICE), { ...base, favoriteFilms: 'Film' }, { merge: true }));
  });
  test('başkasının favorileri yazılamaz', async () => {
    await assertFails(setDoc(doc(db(EVE), 'publicProfiles', ALICE), { ...base, favoriteFilms: films(1) }, { merge: true }));
  });
});

describe('bildirim anahtarları (fcmTokens)', () => {
  const TOKEN = 'fcm_token_example_1234567890:APA91b-abc_def';
  const tok = (extra = {}) => ({ token: TOKEN, platform: 'android', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra });
  const ref = (fs, uid = ALICE, id = TOKEN) => doc(fs, 'users', uid, 'fcmTokens', id);
  test('sahibi kendi anahtarını kaydeder, okur ve siler', async () => {
    await assertSucceeds(setDoc(ref(db(ALICE)), tok()));
    await assertSucceeds(getDoc(ref(db(ALICE))));
    await assertSucceeds(deleteDoc(ref(db(ALICE))));
  });
  test('başkasının anahtarı okunamaz ve yazılamaz', async () => {
    await seed(fs => setDoc(doc(fs, 'users', ALICE, 'fcmTokens', TOKEN), { token: TOKEN }));
    await assertFails(getDoc(ref(db(EVE))));
    await assertFails(setDoc(ref(db(EVE)), tok()));
  });
  test('belge kimliği anahtarla aynı olmalı', async () => {
    await assertFails(setDoc(ref(db(ALICE), ALICE, 'baska_bir_kimlik_1234567890'), tok()));
  });
  test('ek alan reddedilir', async () => {
    await assertFails(setDoc(ref(db(ALICE)), tok({ uid: EVE })));
  });
});

describe('reports', () => {
  const report = (extra = {}) => ({ reporterUid: ALICE, reportedUid: HOST, matchId: MATCH,
    reason: 'harassment', details: 'Rahatsız edici mesajlar', createdAt: serverTimestamp(), ...extra });
  test('katılımcı şikâyet eder', async () => {
    await assertSucceeds(addDoc(collection(db(ALICE), 'reports'), report()));
  });
  test('şikâyet okunamaz', async () => {
    await seed(fs => setDoc(doc(fs, 'reports', 'r1'), { reporterUid: ALICE }));
    await assertFails(getDoc(doc(db(ALICE), 'reports', 'r1')));
  });
  test('başkası adına veya kendini şikâyet reddedilir', async () => {
    await assertFails(addDoc(collection(db(ALICE), 'reports'), report({ reporterUid: HOST })));
    await assertFails(addDoc(collection(db(ALICE), 'reports'), report({ reportedUid: ALICE })));
  });
  test('geçersiz sebep reddedilir', async () => {
    await assertFails(addDoc(collection(db(ALICE), 'reports'), report({ reason: 'xyz' })));
  });
  test('eşleşmede olmayan biri o eşleşme üzerinden şikâyet edemez', async () => {
    await assertFails(addDoc(collection(db(EVE), 'reports'), report({ reporterUid: EVE })));
  });
});
