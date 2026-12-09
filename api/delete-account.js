// Hesabımı sil (KVKK m.11). Vercel sunucusuz fonksiyonu.
//
// Giriş yapan kişi kendi kimlik belirteciyle çağırır; sunucu Admin SDK ile kişinin verisini siler,
// en sonda Firebase Authentication hesabını kaldırır. Yarıda kalırsa tekrar çağrılabilir (aynı sonuç).
//
// Silinir: profil (ve Vercel Blob fotoğrafı), özel belge ve bildirim anahtarları, açtığı planlar
// (ilgileriyle), başka planlara gönderdiği ilgiler, yorumları (beğenileriyle), verdiği beğeniler,
// davet/kaynak kayıtları, buluşma sonrası cevapları, sohbetlerdeki kendi mesajları.
// Eşleşmeler karşı tarafta kalır ama kapanır: status 'deleted', ad "Silinmiş kullanıcı".
// Saklanır: şikâyet kayıtları (güvenlik ve yasal yükümlülük).

import { getAdmin } from './_lib/admin.js';
import { ownPhotoOf } from './upload-photo.js';

export const DELETED_NAME = 'Silinmiş kullanıcı';
const CHUNK = 400;

async function deleteRefs(db, refs) {
  for (let i = 0; i < refs.length; i += CHUNK) {
    const batch = db.batch();
    refs.slice(i, i + CHUNK).forEach(r => batch.delete(r));
    await batch.commit();
  }
}
// Belgeleri parça parça getirir (getAll en fazla birkaç yüz belge ile çağrılır).
async function getAllChunked(db, refs) {
  const out = [];
  for (let i = 0; i < refs.length; i += CHUNK) out.push(...await db.getAll(...refs.slice(i, i + CHUNK)));
  return out;
}

// Firestore'daki tüm kişisel veriyi siler; özet sayılar döndürür. Auth hesabına dokunmaz.
export async function deleteAccountData({ db, FieldValue, uid, removePhoto = async () => {} }) {
  const summary = { plans: 0, interests: 0, reviews: 0, likes: 0, matches: 0, messages: 0, surveys: 0 };

  // 1) Eşleşmeler: kendi mesajlarını sil, eşleşmeyi karşı taraf için kapat.
  const matches = await db.collection('matches').where('participantUids', 'array-contains', uid).get();
  for (const m of matches.docs) {
    const mine = await m.ref.collection('messages').where('senderUid', '==', uid).get();
    await deleteRefs(db, mine.docs.map(d => d.ref));
    summary.messages += mine.size;
    const d = m.data();
    const names = Array.isArray(d.participantNames) ? [...d.participantNames] : [];
    const idx = (d.participantUids || []).indexOf(uid);
    if (idx >= 0 && idx < names.length) names[idx] = DELETED_NAME;
    const update = { status: 'deleted', deletedBy: uid, deletedAt: FieldValue.serverTimestamp(), participantNames: names, blockedBy: FieldValue.delete() };
    if (d.lastSenderUid === uid) Object.assign(update, { lastMessageText: FieldValue.delete(), lastSenderUid: FieldValue.delete() });
    await m.ref.update(update);
    summary.matches++;
  }

  // 2) Başka planlara gönderdiği ilgiler (bekleyen ilgi sayaçtan düşülür) ve kendi planları.
  const plans = await db.collection('movieDates').select('ownerUid').get();
  const own = plans.docs.filter(p => p.get('ownerUid') === uid);
  const others = plans.docs.filter(p => p.get('ownerUid') !== uid);
  const interestSnaps = await getAllChunked(db, others.map(p => p.ref.collection('interests').doc(uid)));
  for (const s of interestSnaps) {
    if (!s.exists) continue;
    const batch = db.batch();
    batch.delete(s.ref);
    if (s.get('status') === 'pending') batch.update(s.ref.parent.parent, { interestCount: FieldValue.increment(-1) });
    await batch.commit();
    summary.interests++;
  }
  for (const p of own) { await db.recursiveDelete(p.ref); summary.plans++; }

  // 3) Verdiği beğeniler (sayaç düşülür) ve kendi yorumları (beğenileriyle birlikte).
  const reviews = await db.collection('reviews').select('uid').get();
  const likeSnaps = await getAllChunked(db, reviews.docs.filter(r => r.get('uid') !== uid).map(r => r.ref.collection('likes').doc(uid)));
  for (const s of likeSnaps) {
    if (!s.exists) continue;
    const batch = db.batch();
    batch.delete(s.ref);
    batch.update(s.ref.parent.parent, { likeCount: FieldValue.increment(-1) });
    await batch.commit();
    summary.likes++;
  }
  for (const r of reviews.docs.filter(r => r.get('uid') === uid)) { await db.recursiveDelete(r.ref); summary.reviews++; }

  // 4) Ölçüm ve davet kayıtları.
  const surveys = await db.collection('meetSurveys').where('uid', '==', uid).get();
  await deleteRefs(db, surveys.docs.map(d => d.ref));
  summary.surveys = surveys.size;
  await deleteRefs(db, [db.doc(`referrals/${uid}`), db.doc(`signupSources/${uid}`)]);

  // 5) Profil fotoğrafı, profil ve özel belge (bildirim anahtarlarıyla).
  const profileRef = db.doc(`publicProfiles/${uid}`);
  const profile = await profileRef.get();
  const photo = profile.exists ? profile.get('photoURL') || '' : '';
  if (ownPhotoOf(photo, uid)) await removePhoto(photo).catch(() => {});
  await profileRef.delete();
  await db.recursiveDelete(db.doc(`users/${uid}`));
  return summary;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const admin = getAdmin();
  if (!admin) return res.status(503).json({ error: 'not_configured' });

  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!bearer) return res.status(401).json({ error: 'auth' });
  let uid;
  try { uid = (await admin.auth.verifyIdToken(bearer[1])).uid; }
  catch { return res.status(401).json({ error: 'auth' }); }

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (body.confirm !== 'SİL') return res.status(400).json({ error: 'confirm' });

  try {
    const { FieldValue } = await import('firebase-admin/firestore');
    const canBlob = !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
    const removePhoto = async url => { if (canBlob) { const { del } = await import('@vercel/blob'); await del(url); } };
    const summary = await deleteAccountData({ db: admin.db, FieldValue, uid, removePhoto });
    await admin.auth.deleteUser(uid);
    console.log('account deleted', JSON.stringify(summary)); // kimlik ve kişisel veri yazılmaz
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('delete-account failed', error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
