// FIYOMO Growth Engine — içerik yönetimi ve onay sistemi (Faz 1).
//
// Bu dosya yalnızca sunucuda çalışır (Admin SDK). Ön yüz growth koleksiyonlarına doğrudan
// erişemez: Firestore kurallarında bu koleksiyonlar için izin yok, varsayılan olarak kapalı.
//
// Onay ilkesi: bir içerik yalnızca onaylandığı SÜRÜM ve içerik özeti (hash) değişmeden durduğu
// sürece yayınlanabilir. Onaydan sonra tek harf değişirse içerik taslağa döner, onay düşer.
// Faz 1'de dışarıya hiçbir şey yayınlanmaz; assertPublishable() Faz 3'teki yayın kapısıdır.

import { createHash } from 'node:crypto';

// Yeni dil eklemek için buraya bir satır eklemek yeterli. İngilizce ana dildir.
export const LANGUAGES = { en: 'English', tr: 'Türkçe' };
export const DEFAULT_LANGUAGE = 'en';
export const PLATFORMS = ['instagram', 'tiktok', 'youtube', 'meta_ads'];
export const KINDS = ['post', 'carousel', 'reel', 'story', 'short', 'video', 'ad'];
export const GOALS = ['awareness', 'signup', 'engagement', 'retention'];
export const STATUSES = ['draft', 'in_review', 'approved', 'scheduled', 'publishing', 'published', 'rejected', 'failed', 'cancelled'];

const EDITABLE = new Set(['draft', 'in_review', 'approved', 'scheduled', 'rejected', 'failed']);
const CANCELLABLE = new Set(['draft', 'in_review', 'approved', 'scheduled', 'rejected', 'failed']);
const PUBLISHABLE = new Set(['approved', 'scheduled']);
const LIMITS = { title: 120, caption: 2200, hashtags: 30, hashtag: 60, media: 10, url: 1000, notes: 1000, note: 500, scenes: 8, sceneText: 150, sceneVisual: 400 };
const MAX_SCHEDULE_MS = 365 * 86400000;

export const COL = {
  content: 'growthContent',
  approvals: 'growthApprovals',
  audit: 'growthAuditLog'
};

export class GrowthError extends Error {
  constructor(code, status = 400, field) { super(code); this.code = code; this.status = status; this.field = field; }
}
const invalid = field => new GrowthError('invalid', 400, field);

const str = (v, max, field, { required = false } = {}) => {
  if (v == null) v = '';
  if (typeof v !== 'string') throw invalid(field);
  const s = v.replace(/\r\n/g, '\n').trim();
  if (required && !s) throw invalid(field);
  if (s.length > max) throw invalid(field);
  return s;
};

// İstemciden gelen alanları doğrular ve normalize eder. Bilinmeyen alanlar yok sayılır.
export function sanitizeFields(input = {}) {
  if (!input || typeof input !== 'object') throw invalid('fields');
  const title = str(input.title, LIMITS.title, 'title', { required: true });
  const caption = str(input.caption, LIMITS.caption, 'caption');
  const notes = str(input.notes, LIMITS.notes, 'notes');
  const kind = KINDS.includes(input.kind) ? input.kind : null;
  if (!kind) throw invalid('kind');
  const language = Object.hasOwn(LANGUAGES, input.language) ? input.language : null;
  if (!language) throw invalid('language');
  const goal = GOALS.includes(input.goal) ? input.goal : null;
  if (!goal) throw invalid('goal');
  if (!Array.isArray(input.platforms) || !input.platforms.length) throw invalid('platforms');
  const platforms = [...new Set(input.platforms)];
  if (platforms.some(p => !PLATFORMS.includes(p))) throw invalid('platforms');
  platforms.sort();

  const rawTags = Array.isArray(input.hashtags) ? input.hashtags
    : typeof input.hashtags === 'string' ? input.hashtags.split(/[\s,]+/) : [];
  const hashtags = [];
  for (const t of rawTags) {
    if (typeof t !== 'string') throw invalid('hashtags');
    const tag = t.trim().replace(/^#+/, '');
    if (!tag) continue;
    if (tag.length > LIMITS.hashtag || !/^[\p{L}\p{N}_]+$/u.test(tag)) throw invalid('hashtags');
    if (!hashtags.some(h => h.toLocaleLowerCase('tr') === tag.toLocaleLowerCase('tr'))) hashtags.push(tag);
  }
  if (hashtags.length > LIMITS.hashtags) throw invalid('hashtags');

  const rawMedia = Array.isArray(input.mediaUrls) ? input.mediaUrls : [];
  if (rawMedia.length > LIMITS.media) throw invalid('mediaUrls');
  const mediaUrls = [];
  for (const u of rawMedia) {
    if (typeof u !== 'string' || !u.trim()) continue;
    let url;
    try { url = new URL(u.trim()); } catch { throw invalid('mediaUrls'); }
    if (url.protocol !== 'https:' || url.href.length > LIMITS.url) throw invalid('mediaUrls');
    if (!mediaUrls.includes(url.href)) mediaUrls.push(url.href);
  }

  let translationOf = null;
  if (input.translationOf != null && input.translationOf !== '') {
    if (typeof input.translationOf !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(input.translationOf)) throw invalid('translationOf');
    translationOf = input.translationOf;
  }

  // Video senaryosu: sahne sahne süre, ekran yazısı ve görsel tarifi (yayınlanacak videonun girdisi).
  const rawScenes = input.scenes == null ? [] : input.scenes;
  if (!Array.isArray(rawScenes) || rawScenes.length > LIMITS.scenes) throw invalid('scenes');
  const scenes = rawScenes.map(s => {
    if (!s || typeof s !== 'object') throw invalid('scenes');
    const seconds = Number(s.seconds);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 15) throw invalid('scenes');
    const text = str(s.text, LIMITS.sceneText, 'scenes');
    const visual = str(s.visual, LIMITS.sceneVisual, 'scenes');
    if (!text && !visual) throw invalid('scenes');
    return { seconds, text, visual };
  });
  return { title, kind, platforms, language, goal, caption, hashtags, mediaUrls, notes, translationOf, scenes };
}

