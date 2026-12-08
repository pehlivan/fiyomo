// api/notify.js olay doğrulaması (Emulator, demo-fiyomo; canlıya dokunmaz).
import { describe, test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { buildEvent } from '../../api/notify.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'notify-test');
const db = getFirestore(app);
const now = () => Timestamp.now();
const old = () => Timestamp.fromMillis(Date.now() - 60 * 60 * 1000);

async function clear() {
  for (const c of ['movieDates', 'matches']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

before(clear);
beforeEach(clear);

describe('interest', () => {
  beforeEach(async () => {
    await db.doc('movieDates/inv1').set({ ownerUid: 'host', movie: 'Dune', status: 'open' });
  });
  test('yeni bekleyen ilgi → plan sahibine', async () => {
    await db.doc('movieDates/inv1/interests/alice').set({ status: 'pending', displayName: 'Alice', updatedAt: now() });
    const e = await buildEvent(db, 'alice', { type: 'interest', inviteId: 'inv1' });
    assert.equal(e.to, 'host');
    assert.match(e.body, /Alice/);
  });
  test('ilgi yoksa / başkası adına / eskiyse gönderilmez', async () => {
    assert.equal(await buildEvent(db, 'alice', { type: 'interest', inviteId: 'inv1' }), null);
    await db.doc('movieDates/inv1/interests/alice').set({ status: 'pending', displayName: 'A', updatedAt: old() });
    assert.equal(await buildEvent(db, 'alice', { type: 'interest', inviteId: 'inv1' }), null);
    assert.equal(await buildEvent(db, 'eve', { type: 'interest', inviteId: 'inv1' }), null);
  });
  test('geri çekilmiş ilgi gönderilmez', async () => {
    await db.doc('movieDates/inv1/interests/alice').set({ status: 'withdrawn', displayName: 'A', updatedAt: now() });
    assert.equal(await buildEvent(db, 'alice', { type: 'interest', inviteId: 'inv1' }), null);
  });
  test('geçersiz kimlik reddedilir', async () => {
    assert.equal(await buildEvent(db, 'alice', { type: 'interest', inviteId: '../users/x' }), null);
  });
});

describe('match ve message', () => {
  beforeEach(async () => {
    await db.doc('matches/m1').set({ hostUid: 'host', participantUids: ['host', 'alice'],
      participantNames: ['Host', 'Alice'], movie: 'Dune', status: 'matched', createdAt: now() });
  });
  test('eşleşme yalnızca plan sahibinden → diğer kişiye', async () => {
    const e = await buildEvent(db, 'host', { type: 'match', matchId: 'm1' });
    assert.equal(e.to, 'alice');
    assert.equal(await buildEvent(db, 'alice', { type: 'match', matchId: 'm1' }), null);
  });
  test('mesaj gönderenden → diğer kişiye, metin kısaltılır', async () => {
    await db.doc('matches/m1/messages/x1').set({ senderUid: 'alice', text: 'Merhaba! '.repeat(40), createdAt: now() });
    const e = await buildEvent(db, 'alice', { type: 'message', matchId: 'm1', messageId: 'x1' });
    assert.equal(e.to, 'host');
    assert.ok(e.body.length <= 140);
    assert.match(e.title, /Alice/);
  });
  test('başkasının mesajı için gönderilemez', async () => {
    await db.doc('matches/m1/messages/x1').set({ senderUid: 'alice', text: 'a', createdAt: now() });
    assert.equal(await buildEvent(db, 'host', { type: 'message', matchId: 'm1', messageId: 'x1' }), null);
    assert.equal(await buildEvent(db, 'eve', { type: 'message', matchId: 'm1', messageId: 'x1' }), null);
  });
  test('engellenmiş sohbette bildirim yok', async () => {
    await db.doc('matches/m1').update({ status: 'blocked', blockedBy: 'host' });
    await db.doc('matches/m1/messages/x1').set({ senderUid: 'alice', text: 'a', createdAt: now() });
    assert.equal(await buildEvent(db, 'alice', { type: 'message', matchId: 'm1', messageId: 'x1' }), null);
  });
  test('check-in: gelen kişiden → diğerine; ikisi de gelince "Buluştunuz"', async () => {
    assert.equal(await buildEvent(db, 'alice', { type: 'checkin', matchId: 'm1' }), null);
    await db.doc('matches/m1').update({ 'checkins.alice': now() });
    const e = await buildEvent(db, 'alice', { type: 'checkin', matchId: 'm1' });
    assert.equal(e.to, 'host');
    assert.match(e.title, /Sinemaya geldi/);
    assert.equal(await buildEvent(db, 'eve', { type: 'checkin', matchId: 'm1' }), null);
    await db.doc('matches/m1').update({ 'checkins.host': now() });
    const both = await buildEvent(db, 'host', { type: 'checkin', matchId: 'm1' });
    assert.equal(both.to, 'alice');
    assert.match(both.title, /Buluştunuz/);
  });
  test('check-in: eski kayıt veya engellenmiş eşleşme bildirilmez', async () => {
    await db.doc('matches/m1').update({ 'checkins.alice': old() });
    assert.equal(await buildEvent(db, 'alice', { type: 'checkin', matchId: 'm1' }), null);
    await db.doc('matches/m1').update({ 'checkins.alice': now(), status: 'blocked', blockedBy: 'host' });
    assert.equal(await buildEvent(db, 'alice', { type: 'checkin', matchId: 'm1' }), null);
  });
  test('bilinmeyen tür', async () => {
    assert.equal(await buildEvent(db, 'alice', { type: 'spam' }), null);
  });
});
