// FIYOMO Growth Engine Faz 2 — yapay zekâ üretimi, çeviri, kalite puanı ve günlük sınır.
// Gerçek Claude API çağrılmaz: sahte istemci kullanılır (Emulator, demo-fiyomo).
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createGrowthStore, GrowthError, assertPublishable, contentHash } from '../../api/_lib/growth/content.js';
import { createAi, mapAiError, SCHEMAS, AI_MODEL, istanbulDay } from '../../api/_lib/growth/ai.js';
import { dispatch } from '../../api/growth.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'growth-ai-test');
const db = getFirestore(app);
const ADMIN = 'adminUid0001';
const admins = new Set([ADMIN]);
const store = createGrowthStore({ db, FieldValue, Timestamp, admins });

// Sahte Claude istemcisi: her çağrıyı kaydeder, sırayla verilen yanıtları döndürür.
function fakeClient(responses) {
  const calls = [];
  return {
    calls,
    beta: { messages: { create: async params => {
      calls.push(params);
      const r = responses.shift();
      if (r instanceof Error) throw r;
      return { model: AI_MODEL, stop_reason: r.stop_reason || 'end_turn', usage: { input_tokens: 900, output_tokens: 400 },
        content: [{ type: 'text', text: typeof r.json === 'string' ? r.json : JSON.stringify(r.json) }] };
    } } }
  };
}
const GEN = { variants: [
  { title: 'Dune with company', caption: 'Seeing Dune this Friday? Bring a buddy.', hashtags: ['#fiyomo', 'istanbul', 'cinema night!'], rationale: 'Yalnızlık açısı' },
  { title: 'Popcorn tastes better shared', caption: 'Never watch alone again.', hashtags: ['fiyomo', 'movienight'], rationale: 'Duygusal açı' }
] };
const TR = { items: [
  { title: 'Dune birlikte', caption: 'Bu cuma Dune mı? Bir arkadaş bul.', hashtags: ['fiyomo', 'sinema'] },
  { title: 'Patlamış mısır paylaşınca güzel', caption: 'Bir daha yalnız izleme.', hashtags: ['fiyomo'] }
] };
const SCORE = { originality: { score: 72, reason: 'r' }, brand_fit: { score: 90, reason: 'r' }, engagement: { score: 64, reason: 'r' },
  goal_fit: { score: 81, reason: 'r' }, summary: 'İyi', suggestions: ['Kancayı kısalt'], risks: [] };
const brief = { brief: 'Dune: Part Three opens Friday; invite people to find a buddy.', language: 'en', kind: 'reel', goal: 'signup', platforms: ['instagram', 'tiktok'], count: 2 };
const rejects = (p, code) => assert.rejects(p, e => e instanceof GrowthError && e.code === code);
const depsFor = (client, extra = {}) => ({ db, FieldValue, Timestamp, ai: createAi({ client }), ...extra });

