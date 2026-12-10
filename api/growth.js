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
import { createAi, reserveAiCall, recordAiUsage, aiUsageToday } from './_lib/growth/ai.js';

async function withAiCall(deps, fn) {
  const ref = await reserveAiCall(deps.db, deps.FieldValue, deps.aiLimit ? { limit: deps.aiLimit } : {});
  const result = await fn();
  if (result?.usage) await recordAiUsage(ref, deps.FieldValue, result.usage);
  return result;
}
const aiMeta = (deps, task, model, extra = {}) => ({ task, model, at: deps.Timestamp.now(), ...extra });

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
      const gen = await withAiCall(deps, () => deps.ai.generate(body));
      const created = [];
      for (const v of gen.variants) {
        const { content } = await store.create(uid, v.fields, { source: 'ai', aiMeta: aiMeta(deps, 'generate', gen.model, { brief: gen.brief }) });
        created.push(content);
      }
      // İsteğe bağlı: diğer dildeki uyarlamalar, asıl taslağa bağlı ayrı taslaklar olarak.
      const target = body.alsoTranslate ? Object.keys(LANGUAGES).find(l => l !== created[0].language) : null;
      let translateError = null;
      if (target) {
        try {
          const originals = [...created];
          const tr = await withAiCall(deps, () => deps.ai.translate(originals, target));
          for (let i = 0; i < originals.length; i++) {
            const src = originals[i];
            const { content } = await store.create(uid, {
              ...src, ...tr.items[i], language: target, translationOf: src.id, notes: ''
            }, { source: 'ai', aiMeta: aiMeta(deps, 'translate', tr.model, { from: src.id }) });
            created.push(content);
          }
        } catch (error) {
          // Asıl taslaklar kaydedildi; çeviri başarısızsa bunu bildiririz, işlemi düşürmeyiz.
          translateError = error instanceof GrowthError ? error.code : 'ai_error';
        }
      }
      return { created: created.map(c => c.id), translateError, usage: await aiUsageToday(deps.db) };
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
