// FIYOMO Growth Engine Faz 3 — AI görselleri, son medya, Instagram yayını, onay kapısı ve zamanlayıcı.
// Gerçek Gemini, Instagram veya Blob çağrılmaz: sahte fetch ve sahte depo kullanılır (Emulator, demo-fiyomo).
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createGrowthStore, GrowthError, PUBLISH_STALE_MS } from '../../api/_lib/growth/content.js';
import { createImager, imagePrompt, aspectFor, parseUpload, IMAGE_MODEL } from '../../api/_lib/growth/media.js';
import { createInstagram, planPost, buildCaption, GRAPH } from '../../api/_lib/growth/instagram.js';
import { dispatch, runScheduled } from '../../api/growth.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'growth-publish-test');
const db = getFirestore(app);
const ADMIN = 'adminUid0001';
const admins = new Set([ADMIN]);
let clock = Date.now();
const store = createGrowthStore({ db, FieldValue, Timestamp, admins, now: () => clock });
const rejects = (p, code) => assert.rejects(p, e => e instanceof GrowthError && e.code === code);

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(3000, 1)]);
const BLOB = 'https://abc123.public.blob.vercel-storage.com/growth/';
const SCENES = [
  { seconds: 3, text: 'Film bitti', visual: 'Young woman alone in a dim cinema' },
  { seconds: 3, text: "Don't Watch Alone.", visual: 'Two friends laughing in a cinema foyer' }
];
const base = { title: 'Reel', kind: 'reel', platforms: ['instagram'], language: 'tr', goal: 'signup', caption: 'Merhaba', hashtags: 'fiyomo sinema', scenes: SCENES };

// ── sahte servisler ──
function fakeGemini({ fail } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body });
    if (fail) return { ok: false, status: fail.status, text: async () => fail.text };
    return { ok: true, status: 200, text: async () => JSON.stringify({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'image', data: JPEG.toString('base64') }] }] }) };
  };
  return { calls, imager: createImager({ apiKey: 'test-key', fetchImpl }) };
}
function fakeGraph({ status = () => 'FINISHED', fail } = {}) {
  const calls = [];
  let n = 0;
  const fetchImpl = async (url, init) => {
    const u = new URL(url);
    const params = Object.fromEntries(init.method === 'POST' ? new URLSearchParams(init.body) : u.searchParams);
    calls.push({ method: init.method, path: u.pathname.replace('/v27.0', ''), params, auth: init.headers.Authorization });
    const json = (o, s = 200) => ({ ok: s < 400, status: s, json: async () => o });
    if (fail && fail(u.pathname, params)) return json({ error: { message: 'Invalid OAuth access token', code: 190 } }, 400);
    if (u.pathname.endsWith('/media') && init.method === 'POST') return json({ id: 'c' + ++n });
    if (u.pathname.endsWith('/media_publish')) return json({ id: 'm' + ++n });
    if (params.fields === 'status_code') return json({ status_code: status(u.pathname) });
    if (params.fields === 'permalink') return json({ permalink: 'https://www.instagram.com/p/abc/' });
    if (params.fields === 'username') return json({ username: 'fiyomoapp' });
    return json({});
  };
  return { calls, instagram: createInstagram({ token: 'ig-test', userId: '178', fetchImpl, sleep: async () => {}, maxPolls: 3 }) };
}
function fakePut() {
  const puts = [];
  const put = async (path, buffer, contentType) => { puts.push({ path, size: buffer.length, contentType }); return `https://abc123.public.blob.vercel-storage.com/${path.replace(/\.(\w+)$/, '-rnd.$1')}`; };
  return { puts, put };
}
const deps = (extra = {}) => ({ db, FieldValue, Timestamp, blobReady: true, ...extra });