async function clear() {
  for (const c of ['growthContent', 'growthApprovals', 'growthAuditLog', 'growthSettings']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

describe('growth ai: istek biçimi', () => {
  test('şemalar katı (additionalProperties: false, tüm alanlar zorunlu)', () => {
    const check = s => {
      if (s.type === 'object') {
        assert.equal(s.additionalProperties, false);
        assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
        Object.values(s.properties).forEach(check);
      } else if (s.type === 'array') check(s.items);
    };
    Object.values(SCHEMAS).forEach(check);
  });
  test('model, yapılandırılmış çıktı, yedek model ve marka kuralları gönderilir', async () => {
    const client = fakeClient([{ json: GEN }]);
    await createAi({ client }).generate(brief);
    const p = client.calls[0];
    assert.equal(p.model, 'claude-opus-5-5');
    assert.equal(p.output_config.format.type, 'json_schema');
    assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
    assert.equal(p.fallbacks, 'default');
    assert.match(p.system, /Do not claim discounts/);
    assert.match(p.messages[0].content, /<brief>/);
    assert.equal(p.thinking, undefined, 'Opus 5.5 düşünmeyi kapatmayı kabul etmez; parametre gönderilmez');
  });
  test('anahtar yoksa ai_not_configured', async () => {
    await rejects(createAi({ client: null }).generate(brief), 'ai_not_configured');
  });
  test('hatalı brif reddedilir, API çağrılmaz', async () => {
    const client = fakeClient([]);
    const ai = createAi({ client });
    await rejects(ai.generate({ ...brief, brief: '' }), 'invalid');
    await rejects(ai.generate({ ...brief, language: 'de' }), 'invalid');
    await rejects(ai.generate({ ...brief, platforms: [] }), 'invalid');
    await rejects(ai.generate({ ...brief, brief: 'x'.repeat(1501) }), 'invalid');
    assert.equal(client.calls.length, 0);
  });
  test('ret, kesilme ve bozuk JSON güvenle hataya döner', async () => {
    await rejects(createAi({ client: fakeClient([{ json: GEN, stop_reason: 'refusal' }]) }).generate(brief), 'ai_refused');
    await rejects(createAi({ client: fakeClient([{ json: GEN, stop_reason: 'max_tokens' }]) }).generate(brief), 'ai_truncated');
    await rejects(createAi({ client: fakeClient([{ json: '{oops' }]) }).generate(brief), 'ai_error');
  });
  test('SDK hataları anlaşılır kodlara çevrilir', () => {
    const err = (status, type) => Anthropic.APIError.generate(status, { type: 'error', error: { type, message: 'x' } }, 'x', new Headers());
    assert.equal(mapAiError(err(402, 'billing_error')).code, 'ai_credit');
    assert.equal(mapAiError(err(400, 'billing_error')).code, 'ai_credit');
    assert.equal(mapAiError(err(401, 'authentication_error')).code, 'ai_key');
    assert.equal(mapAiError(err(429, 'rate_limit_error')).code, 'ai_limit');
    assert.equal(mapAiError(err(529, 'overloaded_error')).code, 'ai_unavailable');
    assert.equal(mapAiError(err(500, 'api_error')).code, 'ai_unavailable');
    assert.equal(mapAiError(new Anthropic.APIConnectionError({ message: 'x' })).code, 'ai_unavailable');
    assert.equal(mapAiError(err(400, 'invalid_request_error')).code, 'ai_error');
  });
});

describe('growth ai: taslak üretimi, çeviri, puan', () => {
  before(clear);

  test('üretilen varyantlar yalnızca TASLAK olarak kaydedilir; hashtag\'ler temizlenir', async () => {
    const client = fakeClient([{ json: GEN }]);
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief }, depsFor(client));
    assert.equal(res.created.length, 2);
    assert.equal(res.usage.calls, 1);
    const { content: c } = await store.get(res.created[0]);
    assert.equal(c.status, 'draft');
    assert.equal(c.source, 'ai');
    assert.equal(c.aiMeta.task, 'generate');
    assert.equal(c.approval, null);
    assert.deepEqual(c.hashtags, ['fiyomo', 'istanbul', 'cinemanight']);
    assert.match(c.notes, /AI gerekçesi/);
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, false, 'AI taslağı onaysız yayınlanamaz');
  });

  test('Türkçe uyarlamalar asıl taslağa bağlı ayrı taslaklar olarak oluşur', async () => {
    const client = fakeClient([{ json: GEN }, { json: TR }]);
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, alsoTranslate: true }, depsFor(client));
    assert.equal(res.created.length, 4);
    assert.equal(res.translateError, null);
    const { content: tr } = await store.get(res.created[2]);
    assert.equal(tr.language, 'tr');
    assert.equal(tr.translationOf, res.created[0]);
    assert.equal(tr.status, 'draft');
    assert.equal(client.calls[1].output_config.effort, 'low');
  });

  test('çeviri başarısız olursa asıl taslaklar korunur ve hata bildirilir', async () => {
    const credit = Anthropic.APIError.generate(402, { type: 'error', error: { type: 'billing_error', message: 'x' } }, 'x', new Headers());
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, alsoTranslate: true }, depsFor(fakeClient([{ json: GEN }, credit])));
    assert.equal(res.created.length, 2);
    assert.equal(res.translateError, 'ai_credit');
  });

  test('tek içerik çevirisi', async () => {
    const { content: src } = await store.create(ADMIN, { title: 'x', kind: 'post', platforms: ['instagram'], language: 'en', goal: 'awareness', caption: 'Hi', hashtags: 'fiyomo' });
    const { content: tr } = await dispatch(store, ADMIN, { action: 'translate', id: src.id, target: 'tr' }, depsFor(fakeClient([{ json: { items: [TR.items[0]] } }])));
    assert.equal(tr.language, 'tr');
    assert.equal(tr.translationOf, src.id);
    await rejects(dispatch(store, ADMIN, { action: 'translate', id: src.id, target: 'en' }, depsFor(fakeClient([]))), 'invalid');
  });

  test('kalite puanı içerik özetine bağlanır; durum, sürüm ve onay değişmez; genel puan ortalamadır', async () => {
    let { content: c } = await store.create(ADMIN, { title: 'q', kind: 'post', platforms: ['instagram'], language: 'en', goal: 'signup', caption: 'Hello', hashtags: 'fiyomo' });
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    const { content: scored } = await dispatch(store, ADMIN, { action: 'score', id: c.id }, depsFor(fakeClient([{ json: SCORE }])));
    assert.equal(scored.quality.overall, Math.round((72 + 90 + 64 + 81) / 4));
    assert.equal(scored.quality.contentHash, c.contentHash);
    assert.equal(scored.status, 'approved');
    assert.equal(scored.version, c.version);
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, true, 'puanlama onayı bozmaz');
    // Metin değişince puan düşer
    const { content: edited } = await store.update(ADMIN, c.id, scored.version, { ...scored, caption: 'Changed' });
    assert.equal(edited.quality, null);
  });

  test('puanlama sürerken içerik değişirse puan kaydedilmez', async () => {
    const { content: c } = await store.create(ADMIN, { title: 'r', kind: 'post', platforms: ['instagram'], language: 'en', goal: 'signup', caption: 'A', hashtags: '' });
    await rejects(store.setQuality(ADMIN, c.id, contentHash({ ...c, caption: 'B' }), { overall: 50 }), 'conflict');
  });

  test('puanlar 0-100 aralığına sıkıştırılır', async () => {
    const wild = { ...SCORE, originality: { score: 140, reason: '' }, engagement: { score: -5, reason: '' } };
    const { quality } = await createAi({ client: fakeClient([{ json: wild }]) }).score({ title: 't', caption: 'c', hashtags: [], platforms: ['instagram'] });
    assert.equal(quality.originality.score, 100);
    assert.equal(quality.engagement.score, 0);
  });

  test('günlük sınır dolunca API çağrılmaz', async () => {
    await db.doc(`growthSettings/aiUsage_${istanbulDay()}`).set({ calls: 5 });
    const client = fakeClient([{ json: GEN }]);
    await rejects(dispatch(store, ADMIN, { action: 'generate', ...brief }, depsFor(client, { aiLimit: 5 })), 'ai_daily_limit');
    assert.equal(client.calls.length, 0);
    const st = await dispatch(store, ADMIN, { action: 'ai_status' }, depsFor(client));
    assert.equal(st.configured, true);
    assert.equal(st.usage.calls, 5);
  });
});
