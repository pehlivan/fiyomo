// FIYOMO Growth Engine — tek sunucu fonksiyonu.
// Faz 1: içerik yönetimi ve onay. Faz 2: yapay zekâ ile taslak üretimi, çeviri ve kalite puanı.
//
// Vercel Hobby'de dağıtım başına 12 fonksiyon sınırı olduğundan tüm Growth işlemleri tek
// uç noktadan geçer: POST /api/growth  { action, ... }.
// Yalnızca ADMIN_UIDS içindeki, e-postası doğrulanmış kullanıcılar çağırabilir.
// Faz 3: AI görselleri ve Instagram yayını. Yayın YALNIZCA onaylı içerikte, onay kapısından
// (store.beginPublish → assertPublishable) geçerek yapılır. Yapay zekâ hiçbir zaman onaylamaz.
// Reklam (Meta Ads) isteği yapılmaz.
//
// Zamanlayıcı: GET /api/growth?task=scheduled (Vercel Cron, CRON_SECRET ile). Yalnızca takvime
// alınmış — yani onaylı — içerikleri yayınlar.

import { getAdmin } from './_lib/admin.js';
import { parseAdmins } from './admin-stats.js';
import { createGrowthStore, GrowthError, meta, LANGUAGES } from './_lib/growth/content.js';
import { createAi, reserveAiCall, recordAiUsage, aiUsageToday, TARGET_SCORE, MAX_IMPROVE_ROUNDS } from './_lib/growth/ai.js';
import { createImager, reserveImages, imageUsageToday, imagePrompt, aspectFor, blobPut, blobDel, blobConfigured, mediaPath, studioPath, parseUpload, OWN_MEDIA, MAX_SCENES_FOR_IMAGES } from './_lib/growth/media.js';
import { createInstagram } from './_lib/growth/instagram.js';
import { createStudioStore, cleanStudioInput, studioPrompt } from './_lib/growth/studio.js';

const IMAGE_STATES = new Set(['draft', 'in_review', 'rejected', 'approved', 'scheduled', 'failed']);

// Görsel üretilecek sahneler: senaryo varsa sahneler, yoksa başlık + metinden tek kare.
const scenesOf = c => (c.scenes?.length ? c.scenes : [{ seconds: 5, text: c.title, visual: `${c.title}. ${c.caption || ''}`.slice(0, 400) }]).slice(0, MAX_SCENES_FOR_IMAGES);

// Onaylı içeriği yayınlar. Hata olursa içerik önceki durumuna döner ve hata kaydedilir.
async function publishOne(store, uid, id, deps) {
  const c = await store.beginPublish(uid, id, 'instagram');
  try {
    const r = await deps.instagram.publish(c, { aiLabel: c.source === 'ai' || !!c.assets?.length });
    return { ...(await store.finishPublish(uid, id, 'instagram', { ok: true, ...r })), publishError: null };
  } catch (error) {
    const code = error instanceof GrowthError ? error.code : 'ig_error';
    return { ...(await store.finishPublish(uid, id, 'instagram', { ok: false, code, message: error.detail || '' })), publishError: code };
  }
}

export async function runScheduled(store, deps, uid = 'scheduler') {
  const due = await store.dueScheduled(5);
  const results = [];
  for (const id of due) {
    try { results.push({ id, error: (await publishOne(store, uid, id, deps)).publishError }); }
    catch (error) { results.push({ id, error: error instanceof GrowthError ? error.code : 'server' }); }
  }
  return { due: due.length, results };
}

async function withAiCall(deps, fn) {
  const ref = await reserveAiCall(deps.db, deps.FieldValue, deps.aiLimit ? { limit: deps.aiLimit } : {});
  const result = await fn();
  if (result?.usage) await recordAiUsage(ref, deps.FieldValue, result.usage);
  return result;
}
const aiMeta = (deps, task, model, extra = {}) => ({ task, model, at: deps.Timestamp.now(), ...extra });

