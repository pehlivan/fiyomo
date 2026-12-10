// FIYOMO Growth Engine — yapay zekâ üretimi, senaryo, kendini düzeltme, çeviri, kalite puanı ve günlük sınır.
// Gerçek Claude API çağrılmaz: sahte istemci kullanılır (Emulator, demo-fiyomo).
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createGrowthStore, GrowthError, assertPublishable, contentHash, sanitizeFields } from '../../api/_lib/growth/content.js';
import { createAi, mapAiError, SCHEMAS, AI_MODEL, istanbulDay, cleanScenes } from '../../api/_lib/growth/ai.js';
import { dispatch } from '../../api/growth.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'growth-ai-test');
const db = getFirestore(app);
const ADMIN = 'adminUid0001';
const admins = new Set([ADMIN]);
const store = createGrowthStore({ db, FieldValue, Timestamp, admins });

// Sahte Claude istemcisi: istenen şemaya göre görevi tanır (generate/improve/translate/score)
// ve o görevin işleyicisini çağırır. Paralel çağrılarda sıra önemli olmasın diye kuyruk yerine yönlendirme.
const taskOf = schema => Object.keys(SCHEMAS).find(k => SCHEMAS[k] === schema);
function fakeClient(handlers) {
  const calls = [];
  return {
    calls,
    beta: { messages: { create: async params => {
      const task = taskOf(params.output_config.format.schema);
      calls.push({ task, params });
      const h = handlers[task];
      if (!h) throw new Error('beklenmeyen görev: ' + task);
      const r = typeof h === 'function' ? h(params, calls.filter(c => c.task === task).length) : h;
      if (r instanceof Error) throw r;
      return { model: AI_MODEL, stop_reason: r.stop_reason || 'end_turn', usage: { input_tokens: 900, output_tokens: 400 },
        content: [{ type: 'text', text: typeof r.json === 'string' ? r.json : JSON.stringify(r.json) }] };
    } } }
  };
}
const SCENES = [
  { seconds: 3, text: 'Film bitti, kafanda bin teori', visual: 'Young woman alone in a dim Istanbul cinema as credits roll' },
  { seconds: 3, text: 'Anlatacak kimse yok', visual: 'Empty seat next to her, popcorn' },
  { seconds: 4, text: "Don't Watch Alone.", visual: 'FIYOMO call to action card' }
];
const GEN = { variants: [
  { title: 'Dune with company', caption: 'Seeing Dune this Friday? Bring a buddy.', hashtags: ['#fiyomo', 'istanbul', 'cinema night!'], scenes: SCENES, rationale: 'Yalnızlık açısı' },
  { title: 'Popcorn tastes better shared', caption: 'Never watch alone again.', hashtags: ['fiyomo', 'movienight'], scenes: SCENES, rationale: 'Duygusal açı' }
] };
const TR = { items: [
  { title: 'Dune birlikte', caption: 'Bu cuma Dune mı? Bir arkadaş bul.', hashtags: ['fiyomo', 'sinema'], scenes: SCENES },
  { title: 'Patlamış mısır paylaşınca güzel', caption: 'Bir daha yalnız izleme.', hashtags: ['fiyomo'], scenes: SCENES }
] };
const scoreJson = (o, b = o, e = o, g = o) => ({ json: { originality: { score: o, reason: 'r' }, brand_fit: { score: b, reason: 'r' }, engagement: { score: e, reason: 'r' },
  goal_fit: { score: g, reason: 'r' }, summary: 'Özet', suggestions: ['Kancayı kısalt'], risks: e < 70 ? ['Sinema dışı buluşma ima ediliyor'] : [] } });
const IMPROVED = { json: { title: 'Dune night, not alone', caption: 'Going to Dune solo? Find a buddy, link in bio. Who are you seeing it with?', hashtags: ['fiyomo', 'istanbulsinema'], scenes: SCENES, changes: ['Kanca öne alındı', 'CTA profildeki linke çevrildi'] } };
const brief = { brief: 'Dune: Part Three opens Friday; invite people to find a buddy.', language: 'en', kind: 'reel', goal: 'signup', platforms: ['instagram', 'tiktok'], count: 2 };
const rejects = (p, code) => assert.rejects(p, e => e instanceof GrowthError && e.code === code);
const depsFor = (client, extra = {}) => ({ db, FieldValue, Timestamp, ai: createAi({ client }), ...extra });
const base = { title: 'q', kind: 'post', platforms: ['instagram'], language: 'en', goal: 'signup', caption: 'Hello', hashtags: 'fiyomo' };
const creditErr = () => Anthropic.APIError.generate(402, { type: 'error', error: { type: 'billing_error', message: 'x' } }, 'x', new Headers());

