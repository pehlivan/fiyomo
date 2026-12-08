// Profil fotoğrafı yükleme (Faz 3). Vercel sunucusuz fonksiyonu.
//
// Tarayıcı fotoğrafı önce kendisi kare kırpıp küçültür (512 px, WebP/JPEG) ve base64 olarak yollar.
// Sunucu: giriş yapan kişiyi doğrular, dosyanın gerçekten küçük bir resim olduğunu baytlarından
// denetler, Vercel Blob'a yükler, publicProfiles/<uid>.photoURL alanını kendisi yazar ve
// kişinin eski yüklenmiş fotoğrafını siler. DELETE ile fotoğraf kaldırılır.
//
// Depo değişirse (ör. Firebase Storage / Blaze) yalnızca storePhoto/removePhoto değişir.

import { getAdmin } from './_lib/admin.js';

export const MAX_BYTES = 400 * 1024;
export const PHOTO_PREFIX = 'profile-photos/';
// Yalnızca bizim yüklediğimiz Blob adresleri (eskiyi silerken başkasınınkine dokunmamak için).
export const OWN_PHOTO = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/profile-photos\/([A-Za-z0-9]{6,128})\//;

// base64 → { buffer, contentType } ya da hata kodu. Tür, istemcinin söylediğinden değil baytlardan belirlenir.
export function parseImage(b64) {
  if (typeof b64 !== 'string' || !b64.length || b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 8) return { error: 'size' };
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { error: 'format' };
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length < 100 || buffer.length > MAX_BYTES) return { error: 'size' };
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp = buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP';
  if (isWebp) return { buffer, contentType: 'image/webp', ext: 'webp' };
  if (isJpeg) return { buffer, contentType: 'image/jpeg', ext: 'jpg' };
  if (isPng) return { buffer, contentType: 'image/png', ext: 'png' };
  return { error: 'format' };
}

export function ownPhotoOf(url, uid) {
  const m = OWN_PHOTO.exec(url || '');
  return !!m && m[1] === uid;
}

async function storePhoto(uid, image) {
  const { put } = await import('@vercel/blob');
  const blob = await put(`${PHOTO_PREFIX}${uid}/photo.${image.ext}`, image.buffer, {
    access: 'public',
    addRandomSuffix: true,
    contentType: image.contentType,
    cacheControlMaxAge: 31536000
  });
  return blob.url;
}
async function removePhoto(url) {
  const { del } = await import('@vercel/blob');
  await del(url);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'DELETE') return res.status(405).json({ error: 'method' });
  const admin = getAdmin();
  // Blob kimliği: yeni bağlantılarda BLOB_STORE_ID + Vercel OIDC (anahtarsız), eskilerde BLOB_READ_WRITE_TOKEN.
  if (!admin || !(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN)) return res.status(503).json({ error: 'not_configured' });

  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!bearer) return res.status(401).json({ error: 'auth' });
  let uid;
  try { uid = (await admin.auth.verifyIdToken(bearer[1])).uid; }
  catch { return res.status(401).json({ error: 'auth' }); }

  const profileRef = admin.db.doc(`publicProfiles/${uid}`);
  try {
    const snap = await profileRef.get();
    if (!snap.exists) return res.status(400).json({ error: 'no_profile' });
    const oldUrl = snap.get('photoURL') || '';

    let url = '';
    if (req.method === 'POST') {
      let body = req.body || {};
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
      const image = parseImage(body.image);
      if (image.error) return res.status(400).json({ error: image.error });
      url = await storePhoto(uid, image);
    }

    const { FieldValue } = await import('firebase-admin/firestore');
    await profileRef.update({ photoURL: url, updatedAt: FieldValue.serverTimestamp() });
    if (ownPhotoOf(oldUrl, uid) && oldUrl !== url) await removePhoto(oldUrl).catch(() => {});
    return res.status(200).json({ url });
  } catch (error) {
    console.error('upload-photo failed', error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