// Kendini düzelten döngü: puanla → hedefin altındaysa önerileri uygula → yeniden puanla.
// En yüksek puanlı sürüm döner. Bir tur hata verirse o ana kadarki en iyi sürümle devam edilir.
async function polish(deps, fields) {
  let current = { fields, quality: (await withAiCall(deps, () => deps.ai.score(fields))).quality };
  let best = current;
  const rounds = [{ overall: current.quality.overall, changes: [] }];
  for (let i = 0; i < MAX_IMPROVE_ROUNDS && best.quality.overall < TARGET_SCORE; i++) {
    try {
      const imp = await withAiCall(deps, () => deps.ai.improve({ ...current.fields }, current.quality));
      const nextFields = { ...current.fields, ...imp.fields };
      const { quality } = await withAiCall(deps, () => deps.ai.score(nextFields));
      current = { fields: nextFields, quality };
      rounds.push({ overall: quality.overall, changes: imp.changes });
      if (quality.overall > best.quality.overall) best = current;
    } catch (error) {
      if (error instanceof GrowthError && error.code === 'ai_daily_limit') break;
      if (error instanceof GrowthError && error.code.startsWith('ai_')) break;
      throw error;
    }
  }
  return { ...best, rounds };
}

// İçeriği kaydeder, puanını bağlar ve (istenirse) onaya gönderir. Onaylamaz, yayınlamaz.
async function saveScored(store, uid, fields, quality, meta, submit) {
  let { content } = await store.create(uid, fields, { source: 'ai', aiMeta: meta });
  ({ content } = await store.setQuality(uid, content.id, content.contentHash, quality));
  if (submit) ({ content } = await store.transition(uid, content.id, content.version, 'submit'));
  return content;
}

