// FIYOMO Growth — Görsel Stüdyosu: içerik ve onay akışından bağımsız AI görsel üretimi.
//
// Yönetici bir tarif yazar, boyut ve adet seçer; görseller Vercel Blob'a yazılır ve
// growthStudio koleksiyonunda galeri olarak tutulur. Stüdyodaki hiçbir şey yayınlanmaz.
// Bir görselden gönderi taslağı istenirse normal içerik akışına (onay gerekir) düşer.
// Görsel üretimi, içerik görselleriyle aynı günlük sınıra dahildir.

import { GrowthError } from './content.js';

export const STUDIO_COLLECTION = 'growthStudio';
export const STUDIO_ASPECTS = {
  '4:5': 'portrait 4:5 frame',
  '9:16': 'vertical 9:16 frame',
  '1:1': 'square 1:1 frame',
  '16:9': 'wide horizontal 16:9 frame'
};
export const STUDIO_MAX_COUNT = 4;
export const STUDIO_PROMPT_MAX = 600;
export const STUDIO_LIST_MAX = 60;

export function cleanStudioInput(body = {}) {
  const description = typeof body.description === 'string' ? body.description.replace(/\s+/g, ' ').trim() : '';
  if (description.length < 3 || description.length > STUDIO_PROMPT_MAX) throw new GrowthError('invalid', 400, 'description');
  const aspect = Object.hasOwn(STUDIO_ASPECTS, body.aspect) ? body.aspect : null;
  if (!aspect) throw new GrowthError('invalid', 400, 'aspect');
  const count = Number(body.count ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > STUDIO_MAX_COUNT) throw new GrowthError('invalid', 400, 'count');
  return { description, aspect, count };
}

// Sabit kurallar marka güvenliği ve telif içindir; yönetici tarifi bunları kaldıramaz.
export function studioPrompt(description, aspect) {
  return [
    description,
    `Photorealistic, cinematic, warm natural light, ${STUDIO_ASPECTS[aspect]}, Istanbul setting when relevant.`,
    'Fictional adults only (no children), no real or famous people, no celebrities.',
    'No text, no captions, no letters, no logos, no watermarks, no film posters, no brand names, no movie characters.'
  ].join(' ');
}

const ms = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : t ?? null);
const serializeItem = (id, d) => ({
  id, url: d.url, description: d.description, aspect: d.aspect, model: d.model || null,
  by: d.by || null, createdAt: ms(d.createdAt), contentId: d.contentId || null
});

export function createStudioStore({ db, Timestamp }) {
  const col = db.collection(STUDIO_COLLECTION);
  async function list(limit = STUDIO_LIST_MAX) {
    const snap = await col.orderBy('createdAt', 'desc').limit(limit).get();
    return snap.docs.map(d => serializeItem(d.id, d.data()));
  }
  async function get(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new GrowthError('invalid', 400, 'id');
    const snap = await col.doc(id).get();
    if (!snap.exists) throw new GrowthError('not_found', 404);
    return serializeItem(snap.id, snap.data());
  }
  async function add(uid, item) {
    const ref = col.doc();
    const data = { ...item, by: uid, createdAt: Timestamp.now() };
    await ref.set(data);
    return serializeItem(ref.id, data);
  }
  async function remove(id) {
    const item = await get(id);
    await col.doc(id).delete();
    return item;
  }
  async function link(id, contentId) {
    await col.doc(id).update({ contentId });
  }
  return { list, get, add, remove, link };
}
