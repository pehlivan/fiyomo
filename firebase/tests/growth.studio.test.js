// FIYOMO Growth — Görsel Stüdyosu: içerikten bağımsız AI görselleri, galeri, silme ve görselden gönderi taslağı.
// Gerçek Gemini, Claude veya Blob çağrılmaz (Emulator, demo-fiyomo).
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createGrowthStore, GrowthError } from '../../api/_lib/growth/content.js';
import { createImager } from '../../api/_lib/growth/media.js';
import { createAi, SCHEMAS, AI_MODEL } from '../../api/_lib/growth/ai.js';
import { studioPrompt, cleanStudioInput } from '../../api/_lib/growth/studio.js';
import { dispatch } from '../../api/growth.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'growth-studio-test');
const db = getFirestore(app);
const ADMIN = 'adminUid0001';
const store = createGrowthStore({ db, FieldValue, Timestamp, admins: new Set([ADMIN]) });
const rejects = (p, code) => assert.rejects(p, e => e instanceof GrowthError && e.code === code);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]);

function fakeGemini() {
  const calls = [];
  const imager = createImager({ apiKey: 'k', fetchImpl: async (url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, status: 200, text: async () => JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'image', data: JPEG.toString('base64') }] }] }) };
  } });
  return { calls, imager };
}
function fakeBlob() {
  const puts = []; const dels = [];
  let n = 0;
  return {
    puts, dels,
    put: async (path, buf, ct) => { puts.push({ path, ct }); return `https://abc.public.blob.vercel-storage.com/${path.replace('.jpg', `-r${++n}.jpg`)}`; },
    del: async url => { dels.push(url); }
  };
}
const taskOf = schema => Object.keys(SCHEMAS).find(k => SCHEMAS[k] === schema);
function fakeClaude() {
  const calls = [];
  const score = { originality: { score: 85, reason: 'r' }, brand_fit: { score: 85, reason: 'r' }, engagement: { score: 85, reason: 'r' }, goal_fit: { score: 85, reason: 'r' }, summary: 'İyi', suggestions: [], risks: [] };
  const gen = { variants: [{ title: 'Fuaye', caption: 'Sinemaya yalnız mı? Profildeki linkten plan aç. Sen hangi filme gidiyorsun?', hashtags: ['fiyomo'], scenes: [], rationale: 'Görsel odaklı' }] };
  const client = { beta: { messages: { create: async params => {
    const task = taskOf(params.output_config.format.schema);
    calls.push({ task, user: params.messages?.[0]?.content });
    const json = task === 'generate' ? gen : score;
    return { model: AI_MODEL, stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: JSON.stringify(json) }] };
  } } } };
  return { calls, ai: createAi({ client }) };
}
const deps = extra => ({ db, FieldValue, Timestamp, blobReady: true, ...extra });