export async function dispatch(store, uid, body, deps = {}) {
  const { action } = body;
  switch (action) {
    case 'meta': return { meta: meta() };
    case 'list': return store.list();
    case 'get': return store.get(body.id);
    case 'create': return store.create(uid, body.fields);
    case 'update': return store.update(uid, body.id, body.version, body.fields);
    case 'submit': case 'approve': case 'reject': case 'schedule': case 'unschedule': case 'cancel':
      return store.transition(uid, body.id, body.version, action, {
        contentHash: body.contentHash, note: body.note, scheduledAt: body.scheduledAt
      });

    case 'ai_status':
      return { configured: !!deps.ai?.configured, usage: await aiUsageToday(deps.db) };

    case 'generate': {
      // 1) Taslakları yaz, 2) her birini paralel olarak puanla ve gerekirse kendisi düzeltsin,
      // 3) en iyi sürümü puanıyla kaydet ve onaya gönder. Onay ve yayın her zaman yöneticide.
      const submit = body.autoSubmit !== false;
      const gen = await withAiCall(deps, () => deps.ai.generate(body));
      const results = await Promise.allSettled(gen.variants.map(v => polish(deps, v.fields)));
      const ok = results.filter(r => r.status === 'fulfilled').map(r => r.value);
      if (!ok.length) throw results[0].reason;
      const created = [];
      for (const p of ok) {
        created.push(await saveScored(store, uid, p.fields, p.quality,
          aiMeta(deps, 'generate', gen.model, { brief: gen.brief, rounds: p.rounds }), submit));
      }
      const failed = results.length - ok.length;

      // İsteğe bağlı: diğer dildeki uyarlamalar; her biri bir kez puanlanır ve asıl içeriğe bağlanır.
      const target = body.alsoTranslate ? Object.keys(LANGUAGES).find(l => l !== created[0].language) : null;
      let translateError = null;
      if (target) {
        try {
          const originals = [...created];
          const tr = await withAiCall(deps, () => deps.ai.translate(originals, target));
          for (let i = 0; i < originals.length; i++) {
            const src = originals[i];
            const fields = { ...src, ...tr.items[i], language: target, translationOf: src.id, notes: '' };
            const { quality } = await withAiCall(deps, () => deps.ai.score(fields));
            created.push(await saveScored(store, uid, fields, quality, aiMeta(deps, 'translate', tr.model, { from: src.id }), submit));
          }
        } catch (error) {
          // Asıl içerikler kaydedildi; çeviri başarısızsa bunu bildiririz, işlemi düşürmeyiz.
          translateError = error instanceof GrowthError ? error.code : 'ai_error';
        }
      }
      return { created: created.map(c => c.id), submitted: submit, failed, translateError, usage: await aiUsageToday(deps.db) };
    }

    // Mevcut bir içeriğe puanın önerilerini uygular (gerekirse önce puanlar). Onay varsa düşer;
    // içerik onay bekliyorduysa düzeltilmiş hali yeniden onaya gönderilir.
    case 'improve': {
      const c = await store.raw(body.id);
      if (!['draft', 'in_review', 'rejected', 'approved', 'scheduled'].includes(c.status)) throw new GrowthError('state', 409);
      const wasInReview = c.status === 'in_review';
      let quality = c.quality && c.quality.contentHash === c.contentHash ? c.quality : (await withAiCall(deps, () => deps.ai.score(c))).quality;
      const imp = await withAiCall(deps, () => deps.ai.improve(c, quality));
      const fields = { ...c, ...imp.fields, notes: c.notes };
      ({ quality } = await withAiCall(deps, () => deps.ai.score(fields)));
      let { content } = await store.update(uid, c.id, c.version, fields);
      ({ content } = await store.setQuality(uid, content.id, content.contentHash, { ...quality, changes: imp.changes }));
      if (wasInReview && content.status === 'draft') await store.transition(uid, content.id, content.version, 'submit');
      return store.get(c.id);
    }
    case 'translate': {
      const src = await store.raw(body.id);
      const target = body.target;
      if (!Object.hasOwn(LANGUAGES, target) || target === src.language) throw new GrowthError('invalid', 400, 'language');
      const tr = await withAiCall(deps, () => deps.ai.translate([src], target));
      return store.create(uid, {
        ...src, ...tr.items[0], language: target, translationOf: src.translationOf || src.id, notes: ''
      }, { source: 'ai', aiMeta: aiMeta(deps, 'translate', tr.model, { from: src.id }) });
    }

    case 'score': {
      const c = await store.raw(body.id);
      const scoredHash = c.contentHash;
      const { quality } = await withAiCall(deps, () => deps.ai.score(c));
      return store.setQuality(uid, body.id, scoredHash, quality);
    }

    // ───── Faz 3: medya ve yayın ─────
    case 'media_status':
      return {
        images: { configured: !!deps.imager?.configured, model: deps.imager?.model, usage: await imageUsageToday(deps.db) },
        storage: !!deps.blobReady,
        instagram: body.check ? await deps.instagram.account() : { configured: !!deps.instagram?.configured }
      };

    // Sahne görsellerini üretir (hepsini ya da body.scene ile tek birini). Yayınlanmaz, onayı etkilemez.
    case 'media_generate': {
      if (!deps.blobReady) throw new GrowthError('storage_not_configured', 503);
      const c = await store.raw(body.id);
      if (!IMAGE_STATES.has(c.status)) throw new GrowthError('state', 409);
      const scenes = scenesOf(c);
      const one = body.scene != null;
      const idx = one ? [Number(body.scene)] : scenes.map((_, i) => i);
      if (idx.some(i => !Number.isInteger(i) || i < 0 || i >= scenes.length)) throw new GrowthError('invalid', 400, 'scene');
      if (!deps.imager?.configured) throw new GrowthError('image_not_configured', 503);
      await reserveImages(deps.db, deps.FieldValue, idx.length, deps.imageLimit ? { limit: deps.imageLimit } : {});
      const made = await Promise.allSettled(idx.map(async i => {
        const prompt = imagePrompt(scenes[i], c.kind);
        const img = await deps.imager.generate(prompt, aspectFor(c.kind));
        const url = await deps.put(mediaPath(c.id, 'raw', img.contentType), img.buffer, img.contentType);
        return { scene: i, url, prompt: prompt.slice(0, 400), model: img.model, at: deps.Timestamp.now() };
      }));
      const fresh = made.filter(r => r.status === 'fulfilled').map(r => r.value);
      if (!fresh.length) throw made[0].reason;
      const assets = [...(c.assets || []).filter(a => !fresh.some(f => f.scene === a.scene) && a.scene < scenes.length), ...fresh].sort((a, b) => a.scene - b.scene);
      const out = await store.setAssets(uid, c.id, assets);
      const failed = made.filter(r => r.status === 'rejected');
      return { ...out, failed: failed.length, imageError: failed[0] ? failed[0].reason?.code || 'image_error' : null, usage: await imageUsageToday(deps.db) };
    }

    // Tarayıcıda hazırlanan son medya dosyası (JPEG kare ya da MP4 Reel) depoya yüklenir; içeriğe henüz bağlanmaz.
    case 'media_put': {
      if (!deps.blobReady) throw new GrowthError('storage_not_configured', 503);
      const c = await store.raw(body.id);
      if (!IMAGE_STATES.has(c.status)) throw new GrowthError('state', 409);
      const file = parseUpload(body.file);
      return { url: await deps.put(mediaPath(c.id, 'media', file.contentType), file.buffer, file.contentType) };
    }

    // Yüklenen son medyayı içeriğe bağlar. Yayınlanacak alan değiştiği için onay düşer;
    // içerik onay bekliyorduysa yeni medyasıyla yeniden onaya gönderilir.
    case 'media_attach': {
      const c = await store.raw(body.id);
      const urls = Array.isArray(body.urls) ? body.urls : [];
      const own = new RegExp(OWN_MEDIA.source + `media/${c.id}/`);
      if (!urls.length || urls.length > 10 || urls.some(u => typeof u !== 'string' || !own.test(u))) throw new GrowthError('invalid', 400, 'mediaUrls');
      const wasInReview = c.status === 'in_review';
      let { content } = await store.update(uid, c.id, body.version, { ...c, mediaUrls: urls });
      // Metin değişmedi: önceki kalite puanı yeni özete taşınır (puan metni değerlendirir).
      if (c.quality && c.quality.contentHash === c.contentHash) {
        const { contentHash: _h, by: _b, at: _a, ...q } = c.quality;
        ({ content } = await store.setQuality(uid, content.id, content.contentHash, { ...q, carriedOver: true }));
      }
      if (wasInReview && content.status === 'draft') await store.transition(uid, content.id, content.version, 'submit');
      return store.get(c.id);
    }

    // Onaylı içeriği Instagram'da hemen yayınlar. Onay kapısı store.beginPublish içindedir.
    case 'publish': {
      if (!deps.instagram?.configured) throw new GrowthError('ig_not_configured', 503);
      return publishOne(store, uid, body.id, deps);
    }

    // ───── Görsel Stüdyosu: içerikten bağımsız galeri. Hiçbir şey yayınlanmaz. ─────
    case 'studio_list': {
      const studio = createStudioStore(deps);
      return {
        items: await studio.list(),
        usage: await imageUsageToday(deps.db),
        configured: !!deps.imager?.configured && !!deps.blobReady
      };
    }
    case 'studio_generate': {
      const { description, aspect, count } = cleanStudioInput(body);
      if (!deps.blobReady) throw new GrowthError('storage_not_configured', 503);
      if (!deps.imager?.configured) throw new GrowthError('image_not_configured', 503);
      await reserveImages(deps.db, deps.FieldValue, count, deps.imageLimit ? { limit: deps.imageLimit } : {});
      const studio = createStudioStore(deps);
      const prompt = studioPrompt(description, aspect);
      const made = await Promise.allSettled(Array.from({ length: count }, async (_, i) => {
        const img = await deps.imager.generate(prompt, aspect);
        const url = await deps.put(studioPath(img.contentType, i), img.buffer, img.contentType);
        return studio.add(uid, { url, description, aspect, model: img.model });
      }));
      const items = made.filter(r => r.status === 'fulfilled').map(r => r.value);
      if (!items.length) throw made[0].reason;
      const failed = made.filter(r => r.status === 'rejected');
      return { items, failed: failed.length, imageError: failed[0] ? failed[0].reason?.code || 'image_error' : null, usage: await imageUsageToday(deps.db) };
    }
    case 'studio_delete': {
      const item = await createStudioStore(deps).remove(body.id);
      // Dosya silinemezse kayıt yine de galeriden kalkar; bir gönderide kullanılıyorsa dosya korunur.
      if (!item.contentId && deps.del) { try { await deps.del(item.url); } catch { /* yoksay */ } }
      return { deleted: item.id };
    }
    // Görselden gönderi taslağı: AI metni yazar, puanlar ve onaya gönderir; görsel içeriğe bağlanır.
    // Yayın için yine son medya hazırlanmalı ve yönetici onaylamalıdır.
    case 'studio_to_content': {
      const studio = createStudioStore(deps);
      const item = await studio.get(body.id);
      const note = typeof body.brief === 'string' ? body.brief.trim().slice(0, 600) : '';
      const brief = `${note ? note + '\n\n' : ''}Single-image Instagram post built around this AI image: ${item.description}`;
      const res = await dispatch(store, uid, {
        action: 'generate', brief, language: body.language, kind: 'post', goal: body.goal || 'awareness',
        platforms: ['instagram'], count: 1, autoSubmit: true
      }, deps);
      const contentId = res.created[0];
      await store.setAssets(uid, contentId, [{ scene: 0, url: item.url, prompt: item.description.slice(0, 400), model: item.model, at: deps.Timestamp.now(), studioId: item.id }]);
      await studio.link(item.id, contentId);
      return { contentId, usage: res.usage };
    }

    default: throw new GrowthError('action', 400);
  }
}

