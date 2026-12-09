// FIYOMO Growth Engine — tek sunucu fonksiyonu (Faz 1: içerik yönetimi ve onay).
//
// Vercel Hobby'de dağıtım başına 12 fonksiyon sınırı olduğundan tüm Growth işlemleri tek
// uç noktadan geçer: POST /api/growth  { action, ... }.
// Yalnızca ADMIN_UIDS içindeki, e-postası doğrulanmış kullanıcılar çağırabilir.
// Faz 1'de dışarıya (Instagram, TikTok, YouTube, Meta) hiçbir istek yapılmaz.

import { getAdmin } from './_lib/admin.js';
import { parseAdmins } from './admin-stats.js';
import { createGrowthStore, GrowthError, meta } from './_lib/growth/content.js';

export async function dispatch(store, uid, body) {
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
    return res.status(200).json(await dispatch(store, decoded.uid, body));
  } catch (error) {
    if (error instanceof GrowthError) return res.status(error.status).json({ error: error.code, field: error.field });
    console.error('growth failed', body.action, error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