// Onayın bağlandığı içerik özeti. Yalnızca yayınlanacak alanlar dahildir (iç not hariç).
// Senaryo yalnızca doluysa eklenir; böylece senaryosuz eski içeriklerin özeti ve onayı değişmez.
export function contentHash(c) {
  const parts = [
    c.title || '', c.kind || '', [...(c.platforms || [])].sort(), c.language || '', c.goal || '',
    c.caption || '', c.hashtags || [], c.mediaUrls || []
  ];
  if (c.scenes?.length) parts.push(c.scenes.map(s => [s.seconds, s.text || '', s.visual || '']));
  const canonical = JSON.stringify(parts);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

// Faz 3'teki yayın ve Faz 4'teki reklam fonksiyonlarının ÇAĞIRMAK ZORUNDA olduğu kapı.
export function assertPublishable(c, admins) {
  if (!c) return { ok: false, reason: 'not_found' };
  if (!PUBLISHABLE.has(c.status)) return { ok: false, reason: 'status' };
  const a = c.approval;
  if (!a || !a.uid || !a.contentHash) return { ok: false, reason: 'no_approval' };
  if (!admins?.has(a.uid)) return { ok: false, reason: 'approver' };
  if (a.version !== c.version) return { ok: false, reason: 'version' };
  const hash = contentHash(c);
  if (a.contentHash !== hash || c.contentHash !== hash) return { ok: false, reason: 'changed' };
  return { ok: true };
}

const millis = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : v ?? null);
function serialize(id, d) {
  const out = { id, ...d };
  for (const k of ['createdAt', 'updatedAt', 'scheduledAt', 'submittedAt']) out[k] = millis(d[k]);
  if (d.approval) out.approval = { ...d.approval, at: millis(d.approval.at) };
  if (d.rejection) out.rejection = { ...d.rejection, at: millis(d.rejection.at) };
  if (d.quality) out.quality = { ...d.quality, at: millis(d.quality.at) };
  if (d.aiMeta) out.aiMeta = { ...d.aiMeta, at: millis(d.aiMeta.at) };
  if (d.assets) out.assets = d.assets.map(a => ({ ...a, at: millis(a.at) }));
  if (d.publication) out.publication = Object.fromEntries(Object.entries(d.publication).map(([k, v]) => [k, { ...v, at: millis(v.at) }]));
  if (d.publishing) out.publishing = { ...d.publishing, at: millis(d.publishing.at) };
  if (d.lastPublishError) out.lastPublishError = { ...d.lastPublishError, at: millis(d.lastPublishError.at) };
  return out;
}

// Yayın sırasında takılı kalmış (fonksiyon çökmüş) bir içerik bu süreden sonra yeniden denenebilir.
export const PUBLISH_STALE_MS = 15 * 60000;