function liveDeps(admin, FieldValue, Timestamp) {
  return {
    db: admin.db, FieldValue, Timestamp, ai: createAi(),
    imager: createImager(), instagram: createInstagram(), put: blobPut, del: blobDel, blobReady: blobConfigured()
  };
}

// Vercel Cron: Authorization: Bearer <CRON_SECRET>. Gizli anahtar yoksa zamanlayıcı kapalıdır.
async function cronHandler(req, res, admin) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: 'cron_not_configured' });
  if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'auth' });
  try {
    const { FieldValue, Timestamp } = await import('firebase-admin/firestore');
    const admins = parseAdmins(process.env.ADMIN_UIDS);
    const store = createGrowthStore({ db: admin.db, FieldValue, Timestamp, admins });
    return res.status(200).json(await runScheduled(store, liveDeps(admin, FieldValue, Timestamp)));
  } catch (error) {
    console.error('growth cron failed', error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const admin = getAdmin();
  if (req.method === 'GET' && req.query?.task === 'scheduled') {
    if (!admin) return res.status(503).json({ error: 'not_configured' });
    return cronHandler(req, res, admin);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!admin) return res.status(503).json({ error: 'not_configured' });

  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!bearer) return res.status(401).json({ error: 'auth' });
  let decoded;
  try { decoded = await admin.auth.verifyIdToken(bearer[1]); }
  catch { return res.status(401).json({ error: 'auth' }); }
  const admins = parseAdmins(process.env.ADMIN_UIDS);
  if (!admins.has(decoded.uid)) return res.status(403).json({ error: 'forbidden', uid: decoded.uid });
  if (decoded.email_verified !== true) return res.status(403).json({ error: 'unverified' });

  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (!body || typeof body !== 'object') body = {};

  try {
    const { FieldValue, Timestamp } = await import('firebase-admin/firestore');
    const store = createGrowthStore({ db: admin.db, FieldValue, Timestamp, admins });
    const deps = liveDeps(admin, FieldValue, Timestamp);
    return res.status(200).json(await dispatch(store, decoded.uid, body, deps));
  } catch (error) {
    if (error instanceof GrowthError) return res.status(error.status).json({ error: error.code, field: error.field });
    console.error('growth failed', body.action, error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