async function clear() {
  for (const c of ['growthContent', 'growthApprovals', 'growthAuditLog', 'growthSettings']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

describe('growth ai: istek biçimi ve kurallar', () => {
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
  test('model, yapılandırılmış çıktı, yedek model ve kalıcı marka kuralları gönderilir', async () => {
    const client = fakeClient({ generate: { json: GEN } });
    await createAi({ client }).generate(brief);
    const p = client.calls[0].params;
    assert.equal(p.model, 'claude-opus-5-5');
    assert.equal(p.output_config.format.type, 'json_schema');
    assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
    assert.equal(p.fallbacks, 'default');
    assert.equal(p.thinking, undefined, 'Opus 5.5 düşünmeyi kapatmayı kabul etmez; parametre gönderilmez');
    for (const rule of [/Do not claim discounts/, /The only slogan is exactly "Don't Watch Alone\."/, /meeting place is always the cinema/, /link in bio/, /question that invites comments/, /no labels such as "Hook:"/]) {
      assert.match(p.system, rule);
    }
    assert.match(p.messages[0].content, /scene-by-scene script/);
  });
  test('video olmayan formatta senaryo istenmez ve kaydedilmez', async () => {
    const client = fakeClient({ generate: { json: GEN } });
    const res = await createAi({ client }).generate({ ...brief, kind: 'post' });
    assert.match(client.calls[0].params.messages[0].content, /not a video/);
    assert.deepEqual(res.variants[0].fields.scenes, []);
  });
  test('anahtar yoksa ai_not_configured', async () => {
    await rejects(createAi({ client: null }).generate(brief), 'ai_not_configured');
  });
  test('hatalı brif reddedilir, API çağrılmaz', async () => {
    const client = fakeClient({});
    const ai = createAi({ client });
    await rejects(ai.generate({ ...brief, brief: '' }), 'invalid');
    await rejects(ai.generate({ ...brief, language: 'de' }), 'invalid');
    await rejects(ai.generate({ ...brief, platforms: [] }), 'invalid');
    await rejects(ai.generate({ ...brief, brief: 'x'.repeat(1501) }), 'invalid');
    assert.equal(client.calls.length, 0);
  });
  test('ret, kesilme ve bozuk JSON güvenle hataya döner', async () => {
    await rejects(createAi({ client: fakeClient({ generate: { json: GEN, stop_reason: 'refusal' } }) }).generate(brief), 'ai_refused');
    await rejects(createAi({ client: fakeClient({ generate: { json: GEN, stop_reason: 'max_tokens' } }) }).generate(brief), 'ai_truncated');
    await rejects(createAi({ client: fakeClient({ generate: { json: '{oops' } }) }).generate(brief), 'ai_error');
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
  test('sahneler temizlenir ve sınırlara uydurulur', () => {
    const s = cleanScenes([{ seconds: 40, text: 'a', visual: 'b' }, { seconds: 0, text: '', visual: '' }, { seconds: 'x', text: 'c', visual: '' }]);
    assert.deepEqual(s, [{ seconds: 15, text: 'a', visual: 'b' }, { seconds: 3, text: 'c', visual: '' }]);
  });
});

describe('growth içerik: senaryo alanı', () => {
  before(clear);
  test('senaryo doğrulanır', () => {
    assert.deepEqual(sanitizeFields({ ...base, scenes: SCENES }).scenes, SCENES);
    assert.throws(() => sanitizeFields({ ...base, scenes: [{ seconds: 0, text: 'a', visual: '' }] }), e => e.field === 'scenes');
    assert.throws(() => sanitizeFields({ ...base, scenes: Array(9).fill(SCENES[0]) }), e => e.field === 'scenes');
    assert.throws(() => sanitizeFields({ ...base, scenes: 'x' }), e => e.field === 'scenes');
  });
  test('senaryosuz içeriğin özeti değişmez (eski onaylar geçerli kalır); senaryo özete dahildir', () => {
    const legacy = { ...sanitizeFields(base) };
    delete legacy.scenes;
    assert.equal(contentHash(legacy), contentHash(sanitizeFields(base)));
    assert.notEqual(contentHash(sanitizeFields({ ...base, scenes: SCENES })), contentHash(sanitizeFields(base)));
    const edited = SCENES.map((s, i) => (i === 0 ? { ...s, text: 'Değişti' } : s));
    assert.notEqual(contentHash(sanitizeFields({ ...base, scenes: edited })), contentHash(sanitizeFields({ ...base, scenes: SCENES })));
  });
  test('onaydan sonra senaryo değişirse onay düşer', async () => {
    let { content: c } = await store.create(ADMIN, { ...base, kind: 'reel', scenes: SCENES });
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    const { content: e } = await store.update(ADMIN, c.id, c.version, { ...c, scenes: SCENES.slice(0, 2) });
    assert.equal(e.status, 'draft');
    assert.equal(e.approval, null);
  });
});

describe('growth ai: kendini düzelten üretim', () => {
  before(clear);

  test('puan hedefin üstündeyse düzeltme yapılmaz; içerik puanıyla onaya gönderilir', async () => {
    const client = fakeClient({ generate: { json: GEN }, score: scoreJson(85) });
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief }, depsFor(client));
    assert.equal(res.created.length, 2);
    assert.equal(res.submitted, true);
    assert.equal(client.calls.filter(c => c.task === 'improve').length, 0);
    const { content: c } = await store.get(res.created[0]);
    assert.equal(c.status, 'in_review');
    assert.equal(c.source, 'ai');
    assert.equal(c.quality.overall, 85);
    assert.equal(c.quality.contentHash, c.contentHash);
    assert.equal(c.approval, null, 'AI onaylamaz');
    assert.deepEqual(c.hashtags, ['fiyomo', 'istanbul', 'cinemanight']);
    assert.equal(c.scenes.length, 3);
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, false, 'onaysız yayınlanamaz');
  });

  test('düşük puanda önerileri uygular, yeniden puanlar ve en iyi sürümü kaydeder', async () => {
    const client = fakeClient({ generate: { json: { variants: [GEN.variants[0]] } }, improve: IMPROVED, score: (p, n) => scoreJson(n === 1 ? 60 : 84) });
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, count: 1 }, depsFor(client));
    const { content: c } = await store.get(res.created[0]);
    assert.equal(c.caption, IMPROVED.json.caption);
    assert.equal(c.quality.overall, 84);
    assert.deepEqual(c.aiMeta.rounds.map(r => r.overall), [60, 84]);
    assert.deepEqual(c.aiMeta.rounds[1].changes, IMPROVED.json.changes);
    assert.equal(c.status, 'in_review');
    const imp = client.calls.find(x => x.task === 'improve').params.messages[0].content;
    assert.match(imp, /Kancayı kısalt/);
    assert.match(imp, /Sinema dışı buluşma/);
  });

  test('en fazla 2 tur düzeltir; puan düşerse önceki en iyi sürüm kalır', async () => {
    const scores = [55, 70, 62];
    const client = fakeClient({ generate: { json: { variants: [GEN.variants[0]] } }, improve: (p, n) => ({ json: { ...IMPROVED.json, caption: 'Sürüm ' + n } }),
      score: (p, n) => scoreJson(scores[n - 1]) });
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, count: 1 }, depsFor(client));
    assert.equal(client.calls.filter(c => c.task === 'improve').length, 2);
    const { content: c } = await store.get(res.created[0]);
    assert.equal(c.caption, 'Sürüm 1');
    assert.equal(c.quality.overall, 70);
    assert.deepEqual(c.aiMeta.rounds.map(r => r.overall), [55, 70, 62]);
  });

  test('düzeltme turu hata verirse o ana kadarki en iyi sürümle devam edilir', async () => {
    const client = fakeClient({ generate: { json: { variants: [GEN.variants[0]] } }, improve: creditErr(), score: scoreJson(60) });
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, count: 1 }, depsFor(client));
    const { content: c } = await store.get(res.created[0]);
    assert.equal(c.caption, GEN.variants[0].caption);
    assert.equal(c.quality.overall, 60);
  });

  test('otomatik gönderme kapalıysa içerik taslakta kalır', async () => {
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, count: 1, autoSubmit: false },
      depsFor(fakeClient({ generate: { json: { variants: [GEN.variants[0]] } }, score: scoreJson(90) })));
    assert.equal(res.submitted, false);
    assert.equal((await store.get(res.created[0])).content.status, 'draft');
  });

  test('uyarlamalar puanlanır, asıl içeriğe bağlanır ve onaya gönderilir', async () => {
    const client = fakeClient({ generate: { json: GEN }, translate: { json: TR }, score: scoreJson(88) });
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, alsoTranslate: true }, depsFor(client));
    assert.equal(res.created.length, 4);
    assert.equal(res.translateError, null);
    const { content: tr } = await store.get(res.created[2]);
    assert.equal(tr.language, 'tr');
    assert.equal(tr.translationOf, res.created[0]);
    assert.equal(tr.status, 'in_review');
    assert.equal(tr.quality.overall, 88);
    assert.equal(tr.scenes.length, 3);
    assert.equal(client.calls.find(c => c.task === 'translate').params.output_config.effort, 'low');
  });

  test('çeviri başarısız olursa asıl içerikler korunur ve hata bildirilir', async () => {
    const res = await dispatch(store, ADMIN, { action: 'generate', ...brief, alsoTranslate: true },
      depsFor(fakeClient({ generate: { json: GEN }, translate: creditErr(), score: scoreJson(85) })));
    assert.equal(res.created.length, 2);
    assert.equal(res.translateError, 'ai_credit');
  });

  test('ilk puanlama tüm varyantlarda başarısızsa hata kullanıcıya döner', async () => {
    await rejects(dispatch(store, ADMIN, { action: 'generate', ...brief }, depsFor(fakeClient({ generate: { json: GEN }, score: creditErr() }))), 'ai_credit');
  });
});