async function clear() {
  for (const c of ['growthContent', 'growthApprovals', 'growthAuditLog', 'growthSettings']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}
async function approved(fields = {}) {
  let { content: c } = await store.create(ADMIN, { ...base, ...fields });
  ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
  ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
  return c;
}

describe('growth medya: görsel istemi ve dosyalar', () => {
  test('istem marka ve telif kurallarını içerir; oran türe göre seçilir', () => {
    const p = imagePrompt(SCENES[0], 'reel');
    for (const r of [/Fictional adults only/, /no real or famous people/, /No text/, /no logos/, /no film posters/]) assert.match(p, r);
    assert.equal(aspectFor('reel'), '9:16');
    assert.equal(aspectFor('carousel'), '4:5');
  });
  test('Gemini isteği doğru biçimde gönderilir ve görsel ayrıştırılır', async () => {
    const { calls, imager } = fakeGemini();
    const r = await imager.generate('x', '9:16');
    assert.equal(r.contentType, 'image/jpeg');
    assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(calls[0].headers['x-goog-api-key'], 'test-key');
    assert.equal(calls[0].body.model, IMAGE_MODEL);
    assert.deepEqual(calls[0].body.response_format, { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '9:16', image_size: '1K' });
  });
  test('desteklenmeyen oran 3:4 ile yeniden denenir; hatalar anlaşılır kodlara çevrilir', async () => {
    let n = 0;
    const imager = createImager({ apiKey: 'k', fetchImpl: async (u, init) => {
      n++;
      if (JSON.parse(init.body).response_format.aspect_ratio === '9:16') return { ok: false, status: 400, text: async () => 'unsupported aspect_ratio' };
      return { ok: true, status: 200, text: async () => JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'image', data: JPEG.toString('base64') }] }] }) };
    } });
    await imager.generate('x', '9:16');
    assert.equal(n, 2);
    await rejects(fakeGemini({ fail: { status: 403, text: 'denied' } }).imager.generate('x', '4:5'), 'image_key');
    await rejects(fakeGemini({ fail: { status: 429, text: 'rate' } }).imager.generate('x', '4:5'), 'image_limit');
    await rejects(createImager({ apiKey: '' }).generate('x', '4:5'), 'image_not_configured');
  });
  test('yüklenen dosya türü baytlardan belirlenir', () => {
    assert.equal(parseUpload(JPEG.toString('base64')).contentType, 'image/jpeg');
    assert.equal(parseUpload(MP4.toString('base64')).contentType, 'video/mp4');
    assert.throws(() => parseUpload(Buffer.alloc(3000, 1).toString('base64')), e => e.field === 'media_format');
    assert.throws(() => parseUpload('!!'), e => e.code === 'invalid');
  });
});

describe('growth instagram: yayın planı', () => {
  test('medyaya göre biçim seçilir; metin ve hashtag birleşir', () => {
    assert.equal(planPost({ kind: 'reel', mediaUrls: [BLOB + 'a.mp4'] }).type, 'REELS');
    assert.equal(planPost({ kind: 'post', mediaUrls: [BLOB + 'a.jpg'] }).type, 'IMAGE');
    assert.equal(planPost({ kind: 'carousel', mediaUrls: [BLOB + 'a.jpg', BLOB + 'b.jpg'] }).type, 'CAROUSEL');
    assert.equal(planPost({ kind: 'story', mediaUrls: [BLOB + 'a.mp4'] }).type, 'STORIES');
    assert.throws(() => planPost({ kind: 'post', mediaUrls: [] }), e => e.code === 'no_media');
    assert.equal(buildCaption({ caption: 'Selam', hashtags: ['fiyomo', 'sinema'] }), 'Selam\n\n#fiyomo #sinema');
  });
  test('Reel: kapsayıcı → durum bekleme → yayın; AI etiketi gönderilir', async () => {
    const { calls, instagram } = fakeGraph();
    const r = await instagram.publish({ kind: 'reel', mediaUrls: [BLOB + 'v.mp4'], caption: 'Hi', hashtags: ['fiyomo'] });
    assert.equal(r.type, 'REELS');
    assert.equal(r.permalink, 'https://www.instagram.com/p/abc/');
    assert.equal(calls[0].path, '/178/media');
    assert.equal(calls[0].params.media_type, 'REELS');
    assert.equal(calls[0].params.is_ai_generated, 'true');
    assert.equal(calls[0].params.share_to_feed, 'true');
    assert.equal(calls[0].auth, 'Bearer ig-test');
    assert.ok(calls.some(c => c.path === '/178/media_publish' && c.params.creation_id === 'c1'));
    assert.equal(GRAPH, 'https://graph.facebook.com/v27.0');
  });
  test('kaydırmalı: AI etiketi yalnızca ana kapsayıcıda, metin yalnızca ana kapsayıcıda', async () => {
    const { calls, instagram } = fakeGraph();
    await instagram.publish({ kind: 'carousel', mediaUrls: [BLOB + '1.jpg', BLOB + '2.jpg'], caption: 'Hi', hashtags: [] });
    const children = calls.filter(c => c.params.is_carousel_item === 'true');
    assert.equal(children.length, 2);
    assert.ok(children.every(c => c.params.is_ai_generated === undefined && c.params.caption === undefined));
    const parent = calls.find(c => c.params.media_type === 'CAROUSEL');
    assert.equal(parent.params.children, 'c1,c2');
    assert.equal(parent.params.is_ai_generated, 'true');
  });
  test('medya işlenemezse veya zaman aşımında yayın yapılmaz', async () => {
    const err = fakeGraph({ status: () => 'ERROR' });
    await rejects(err.instagram.publish({ kind: 'post', mediaUrls: [BLOB + 'a.jpg'], caption: '', hashtags: [] }), 'ig_media');
    assert.ok(!err.calls.some(c => c.path.endsWith('media_publish')));
    const slow = fakeGraph({ status: () => 'IN_PROGRESS' });
    await rejects(slow.instagram.publish({ kind: 'post', mediaUrls: [BLOB + 'a.jpg'], caption: '', hashtags: [] }), 'ig_timeout');
    assert.ok(!slow.calls.some(c => c.path.endsWith('media_publish')));
  });
});

