// FIYOMO Growth Engine — tek sunucu fonksiyonu.
// Faz 1: içerik yönetimi ve onay. Faz 2: yapay zekâ ile taslak üretimi, çeviri ve kalite puanı.
//
// Vercel Hobby'de dağıtım başına 12 fonksiyon sınırı olduğundan tüm Growth işlemleri tek
// uç noktadan geçer: POST /api/growth  { action, ... }.
// Yalnızca ADMIN_UIDS içindeki, e-postası doğrulanmış kullanıcılar çağırabilir.
// Dışarıya (Instagram, TikTok, YouTube, Meta) hiçbir yayın veya reklam isteği yapılmaz.
// Yapay zekâ yalnızca TASLAK üretir; onaya gönderme, onaylama ve takvim her zaman yöneticidedir.

import { getAdmin } from './_lib/admin.js';
import { parseAdmins } from './admin-stats.js';
import { createGrowthStore, GrowthError, meta, LANGUAGES } from './_lib/growth/content.js';
import { createAi, reserveAiCall, recordAiUsage, aiUsageToday, TARGET_SCORE, MAX_IMPROVE_ROUNDS } from './_lib/growth/ai.js';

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

    default: throw new GrowthError('action', 400);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const admin = getAdmin();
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
    const deps = { db: admin.db, FieldValue, Timestamp, ai: createAi() };
    return res.status(200).json(await dispatch(store, decoded.uid, body, deps));
  } catch (error) {
    if (error instanceof GrowthError) return res.status(error.status).json({ error: error.code, field: error.field });
    console.error('growth failed', body.action, error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