describe('growth ai: mevcut içeriğe önerileri uygulama, çeviri, puan', () => {
  before(clear);

  test('önerileri uygular; onay bekleyen içerik düzeltilmiş haliyle yeniden onaya gider', async () => {
    let { content: c } = await store.create(ADMIN, { ...base, kind: 'reel', scenes: SCENES });
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    const client = fakeClient({ improve: IMPROVED, score: (p, n) => scoreJson(n === 1 ? 62 : 86) });
    const { content: out } = await dispatch(store, ADMIN, { action: 'improve', id: c.id }, depsFor(client));
    assert.equal(out.caption, IMPROVED.json.caption);
    assert.equal(out.status, 'in_review');
    assert.equal(out.quality.overall, 86);
    assert.deepEqual(out.quality.changes, IMPROVED.json.changes);
    assert.equal(out.quality.contentHash, out.contentHash);
  });

  test('önerileri uygulamak onaylı içeriğin onayını düşürür', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    const { content: out } = await dispatch(store, ADMIN, { action: 'improve', id: c.id },
      depsFor(fakeClient({ improve: IMPROVED, score: scoreJson(80) })));
    assert.equal(out.status, 'draft');
    assert.equal(out.approval, null);
  });

  test('iptal edilmiş içeriğe öneri uygulanamaz', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'cancel'));
    await rejects(dispatch(store, ADMIN, { action: 'improve', id: c.id }, depsFor(fakeClient({}))), 'state');
  });

  test('tek içerik çevirisi', async () => {
    const { content: src } = await store.create(ADMIN, { ...base, caption: 'Hi' });
    const { content: tr } = await dispatch(store, ADMIN, { action: 'translate', id: src.id, target: 'tr' }, depsFor(fakeClient({ translate: { json: { items: [TR.items[0]] } } })));
    assert.equal(tr.language, 'tr');
    assert.equal(tr.translationOf, src.id);
    assert.deepEqual(tr.scenes, [], 'gönderi formatında senaryo yok');
    await rejects(dispatch(store, ADMIN, { action: 'translate', id: src.id, target: 'en' }, depsFor(fakeClient({}))), 'invalid');
  });

  test('kalite puanı içerik özetine bağlanır; durum, sürüm ve onay değişmez; genel puan ortalamadır', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    const { content: scored } = await dispatch(store, ADMIN, { action: 'score', id: c.id }, depsFor(fakeClient({ score: scoreJson(72, 90, 64, 81) })));
    assert.equal(scored.quality.overall, Math.round((72 + 90 + 64 + 81) / 4));
    assert.equal(scored.status, 'approved');
    assert.equal(scored.version, c.version);
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, true, 'puanlama onayı bozmaz');
    const { content: edited } = await store.update(ADMIN, c.id, scored.version, { ...scored, caption: 'Changed' });
    assert.equal(edited.quality, null);
  });

  test('puanlama sürerken içerik değişirse puan kaydedilmez', async () => {
    const { content: c } = await store.create(ADMIN, { ...base, caption: 'A' });
    await rejects(store.setQuality(ADMIN, c.id, contentHash({ ...c, caption: 'B' }), { overall: 50 }), 'conflict');
  });

  test('puanlar 0-100 aralığına sıkıştırılır', async () => {
    const { quality } = await createAi({ client: fakeClient({ score: scoreJson(140, 50, -5, 50) }) }).score({ ...base, hashtags: [] });
    assert.equal(quality.originality.score, 100);
    assert.equal(quality.engagement.score, 0);
  });

  test('günlük sınır dolunca API çağrılmaz', async () => {
    await db.doc(`growthSettings/aiUsage_${istanbulDay()}`).set({ calls: 5 });
    const client = fakeClient({ generate: { json: GEN } });
    await rejects(dispatch(store, ADMIN, { action: 'generate', ...brief }, depsFor(client, { aiLimit: 5 })), 'ai_daily_limit');
    assert.equal(client.calls.length, 0);
    const st = await dispatch(store, ADMIN, { action: 'ai_status' }, depsFor(client));
    assert.equal(st.configured, true);
    assert.equal(st.usage.calls, 5);
    assert.equal(st.usage.limit, 150);
  });
});