export function createGrowthStore({ db, FieldValue, Timestamp, admins = new Set(), now = () => Date.now() }) {
  const contentCol = db.collection(COL.content);

  function audit(tx, { action, contentId, uid, from = null, to = null, version = null, extra = {} }) {
    tx.set(db.collection(COL.audit).doc(), { action, contentId, uid, from, to, version, ...extra, at: FieldValue.serverTimestamp() });
  }
  function snapshotVersion(tx, ref, fields, version, uid) {
    tx.set(ref.collection('versions').doc(String(version)), { ...fields, version, contentHash: contentHash(fields), editedBy: uid, at: FieldValue.serverTimestamp() });
  }
  async function load(tx, id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new GrowthError('not_found', 404);
    const ref = contentCol.doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new GrowthError('not_found', 404);
    return { ref, data: snap.data() };
  }
  function checkVersion(data, expected) {
    if (!Number.isInteger(expected) || expected !== data.version) throw new GrowthError('conflict', 409);
  }

  // opts.source: 'manual' | 'ai'; opts.aiMeta: üretim bilgisi (model, istem özeti). Her zaman TASLAK oluşur.
  async function create(uid, input, opts = {}) {
    const fields = sanitizeFields(input);
    const ref = contentCol.doc();
    await db.runTransaction(async tx => {
      tx.set(ref, {
        ...fields, status: 'draft', version: 1, contentHash: contentHash(fields),
        source: opts.source === 'ai' ? 'ai' : 'manual', aiMeta: opts.aiMeta || null,
        quality: null, experimentId: null, approval: null, rejection: null, scheduledAt: null,
        createdBy: uid, updatedBy: uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
      });
      snapshotVersion(tx, ref, fields, 1, uid);
      audit(tx, { action: 'create', contentId: ref.id, uid, to: 'draft', version: 1 });
    });
    return get(ref.id);
  }

  async function update(uid, id, expectedVersion, input) {
    const fields = sanitizeFields(input);
    await db.runTransaction(async tx => {
      const { ref, data } = await load(tx, id);
      checkVersion(data, expectedVersion);
      if (!EDITABLE.has(data.status)) throw new GrowthError('state', 409);
      const hash = contentHash(fields);
      const publishedChanged = hash !== data.contentHash;
      const version = data.version + 1;
      // Yayınlanacak alanlar değiştiyse onay düşer ve içerik taslağa döner. Yalnızca iç not değiştiyse durum korunur.
      const status = publishedChanged ? 'draft' : data.status;
      const patch = { ...fields, version, contentHash: hash, status, updatedBy: uid, updatedAt: FieldValue.serverTimestamp() };
      if (publishedChanged) Object.assign(patch, { approval: null, scheduledAt: null, quality: null });
      // Onay belirli bir sürüme bağlıdır; iç not değişikliğinde sürümü onayla birlikte taşırız.
      if (!publishedChanged && data.approval) patch.approval = { ...data.approval, version };
      tx.update(ref, patch);
      snapshotVersion(tx, ref, fields, version, uid);
      audit(tx, { action: 'update', contentId: id, uid, from: data.status, to: status, version, extra: { approvalReset: publishedChanged && !!data.approval } });
    });
    return get(id);
  }

  async function transition(uid, id, expectedVersion, action, opts = {}) {
    await db.runTransaction(async tx => {
      const { ref, data } = await load(tx, id);
      checkVersion(data, expectedVersion);
      const from = data.status;
      let patch;
      if (action === 'submit') {
        if (from !== 'draft' && from !== 'rejected') throw new GrowthError('state', 409);
        patch = { status: 'in_review', submittedAt: FieldValue.serverTimestamp(), rejection: null };
      } else if (action === 'approve') {
        if (from !== 'in_review') throw new GrowthError('state', 409);
        // Onaylayan, ekranda gördüğü içeriğin özetini gönderir; sunucudaki ile aynı olmalı.
        const hash = contentHash(data);
        if (opts.contentHash !== hash || data.contentHash !== hash) throw new GrowthError('conflict', 409);
        const note = str(opts.note, LIMITS.note, 'note');
        patch = { status: 'approved', approval: { uid, at: Timestamp.fromMillis(now()), version: data.version, contentHash: hash, note } };
        tx.set(db.collection(COL.approvals).doc(), {
          contentId: id, subject: 'content', action: 'publish', decision: 'approved', uid,
          version: data.version, contentHash: hash, note, at: FieldValue.serverTimestamp()
        });
      } else if (action === 'reject') {
        if (from !== 'in_review') throw new GrowthError('state', 409);
        const note = str(opts.note, LIMITS.note, 'note', { required: true });
        patch = { status: 'rejected', rejection: { uid, at: Timestamp.fromMillis(now()), note, version: data.version } };
        tx.set(db.collection(COL.approvals).doc(), {
          contentId: id, subject: 'content', action: 'publish', decision: 'rejected', uid,
          version: data.version, contentHash: data.contentHash, note, at: FieldValue.serverTimestamp()
        });
      } else if (action === 'schedule') {
        if (from !== 'approved' && from !== 'scheduled') throw new GrowthError('state', 409);
        const ms = Number(opts.scheduledAt);
        if (!Number.isFinite(ms) || ms < now() + 60000 || ms > now() + MAX_SCHEDULE_MS) throw invalid('scheduledAt');
        // Takvime almak da geçerli bir onay ister (aynı kapı).
        const gate = assertPublishable(data, admins);
        if (!gate.ok) throw new GrowthError('state', 409);
        patch = { status: 'scheduled', scheduledAt: Timestamp.fromMillis(ms) };
      } else if (action === 'unschedule') {
        if (from !== 'scheduled') throw new GrowthError('state', 409);
        patch = { status: 'approved', scheduledAt: null };
      } else if (action === 'cancel') {
        if (!CANCELLABLE.has(from)) throw new GrowthError('state', 409);
        patch = { status: 'cancelled', scheduledAt: null };
      } else {
        throw new GrowthError('action', 400);
      }
      tx.update(ref, { ...patch, updatedBy: uid, updatedAt: FieldValue.serverTimestamp() });
      audit(tx, { action, contentId: id, uid, from, to: patch.status, version: data.version });
    });
    return get(id);
  }

  // Kalite puanı (Faz 2) puanlanan içerik özetine bağlanır. Puan yalnızca bilgi amaçlıdır:
  // durumu, sürümü ve onayı DEĞİŞTİRMEZ. Puanlama sürerken içerik değiştiyse puan atılır.
  async function setQuality(uid, id, scoredHash, quality) {
    await db.runTransaction(async tx => {
      const { ref, data } = await load(tx, id);
      if (data.contentHash !== scoredHash) throw new GrowthError('conflict', 409);
      tx.update(ref, { quality: { ...quality, contentHash: scoredHash, by: uid, at: Timestamp.fromMillis(now()) } });
      audit(tx, { action: 'score', contentId: id, uid, from: data.status, to: data.status, version: data.version, extra: { overall: quality.overall } });
    });
    return get(id);
  }

  // Ham AI görselleri (Faz 3): yayınlanmaz, yalnızca son medyanın hazırlanmasında kullanılır.
  // Bu yüzden içerik özetine girmez; durumu, sürümü ve onayı değiştirmez.
  async function setAssets(uid, id, assets) {
    await db.runTransaction(async tx => {
      const { ref, data } = await load(tx, id);
      if (!EDITABLE.has(data.status)) throw new GrowthError('state', 409);
      tx.update(ref, { assets, updatedAt: FieldValue.serverTimestamp() });
      audit(tx, { action: 'assets', contentId: id, uid, from: data.status, to: data.status, version: data.version, extra: { count: assets.length } });
    });
    return get(id);
  }

  // Yayın kilidi: onay kapısından geçen içerik 'publishing' durumuna alınır. Aynı anda iki yayın
  // başlatılamaz. Takılı kalmış (PUBLISH_STALE_MS) bir yayın, önceki durumu üzerinden yeniden denenebilir.
  async function beginPublish(uid, id, platform) {
    let snapshot;
    await db.runTransaction(async tx => {
      const { ref, data } = await load(tx, id);
      let base = data;
      if (data.status === 'publishing') {
        const started = millis(data.publishing?.at) || 0;
        if (now() - started < PUBLISH_STALE_MS) throw new GrowthError('busy', 409);
        base = { ...data, status: data.publishing?.from || 'approved' };
      }
      const gate = assertPublishable(base, admins);
      if (!gate.ok) throw new GrowthError('not_publishable', 409, gate.reason);
      if (!(data.platforms || []).includes(platform)) throw new GrowthError('invalid', 400, 'platforms');
      if (data.publication?.[platform]?.mediaId) throw new GrowthError('already_published', 409);
      tx.update(ref, { status: 'publishing', publishing: { uid, platform, from: base.status, at: Timestamp.fromMillis(now()) }, updatedAt: FieldValue.serverTimestamp() });
      audit(tx, { action: 'publish_start', contentId: id, uid, from: base.status, to: 'publishing', version: data.version, extra: { platform } });
      snapshot = { id, ...data, status: base.status };
    });
    return snapshot;
  }

  // Yayın sonucu. Başarılıysa 'published'; değilse içerik önceki durumuna (onaylı/takvimde) döner ve hata kaydedilir.
  async function finishPublish(uid, id, platform, result) {
    await db.runTransaction(async tx => {
      const { ref, data } = await load(tx, id);
      if (data.status !== 'publishing') throw new GrowthError('state', 409);
      const from = data.publishing?.from || 'approved';
      if (result.ok) {
        tx.update(ref, {
          status: 'published', publishing: null, lastPublishError: null, scheduledAt: data.scheduledAt || null,
          [`publication.${platform}`]: { mediaId: result.mediaId, permalink: result.permalink || null, type: result.type, aiLabel: !!result.aiLabel, by: uid, at: Timestamp.fromMillis(now()) },
          updatedAt: FieldValue.serverTimestamp()
        });
        audit(tx, { action: 'publish', contentId: id, uid, from: 'publishing', to: 'published', version: data.version, extra: { platform, mediaId: result.mediaId } });
      } else {
        tx.update(ref, {
          status: from, publishing: null,
          lastPublishError: { platform, code: result.code || 'error', message: String(result.message || '').slice(0, 300), at: Timestamp.fromMillis(now()) },
          updatedAt: FieldValue.serverTimestamp()
        });
        audit(tx, { action: 'publish_failed', contentId: id, uid, from: 'publishing', to: from, version: data.version, extra: { platform, code: result.code || 'error' } });
      }
    });
    return get(id);
  }

  // Zamanı gelmiş, takvimdeki içerikler (yayın zamanlayıcısı için).
  async function dueScheduled(limit = 10) {
    // Tek alanlı sorgu: bileşik dizin gerektirmez (Firestore kurallarına/dizinlerine dokunmuyoruz).
    const snap = await contentCol.where('status', '==', 'scheduled').get();
    return snap.docs.filter(d => (millis(d.get('scheduledAt')) || Infinity) <= now())
      .sort((a, b) => millis(a.get('scheduledAt')) - millis(b.get('scheduledAt'))).slice(0, limit).map(d => d.id);
  }

  async function raw(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new GrowthError('not_found', 404);
    const snap = await contentCol.doc(id).get();
    if (!snap.exists) throw new GrowthError('not_found', 404);
    return { id: snap.id, ...snap.data() };
  }

  async function get(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new GrowthError('not_found', 404);
    const ref = contentCol.doc(id);
    const [snap, versions, approvals, auditLog] = await Promise.all([
      ref.get(),
      ref.collection('versions').orderBy('version', 'desc').limit(30).get(),
      db.collection(COL.approvals).where('contentId', '==', id).get(),
      db.collection(COL.audit).where('contentId', '==', id).get()
    ]);
    if (!snap.exists) throw new GrowthError('not_found', 404);
    const byTime = (a, b) => (b.at || 0) - (a.at || 0);
    return {
      content: serialize(snap.id, snap.data()),
      versions: versions.docs.map(d => ({ ...d.data(), at: millis(d.get('at')) })),
      approvals: approvals.docs.map(d => ({ id: d.id, ...d.data(), at: millis(d.get('at')) })).sort(byTime),
      audit: auditLog.docs.map(d => ({ id: d.id, ...d.data(), at: millis(d.get('at')) })).sort(byTime)
    };
  }

  async function list() {
    const snap = await contentCol.orderBy('updatedAt', 'desc').limit(300).get();
    const items = snap.docs.map(d => serialize(d.id, d.data()));
    const counts = Object.fromEntries(STATUSES.map(s => [s, 0]));
    items.forEach(c => { if (counts[c.status] != null) counts[c.status]++; });
    return { items, counts };
  }

  return { create, update, transition, get, list, setQuality, raw, setAssets, beginPublish, finishPublish, dueScheduled };
}

export function meta() {
  return { languages: LANGUAGES, defaultLanguage: DEFAULT_LANGUAGE, platforms: PLATFORMS, kinds: KINDS, goals: GOALS, statuses: STATUSES, limits: LIMITS };
}