async function clear() {
  for (const c of ['growthContent', 'growthApprovals', 'growthAuditLog', 'growthSettings', 'growthStudio']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

describe('growth stüdyo: giriş ve istem', () => {
  test('tarif, boyut ve adet doğrulanır', () => {
    assert.deepEqual(cleanStudioInput({ description: '  iki   arkadaş  ', aspect: '1:1', count: 3 }), { description: 'iki arkadaş', aspect: '1:1', count: 3 });
    for (const bad of [{ description: 'ab', aspect: '1:1' }, { description: 'x'.repeat(601), aspect: '1:1' }, { description: 'abc', aspect: '3:2' }, { description: 'abc', aspect: '1:1', count: 5 }, { description: 'abc', aspect: '1:1', count: 0 }]) {
      assert.throws(() => cleanStudioInput(bad), e => e.code === 'invalid');
    }
  });
  test('marka ve telif kuralları her istemde, yönetici tarifinden sonra yer alır', () => {
    const p = studioPrompt('Brad Pitt holding a Marvel poster', '16:9');
    assert.match(p, /^Brad Pitt/);
    for (const r of [/no real or famous people/, /no film posters/, /No text/, /Fictional adults only/, /16:9/]) assert.match(p, r);
  });
});

describe('growth stüdyo: üretim, galeri, silme', () => {
  before(clear);

  test('istenen sayıda görsel üretilir, depoya yazılır ve galeride en yeni önce listelenir', async () => {
    const g = fakeGemini(); const b = fakeBlob();
    const r1 = await dispatch(store, ADMIN, { action: 'studio_generate', description: 'Sinema fuayesinde gülen iki arkadaş', aspect: '9:16', count: 2 }, deps({ imager: g.imager, put: b.put }));
    assert.equal(r1.items.length, 2);
    assert.equal(g.calls[0].response_format.aspect_ratio, '9:16');
    assert.ok(b.puts.every(p => p.path.startsWith('growth/studio/') && p.ct === 'image/jpeg'));
    assert.equal(r1.usage.images, 2);
    await new Promise(r => setTimeout(r, 5));
    const r2 = await dispatch(store, ADMIN, { action: 'studio_generate', description: 'Boş salon', aspect: '1:1', count: 1 }, deps({ imager: g.imager, put: b.put }));
    const list = await dispatch(store, ADMIN, { action: 'studio_list' }, deps({ imager: g.imager }));
    assert.equal(list.items.length, 3);
    assert.equal(list.items[0].id, r2.items[0].id);
    assert.equal(list.configured, true);
    // Stüdyo içerik oluşturmaz, yayınlamaz
    assert.equal((await db.collection('growthContent').get()).size, 0);
  });

  test('günlük sınır doluysa hiç istek yapılmaz', async () => {
    const g = fakeGemini();
    await rejects(dispatch(store, ADMIN, { action: 'studio_generate', description: 'Boş salon', aspect: '1:1', count: 4 }, deps({ imager: g.imager, put: fakeBlob().put, imageLimit: 5 })), 'image_daily_limit');
    assert.equal(g.calls.length, 0);
  });

  test('yapılandırma eksikse anlaşılır hata döner', async () => {
    await rejects(dispatch(store, ADMIN, { action: 'studio_generate', description: 'Boş salon', aspect: '1:1' }, deps({ blobReady: false })), 'storage_not_configured');
    await rejects(dispatch(store, ADMIN, { action: 'studio_generate', description: 'Boş salon', aspect: '1:1' }, deps({ imager: createImager({ apiKey: '' }) })), 'image_not_configured');
  });

  test('silinen görsel galeriden ve depodan kalkar', async () => {
    const b = fakeBlob();
    const { items } = await dispatch(store, ADMIN, { action: 'studio_list' }, deps());
    await dispatch(store, ADMIN, { action: 'studio_delete', id: items[0].id }, deps({ del: b.del }));
    assert.deepEqual(b.dels, [items[0].url]);
    const after = await dispatch(store, ADMIN, { action: 'studio_list' }, deps());
    assert.equal(after.items.length, items.length - 1);
    await rejects(dispatch(store, ADMIN, { action: 'studio_delete', id: items[0].id }, deps({ del: b.del })), 'not_found');
    await rejects(dispatch(store, ADMIN, { action: 'studio_delete', id: '../x' }, deps({ del: b.del })), 'invalid');
  });
});

describe('growth stüdyo: görselden gönderi', () => {
  before(clear);

  test('AI metni yazar, içerik onaya düşer (onaylanmaz), görsel içeriğe bağlanır', async () => {
    const g = fakeGemini(); const b = fakeBlob(); const c = fakeClaude();
    const { items } = await dispatch(store, ADMIN, { action: 'studio_generate', description: 'Fuayede patlamış mısırlı kadın', aspect: '4:5', count: 1 }, deps({ imager: g.imager, put: b.put }));
    const res = await dispatch(store, ADMIN, { action: 'studio_to_content', id: items[0].id, language: 'tr', goal: 'signup', brief: 'Hafta sonu davet' }, deps({ ai: c.ai }));
    const { content } = await store.get(res.contentId);
    assert.equal(content.status, 'in_review');
    assert.equal(content.approval, null);
    assert.equal(content.kind, 'post');
    assert.deepEqual(content.platforms, ['instagram']);
    assert.deepEqual(content.mediaUrls, []);
    assert.equal(content.assets[0].url, items[0].url);
    assert.equal(content.assets[0].studioId, items[0].id);
    const genCall = c.calls.find(x => x.task === 'generate');
    assert.match(JSON.stringify(genCall.user), /Fuayede patlamış mısırlı kadın/);
    assert.match(JSON.stringify(genCall.user), /Hafta sonu davet/);
    // Galeride kullanıldığı görünür; silinirse dosya korunur (gönderide kullanılıyor)
    const list = await dispatch(store, ADMIN, { action: 'studio_list' }, deps());
    assert.equal(list.items[0].contentId, res.contentId);
    await dispatch(store, ADMIN, { action: 'studio_delete', id: items[0].id }, deps({ del: b.del }));
    assert.equal(b.dels.length, 0);
  });
});