describe('growth medya: üretim ve son medya', () => {
  before(clear);

  test('sahne görselleri üretilir, depoya yazılır; onay ve özet değişmez', async () => {
    const c = await approved();
    const g = fakeGemini(); const p = fakePut();
    const res = await dispatch(store, ADMIN, { action: 'media_generate', id: c.id }, deps({ imager: g.imager, put: p.put }));
    assert.equal(res.content.assets.length, 2);
    assert.equal(g.calls[0].body.response_format.aspect_ratio, '9:16');
    assert.match(p.puts[0].path, new RegExp(`^growth/raw/${c.id}/`));
    assert.equal(res.content.status, 'approved');
    assert.equal(res.content.version, c.version);
    assert.equal(res.content.contentHash, c.contentHash);
    // Tek sahne yeniden üretilir
    const again = await dispatch(store, ADMIN, { action: 'media_generate', id: c.id, scene: 1 }, deps({ imager: g.imager, put: p.put }));
    assert.equal(again.content.assets.length, 2);
    assert.equal(g.calls.length, 3);
    assert.equal(again.usage.images, 3);
  });

  test('günlük görsel sınırı dolunca istek yapılmaz', async () => {
    const c = await approved();
    const g = fakeGemini();
    await rejects(dispatch(store, ADMIN, { action: 'media_generate', id: c.id }, deps({ imager: g.imager, put: fakePut().put, imageLimit: 4 })), 'image_daily_limit');
    assert.equal(g.calls.length, 0);
  });

  test('son medya bağlanınca onay düşer; onay bekleyen içerik yeniden onaya gider; puan korunur', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.setQuality(ADMIN, c.id, c.contentHash, { overall: 84 }));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    const p = fakePut();
    const { url } = await dispatch(store, ADMIN, { action: 'media_put', id: c.id, file: MP4.toString('base64') }, deps({ put: p.put }));
    assert.match(url, new RegExp(`/growth/media/${c.id}/`));
    assert.equal(p.puts[0].contentType, 'video/mp4');
    const res = await dispatch(store, ADMIN, { action: 'media_attach', id: c.id, version: c.version, urls: [url] }, deps());
    assert.deepEqual(res.content.mediaUrls, [url]);
    assert.equal(res.content.status, 'in_review');
    assert.equal(res.content.quality.overall, 84);
    assert.equal(res.content.quality.contentHash, res.content.contentHash);
    // Onaylıyken medya değişirse onay düşer
    let { content: a } = await store.transition(ADMIN, c.id, res.content.version, 'approve', { contentHash: res.content.contentHash });
    const res2 = await dispatch(store, ADMIN, { action: 'media_attach', id: c.id, version: a.version, urls: [url.replace('-rnd', '-x')] }, deps());
    assert.equal(res2.content.status, 'draft');
    assert.equal(res2.content.approval, null);
  });

  test('yalnızca bu içeriğe ait depo adresleri bağlanabilir', async () => {
    const { content: c } = await store.create(ADMIN, base);
    for (const urls of [['https://evil.example.com/a.mp4'], [BLOB + 'media/BASKA/a.mp4'], [BLOB + `raw/${c.id}/a.jpg`], []]) {
      await rejects(dispatch(store, ADMIN, { action: 'media_attach', id: c.id, version: c.version, urls }, deps()), 'invalid');
    }
  });
});

