// FIYOMO Growth Engine Faz 3 — AI görsel üretimi (Google Gemini, "Nano Banana") ve medya deposu.
//
// Akış: senaryonun her sahnesi için ham bir görsel üretilir (yazısız, logosuz, hayali yetişkinler).
// Ham görseller Vercel Blob'a yazılır ve içeriğin `assets` alanında tutulur; yayınlanmaz.
// Yayınlanacak son medya (yazılı kareler / Reel videosu) tarayıcıda hazırlanıp yüklenir ve
// içeriğin `mediaUrls` alanına girer; bu alan onay özetine dahildir.
//
// Anahtar yalnızca sunucuda: GEMINI_API_KEY (Vercel, Production). Günlük görsel sınırı vardır.

import { GrowthError } from './content.js';
import { istanbulDay } from './ai.js';

export const IMAGE_MODEL = 'gemini-3.1-flash-lite-image'; // 1K görsel ≈ $0.0336 (Aralık 2026)
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';
export const VIDEO_KINDS = new Set(['reel', 'short', 'video', 'story']);
export const MAX_SCENES_FOR_IMAGES = 8;

export function imageDailyLimit() {
  const n = Number(process.env.GROWTH_IMAGE_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 40;
}

// Video formatları dikey (9:16) üretilir; gönderi ve kaydırmalı için Instagram 4:5 ister.
export const aspectFor = kind => (VIDEO_KINDS.has(kind) ? '9:16' : '4:5');

// Görsel isteminin sabit kısmı: marka güvenliği ve telif. Ekrandaki yazılar sonradan eklenir.
export function imagePrompt(scene, kind) {
  const frame = VIDEO_KINDS.has(kind) ? 'vertical 9:16 frame' : 'portrait 4:5 frame';
  return [
    scene.visual || scene.text,
    `Photorealistic, cinematic, warm natural light, ${frame}, Istanbul setting when relevant.`,
    'Fictional adults only (no children), no real or famous people, no celebrities.',
    'No text, no captions, no letters, no logos, no watermarks, no film posters, no brand names, no movie characters.',
    'Leave calm space in the lower third for an on-screen caption.'
  ].join(' ');
}

const sniff = buf => (buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg'
  : buf.subarray(0, 4).toString('latin1') === '\x89PNG' ? 'image/png'
  : buf.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null);

function mapImageError(status, text) {
  if (status === 401 || status === 403) return new GrowthError('image_key', 502);
  if (status === 402 || /billing|prepay|credit|quota/i.test(text)) return new GrowthError('image_credit', 502);
  if (status === 429) return new GrowthError('image_limit', 503);
  if (status >= 500) return new GrowthError('image_unavailable', 503);
  if (/safety|blocked|policy/i.test(text)) return new GrowthError('image_refused', 422);
  return new GrowthError('image_error', 502);
}

// Gemini Interactions API ile tek görsel. fetchImpl testlerde sahtelenir.
export function createImager({ apiKey = process.env.GEMINI_API_KEY, fetchImpl = globalThis.fetch, model = IMAGE_MODEL } = {}) {
  async function request(prompt, aspect) {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json', 'Api-Revision': API_REVISION },
      body: JSON.stringify({
        model,
        input: [{ type: 'text', text: prompt }],
        response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: aspect, image_size: '1K' }
      })
    });
    const text = await res.text();
    if (!res.ok) return { error: mapImageError(res.status, text), status: res.status, text };
    let json;
    try { json = JSON.parse(text); } catch { return { error: new GrowthError('image_error', 502) }; }
    const img = (json.steps || []).filter(s => s.type === 'model_output').flatMap(s => s.content || []).find(c => c.type === 'image' && c.data);
    if (!img) return { error: new GrowthError('image_refused', 422) };
    const buffer = Buffer.from(img.data, 'base64');
    const contentType = sniff(buffer);
    if (!contentType || buffer.length < 1000) return { error: new GrowthError('image_error', 502) };
    return { buffer, contentType };
  }
  async function generate(prompt, aspect) {
    if (!apiKey) throw new GrowthError('image_not_configured', 503);
    let r;
    try { r = await request(prompt, aspect); }
    catch { throw new GrowthError('image_unavailable', 503); }
    // Bu model istenen en-boy oranını desteklemiyorsa en yakın dikey orana düşülür; kırpma tarayıcıda yapılır.
    if (r.error && r.status === 400 && /aspect/i.test(r.text || '') && aspect !== '3:4') {
      try { r = await request(prompt, '3:4'); } catch { throw new GrowthError('image_unavailable', 503); }
    }
    if (r.error) throw r.error;
    return { ...r, model };
  }
  return { generate, configured: !!apiKey, model };
}

// Günlük görsel sayacı: istek öncesi ayrılır, sınır aşılırsa üretim hiç yapılmaz.
export async function reserveImages(db, FieldValue, count, { limit = imageDailyLimit(), now = Date.now() } = {}) {
  const ref = db.doc(`growthSettings/imageUsage_${istanbulDay(now)}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const used = snap.exists ? snap.get('images') || 0 : 0;
    if (used + count > limit) throw new GrowthError('image_daily_limit', 429);
    tx.set(ref, { images: used + count, day: istanbulDay(now), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  return ref;
}
export async function imageUsageToday(db, now = Date.now()) {
  const snap = await db.doc(`growthSettings/imageUsage_${istanbulDay(now)}`).get();
  return { images: snap.exists ? snap.get('images') || 0 : 0, limit: imageDailyLimit() };
}

// ── Depo (Vercel Blob). Testlerde sahte bir `put` verilir. ──
export const MEDIA_PREFIX = 'growth/';
export const OWN_MEDIA = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/growth\//;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4' };

export function blobConfigured() { return !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN); }
export async function blobPut(path, buffer, contentType) {
  const { put } = await import('@vercel/blob');
  const blob = await put(path, buffer, { access: 'public', addRandomSuffix: true, contentType, cacheControlMaxAge: 31536000 });
  return blob.url;
}
export const mediaPath = (contentId, kind, contentType) => `${MEDIA_PREFIX}${kind}/${contentId}/${Date.now()}.${EXT[contentType] || 'bin'}`;
export const studioPath = (contentType, i = 0) => `${MEDIA_PREFIX}studio/${Date.now()}-${i}.${EXT[contentType] || 'bin'}`;
// Silme yalnızca bu projenin growth/ klasöründeki dosyalarda yapılır.
export async function blobDel(url) {
  if (!OWN_MEDIA.test(url)) return;
  const { del } = await import('@vercel/blob');
  await del(url);
}

// Tarayıcıda hazırlanan son medya: türü baytlardan belirlenir. Instagram gönderileri JPEG, Reel MP4 ister.
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // Vercel istek gövdesi sınırı (4,5 MB) base64 ile aşılmasın
export function parseUpload(b64) {
  if (typeof b64 !== 'string' || !b64.length || b64.length > Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 8) throw new GrowthError('invalid', 400, 'media_size');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new GrowthError('invalid', 400, 'media_format');
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length < 1000 || buffer.length > MAX_UPLOAD_BYTES) throw new GrowthError('invalid', 400, 'media_size');
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { buffer, contentType: 'image/jpeg' };
  if (buffer.subarray(4, 8).toString('latin1') === 'ftyp') return { buffer, contentType: 'video/mp4' };
  throw new GrowthError('invalid', 400, 'media_format');
}
