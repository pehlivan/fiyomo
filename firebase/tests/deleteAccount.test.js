// api/delete-account.js silme mantığı (Emulator, demo-fiyomo; canlıya ve Vercel Blob'a dokunmaz).
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { deleteAccountData, DELETED_NAME } from '../../api/delete-account.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'delete-test');
const db = getFirestore(app);
const ME = 'leaverUid001', HOST = 'hostUid00001', FRIEND = 'friendUid001';
const PHOTO = `https://abc123xyz.public.blob.vercel-storage.com/profile-photos/${ME}/photo-Xk29fQ7LmB.webp`;
const now = Timestamp.now();
const exists = async path => (await db.doc(path).get()).exists;

async function clearAll() {
  for (const c of ['movieDates', 'matches', 'reviews', 'reports', 'publicProfiles', 'users', 'referrals', 'meetSurveys', 'signupSources']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

describe('hesabımı sil', () => {
  let removed = [];
  let summary;

  before(async () => {
    await clearAll();
    // Silinecek kişi
    await db.doc(`users/${ME}`).set({ uid: ME, email: 'x@example.com', createdAt: now });
    await db.doc(`users/${ME}/fcmTokens/tok123`).set({ token: 'tok123' });
    await db.doc(`publicProfiles/${ME}`).set({ uid: ME, displayName: 'Ayrılan', photoURL: PHOTO });
    await db.doc(`referrals/${ME}`).set({ inviterUid: HOST, createdAt: now });
    await db.doc(`signupSources/${ME}`).set({ source: 'paylasim', createdAt: now });
    // Kendi planı (başkasının ilgisiyle)
    await db.doc('movieDates/myPlan').set({ ownerUid: ME, movie: 'A', interestCount: 1 });
    await db.doc(`movieDates/myPlan/interests/${FRIEND}`).set({ userUid: FRIEND, status: 'pending' });
    // Başkasının planına bekleyen ilgisi ve kabul edilmiş ilgisi
    await db.doc('movieDates/hostPlan').set({ ownerUid: HOST, movie: 'B', interestCount: 2 });
    await db.doc(`movieDates/hostPlan/interests/${ME}`).set({ userUid: ME, status: 'pending' });
    await db.doc(`movieDates/hostPlan/interests/${FRIEND}`).set({ userUid: FRIEND, status: 'pending' });
    await db.doc('movieDates/hostPlan2').set({ ownerUid: HOST, movie: 'C', interestCount: 0 });
    await db.doc(`movieDates/hostPlan2/interests/${ME}`).set({ userUid: ME, status: 'accepted' });
    // Eşleşme ve mesajlar
    await db.doc(`matches/hostPlan2_${ME}`).set({
      participantUids: [HOST, ME], participantNames: ['Host', 'Ayrılan'], status: 'matched',
      lastSenderUid: ME, lastMessageText: 'görüşürüz', metAt: now
    });
    await db.doc(`matches/hostPlan2_${ME}/messages/m1`).set({ senderUid: HOST, text: 'selam', createdAt: now });
    await db.doc(`matches/hostPlan2_${ME}/messages/m2`).set({ senderUid: ME, text: 'görüşürüz', createdAt: now });
    // Yorumlar ve beğeniler
    await db.doc(`reviews/7_${ME}`).set({ uid: ME, movieId: 7, likeCount: 1 });
    await db.doc(`reviews/7_${ME}/likes/${HOST}`).set({ uid: HOST });
    await db.doc(`reviews/7_${HOST}`).set({ uid: HOST, movieId: 7, likeCount: 2 });
    await db.doc(`reviews/7_${HOST}/likes/${ME}`).set({ uid: ME });
    await db.doc(`reviews/7_${HOST}/likes/${FRIEND}`).set({ uid: FRIEND });
    // Buluşma sonrası cevap ve şikâyet
    await db.doc(`meetSurveys/hostPlan2_${ME}_${ME}`).set({ uid: ME, matchId: `hostPlan2_${ME}`, answer: 'no' });
    await db.doc(`meetSurveys/hostPlan2_${ME}_${HOST}`).set({ uid: HOST, matchId: `hostPlan2_${ME}`, answer: 'yes' });
    await db.doc('reports/r1').set({ reporterUid: ME, reportedUid: HOST, reason: 'spam', createdAt: now });
    // Başka bir kullanıcının verisi (dokunulmamalı)
    await db.doc(`publicProfiles/${FRIEND}`).set({ uid: FRIEND, displayName: 'Arkadaş' });

    summary = await deleteAccountData({ db, FieldValue, uid: ME, removePhoto: async url => { removed.push(url); } });
  });

  test('profil, özel belge, bildirim anahtarı ve fotoğraf silinir', async () => {
    assert.equal(await exists(`publicProfiles/${ME}`), false);
    assert.equal(await exists(`users/${ME}`), false);
    assert.equal(await exists(`users/${ME}/fcmTokens/tok123`), false);
    assert.deepEqual(removed, [PHOTO]);
  });
  test('kendi planı ilgileriyle silinir; başka planlardaki ilgileri silinir ve sayaç düşer', async () => {
    assert.equal(await exists('movieDates/myPlan'), false);
    assert.equal(await exists(`movieDates/myPlan/interests/${FRIEND}`), false);
    assert.equal(await exists(`movieDates/hostPlan/interests/${ME}`), false);
    assert.equal(await exists(`movieDates/hostPlan/interests/${FRIEND}`), true);
    assert.equal((await db.doc('movieDates/hostPlan').get()).get('interestCount'), 1);
    assert.equal(await exists(`movieDates/hostPlan2/interests/${ME}`), false);
    assert.equal((await db.doc('movieDates/hostPlan2').get()).get('interestCount'), 0); // kabul edilmiş ilgi sayaçta değildi
  });
  test('eşleşme karşı tarafta kapanır, yalnızca kendi mesajları silinir', async () => {
    const m = (await db.doc(`matches/hostPlan2_${ME}`).get()).data();
    assert.equal(m.status, 'deleted');
    assert.equal(m.deletedBy, ME);
    assert.deepEqual(m.participantNames, ['Host', DELETED_NAME]);
    assert.equal(m.lastMessageText, undefined);
    assert.equal(await exists(`matches/hostPlan2_${ME}/messages/m1`), true);
    assert.equal(await exists(`matches/hostPlan2_${ME}/messages/m2`), false);
  });
  test('yorumları ve verdiği beğeniler silinir, sayaç düşer', async () => {
    assert.equal(await exists(`reviews/7_${ME}`), false);
    assert.equal(await exists(`reviews/7_${ME}/likes/${HOST}`), false);
    assert.equal(await exists(`reviews/7_${HOST}/likes/${ME}`), false);
    assert.equal(await exists(`reviews/7_${HOST}/likes/${FRIEND}`), true);
    assert.equal((await db.doc(`reviews/7_${HOST}`).get()).get('likeCount'), 1);
  });
  test('davet, kaynak ve kendi cevabı silinir; şikâyet ve başkalarının verisi kalır', async () => {
    assert.equal(await exists(`referrals/${ME}`), false);
    assert.equal(await exists(`signupSources/${ME}`), false);
    assert.equal(await exists(`meetSurveys/hostPlan2_${ME}_${ME}`), false);
    assert.equal(await exists(`meetSurveys/hostPlan2_${ME}_${HOST}`), true);
    assert.equal(await exists('reports/r1'), true);
    assert.equal(await exists(`publicProfiles/${FRIEND}`), true);
  });
  test('özet sayılar ve tekrar çağrılabilirlik', async () => {
    assert.deepEqual(summary, { plans: 1, interests: 2, reviews: 1, likes: 1, matches: 1, messages: 1, surveys: 1 });
    const again = await deleteAccountData({ db, FieldValue, uid: ME });
    assert.equal(again.plans + again.interests + again.reviews + again.likes + again.messages + again.surveys, 0);
  });
});