describe('growth yayın: onay kapısı', () => {
  before(clear);
  const withMedia = { mediaUrls: [BLOB + 'media/x/v.mp4'] };

  test('onaysız içerik yayınlanamaz; Instagram çağrılmaz', async () => {
    const { content: c } = await store.create(ADMIN, { ...base, ...withMedia });
    const g = fakeGraph();
    await rejects(dispatch(store, ADMIN, { action: 'publish', id: c.id }, deps({ instagram: g.instagram })), 'not_publishable');
    assert.equal(g.calls.length, 0);
  });

  test('onaylı içerik yayınlanır, kaydedilir; ikinci kez yayınlanamaz', async () => {
    const c = await approved(withMedia);
    const g = fakeGraph();
    const res = await dispatch(store, ADMIN, { action: 'publish', id: c.id }, deps({ instagram: g.instagram }));
    assert.equal(res.publishError, null);
    assert.equal(res.content.status, 'published');
    assert.equal(res.content.publication.instagram.type, 'REELS');
    assert.equal(res.content.publication.instagram.permalink, 'https://www.instagram.com/p/abc/');
    assert.ok(res.audit.some(a => a.action === 'publish'));
    await rejects(dispatch(store, ADMIN, { action: 'publish', id: c.id }, deps({ instagram: g.instagram })), 'not_publishable');
  });

  test('Instagram hatasında içerik onaylı durumuna döner ve hata kaydedilir; sonra yeniden denenebilir', async () => {
    const c = await approved(withMedia);
    const bad = fakeGraph({ fail: () => true });
    const res = await dispatch(store, ADMIN, { action: 'publish', id: c.id }, deps({ instagram: bad.instagram }));
    assert.equal(res.publishError, 'ig_token');
    assert.equal(res.content.status, 'approved');
    assert.equal(res.content.lastPublishError.code, 'ig_token');
    const ok = await dispatch(store, ADMIN, { action: 'publish', id: c.id }, deps({ instagram: fakeGraph().instagram }));
    assert.equal(ok.content.status, 'published');
    assert.equal(ok.content.lastPublishError, null);
  });

  test('onaydan sonra değişen içerik yayınlanamaz', async () => {
    const c = await approved(withMedia);
    await db.doc(`growthContent/${c.id}`).update({ caption: 'gizlice değişti' });
    await rejects(dispatch(store, ADMIN, { action: 'publish', id: c.id }, deps({ instagram: fakeGraph().instagram })), 'not_publishable');
  });

  test('yayın sürerken ikinci yayın başlatılamaz; takılı kalan yayın süre dolunca yeniden denenir', async () => {
    const c = await approved(withMedia);
    await store.beginPublish(ADMIN, c.id, 'instagram');
    await rejects(store.beginPublish(ADMIN, c.id, 'instagram'), 'busy');
    clock += PUBLISH_STALE_MS + 1000;
    const snap = await store.beginPublish(ADMIN, c.id, 'instagram');
    assert.equal(snap.status, 'approved');
    clock = Date.now();
  });

  test('zamanlayıcı yalnızca zamanı gelmiş takvimdeki içerikleri yayınlar', async () => {
    await clear();
    clock = Date.now();
    const due = await approved(withMedia);
    await store.transition(ADMIN, due.id, due.version, 'schedule', { scheduledAt: clock + 120000 });
    const later = await approved(withMedia);
    await store.transition(ADMIN, later.id, later.version, 'schedule', { scheduledAt: clock + 86400000 });
    await approved(withMedia); // takvimde değil
    clock += 3 * 60000;
    const g = fakeGraph();
    const r = await runScheduled(store, deps({ instagram: g.instagram }));
    assert.equal(r.due, 1);
    assert.equal(r.results[0].id, due.id);
    assert.equal((await store.raw(due.id)).status, 'published');
    assert.equal((await store.raw(later.id)).status, 'scheduled');
    clock = Date.now();
  });
});
