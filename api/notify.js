// Bildirim gönderici (Faz 2). Vercel sunucusuz fonksiyonu.
//
// İstemci, kendi yaptığı bir işlemden hemen sonra çağırır (ilgi, eşleşme, mesaj).
// Sunucu her şeyi Firestore'dan kendisi doğrular; istemcinin söylediği metne güvenmez:
//  - çağıran gerçekten giriş yapmış mı (Firebase ID token),
//  - olay gerçekten var mı, onu çağıran mı yaptı, yeni mi,
//  - alıcı kim (istemci seçemez).
// Sonra alıcının kayıtlı cihazlarına FCM ile bildirim yollar.

import { getAdmin } from './_lib/admin.js';

const FRESH_MS = 3 * 60 * 1000;        // olay en fazla 3 dk önce olmuş olmalı
const DEDUPE_MS = 10 * 60 * 1000;      // aynı ilgi/eşleşme için 10 dk'da bir bildirim
const ID = /^[A-Za-z0-9_-]{1,128}$/;

const ms = t => (t && typeof t.toMillis === 'function') ? t.toMillis() : 0;
const fresh = t => Date.now() - ms(t) < FRESH_MS;
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export async function buildEvent(db, uid, body) {
  const { type } = body;
  if (type === 'interest') {
    const { inviteId } = body;
    if (!ID.test(inviteId || '')) return null;
    const [inv, interest] = await Promise.all([
      db.doc(`movieDates/${inviteId}`).get(),
      db.doc(`movieDates/${inviteId}/interests/${uid}`).get()
    ]);
    if (!inv.exists || !interest.exists) return null;
    const i = interest.data(), p = inv.data();
    if (i.status !== 'pending' || p.ownerUid === uid || !fresh(i.updatedAt || i.createdAt)) return null;
    return {
      to: p.ownerUid,
      dedupe: `interest_${inviteId}_${uid}`,
      title: '🍿 Planına yeni ilgi',
      body: `${clip(i.displayName, 40) || 'Bir FIYOMO üyesi'}, "${clip(p.movie, 60)}" planına ilgi gösterdi.`,
      url: '/app/?action=interests&id=' + inviteId,
      tag: `interest-${inviteId}`
    };
  }
  if (type === 'match') {
    const { matchId } = body;
    if (!ID.test(matchId || '')) return null;
    const snap = await db.doc(`matches/${matchId}`).get();
    if (!snap.exists) return null;
    const m = snap.data();
    if (m.hostUid !== uid || m.status !== 'matched' || !fresh(m.createdAt)) return null;
    const idx = (m.participantUids || []).findIndex(u => u !== uid);
    if (idx < 0) return null;
    return {
      to: m.participantUids[idx],
      dedupe: `match_${matchId}`,
      title: '🎉 Eşleştiniz!',
      body: `${clip(m.participantNames?.[0], 40) || 'Plan sahibi'} seni "${clip(m.movie, 60)}" planı için kabul etti. Hemen yaz!`,
      url: '/app/?action=chat&id=' + matchId,
      tag: `match-${matchId}`
    };
  }
  if (type === 'message') {
    const { matchId, messageId } = body;
    if (!ID.test(matchId || '') || !ID.test(messageId || '')) return null;
    const [mSnap, msgSnap] = await Promise.all([
      db.doc(`matches/${matchId}`).get(),
      db.doc(`matches/${matchId}/messages/${messageId}`).get()
    ]);
    if (!mSnap.exists || !msgSnap.exists) return null;
    const m = mSnap.data(), msg = msgSnap.data();
    if (msg.senderUid !== uid || m.status !== 'matched' || !fresh(msg.createdAt)) return null;
    const me = (m.participantUids || []).indexOf(uid);
    const idx = (m.participantUids || []).findIndex(u => u !== uid);
    if (me < 0 || idx < 0) return null;
    return {
      to: m.participantUids[idx],
      dedupe: null,
      title: `💬 ${clip(m.participantNames?.[me], 40) || 'Yeni mesaj'}`,
      body: clip(msg.text, 140),
      url: '/app/?action=chat&id=' + matchId,
      tag: `chat-${matchId}`
    };
  }
  if (type === 'checkin') {
    // Faz 3: buluşma günü "Sinemaya geldim".
    const { matchId } = body;
    if (!ID.test(matchId || '')) return null;
    const snap = await db.doc(`matches/${matchId}`).get();
    if (!snap.exists) return null;
    const m = snap.data();
    const me = (m.participantUids || []).indexOf(uid);
    const idx = (m.participantUids || []).findIndex(u => u !== uid);
    if (me < 0 || idx < 0 || m.status !== 'matched' || !fresh(m.checkins?.[uid])) return null;
    const both = !!m.checkins?.[m.participantUids[idx]];
    const name = clip(m.participantNames?.[me], 40) || 'Eşleştiğin kişi';
    return {
      to: m.participantUids[idx],
      dedupe: `checkin_${matchId}_${uid}`,
      title: both ? '🎬 Buluştunuz!' : '📍 Sinemaya geldi',
      body: both
        ? `${name} da geldi. İyi seyirler!`
        : `${name}, "${clip(m.movie, 60)}" için ${clip(m.cinema, 50) || 'sinemaya'} geldi.`,
      url: '/app/?action=chat&id=' + matchId,
      tag: `checkin-${matchId}`
    };
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const admin = getAdmin();
  if (!admin) return res.status(503).json({ error: 'not_configured' });

  const auth = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!auth) return res.status(401).json({ error: 'auth' });
  let uid;
  try { uid = (await admin.auth.verifyIdToken(auth[1])).uid; }
  catch { return res.status(401).json({ error: 'auth' }); }

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }

  try {
    const { db, messaging } = admin;
    const event = await buildEvent(db, uid, body);
    if (!event) return res.status(200).json({ sent: 0, reason: 'skipped' });

    // Aynı olay için tekrar tekrar bildirim gitmesin (ilgiyi aç-kapa yapmak gibi).
    if (event.dedupe) {
      const logRef = db.doc(`notificationLog/${event.dedupe}`);
      const skip = await db.runTransaction(async tx => {
        const log = await tx.get(logRef);
        if (log.exists && Date.now() - ms(log.data().sentAt) < DEDUPE_MS) return true;
        tx.set(logRef, { sentAt: new Date(), to: event.to });
        return false;
      });
      if (skip) return res.status(200).json({ sent: 0, reason: 'dedupe' });
    }

    const tokenSnap = await db.collection(`users/${event.to}/fcmTokens`).limit(10).get();
    const tokens = tokenSnap.docs.map(d => d.id);
    if (!tokens.length) return res.status(200).json({ sent: 0, reason: 'no_tokens' });

    const result = await messaging.sendEachForMulticast({
      tokens,
      data: { title: event.title, body: event.body, url: event.url, tag: event.tag },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } }
    });

    // Geçersiz cihaz anahtarlarını temizle.
    const dead = [];
    result.responses.forEach((r, i) => {
      const code = r.error?.code || '';
      if (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token') || code.includes('invalid-argument')) dead.push(tokens[i]);
    });
    await Promise.all(dead.map(t => db.doc(`users/${event.to}/fcmTokens/${t}`).delete().catch(() => {})));

    return res.status(200).json({ sent: result.successCount });
  } catch (error) {
    console.error('notify failed', error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
