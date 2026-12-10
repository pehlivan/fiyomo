// FIYOMO Growth Engine Faz 1 — içerik yönetimi, onay kapısı ve erişim (Emulator, demo-fiyomo).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { createGrowthStore, sanitizeFields, contentHash, assertPublishable, GrowthError, LANGUAGES } from '../../api/_lib/growth/content.js';
import { dispatch } from '../../api/growth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = initializeApp({ projectId: 'demo-fiyomo' }, 'growth-test');
const db = getFirestore(app);
const ADMIN = 'adminUid0001', OTHER = 'otherUid0001';
const admins = new Set([ADMIN]);
const store = createGrowthStore({ db, FieldValue, Timestamp, admins });
const base = {
  title: 'Find your movie buddy', kind: 'reel', platforms: ['instagram', 'tiktok'], language: 'en', goal: 'signup',
  caption: 'Going to the movies alone? Not anymore.', hashtags: '#fiyomo #istanbul cinema', mediaUrls: ['https://example.com/a.mp4']
};
const rejects = async (p, code) => {
  await assert.rejects(p, e => e instanceof GrowthError && e.code === code);
};

async function clear() {
  for (const c of ['growthContent', 'growthApprovals', 'growthAuditLog']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

describe('growth: alan doğrulaması', () => {
  test('geçerli alanlar normalize edilir', () => {
    const f = sanitizeFields(base);
    assert.deepEqual(f.platforms, ['instagram', 'tiktok']);
    assert.deepEqual(f.hashtags, ['fiyomo', 'istanbul', 'cinema']);
    assert.equal(f.language, 'en');
    assert.ok(Object.hasOwn(LANGUAGES, 'tr'), 'Türkçe destekli');
  });
  test('hatalı alanlar reddedilir', () => {
    const bad = patch => assert.throws(() => sanitizeFields({ ...base, ...patch }), e => e.code === 'invalid');
    bad({ title: '' });
    bad({ title: 'x'.repeat(121) });
    bad({ language: 'de' });
    bad({ platforms: ['myspace'] });
    bad({ platforms: [] });
    bad({ kind: 'billboard' });
    bad({ goal: 'x' });
    bad({ caption: 'x'.repeat(2201) });
    bad({ hashtags: ['ok', 'not ok!'] });
    bad({ mediaUrls: ['http://example.com/a.jpg'] });
    bad({ mediaUrls: ['javascript:alert(1)'] });
  });
  test('içerik özeti yalnızca yayınlanacak alanlara bağlı', () => {
    const f = sanitizeFields(base);
    assert.equal(contentHash(f), contentHash({ ...f, notes: 'iç not' }));
    assert.notEqual(contentHash(f), contentHash({ ...f, caption: f.caption + '!' }));
  });
});

describe('growth: içerik yaşam döngüsü ve onay', () => {
  before(clear);

  test('oluşturma: taslak, sürüm 1, sürüm kopyası ve işlem kaydı', async () => {
    const { content, versions, audit } = await store.create(ADMIN, base);
    assert.equal(content.status, 'draft');
    assert.equal(content.version, 1);
    assert.equal(content.approval, null);
    assert.equal(versions.length, 1);
    assert.equal(audit[0].action, 'create');
  });

  test('tam akış: onaya gönder → onayla → takvime al → takvimden çıkar', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    assert.equal(c.status, 'in_review');
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash, note: 'ok' }));
    assert.equal(c.status, 'approved');
    assert.equal(c.approval.uid, ADMIN);
    assert.equal(c.approval.version, c.version);
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, true);
    const at = Date.now() + 3600000;
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'schedule', { scheduledAt: at }));
    assert.equal(c.status, 'scheduled');
    assert.equal(c.scheduledAt, at);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'unschedule'));
    assert.equal(c.status, 'approved');
    const { approvals, audit } = await store.get(c.id);
    assert.equal(approvals.length, 1);
    assert.equal(approvals[0].decision, 'approved');
    assert.deepEqual(audit.map(a => a.action).sort(), ['approve', 'create', 'schedule', 'submit', 'unschedule']);
  });

  test('onaydan sonra metin değişirse onay düşer, içerik taslağa döner', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'schedule', { scheduledAt: Date.now() + 7200000 }));
    ({ content: c } = await store.update(ADMIN, c.id, c.version, { ...base, caption: 'Changed after approval' }));
    assert.equal(c.status, 'draft');
    assert.equal(c.approval, null);
    assert.equal(c.scheduledAt, null);
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, false);
  });

  test('yalnızca iç not değişirse onay korunur', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    ({ content: c } = await store.update(ADMIN, c.id, c.version, { ...base, notes: 'çekim günü: cuma' }));
    assert.equal(c.status, 'approved');
    const raw = (await db.doc(`growthContent/${c.id}`).get()).data();
    assert.equal(assertPublishable(raw, admins).ok, true);
  });

  test('onaylayan, ekranda gördüğünden farklı içeriği onaylayamaz', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    await rejects(store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: 'eski-ozet' }), 'conflict');
    await rejects(store.transition(ADMIN, c.id, c.version, 'approve', {}), 'conflict');
  });

  test('eski sürümle işlem yapılamaz (eşzamanlı düzenleme)', async () => {
    let { content: c } = await store.create(ADMIN, base);
    await store.update(ADMIN, c.id, c.version, { ...base, title: 'v2' });
    await rejects(store.update(ADMIN, c.id, c.version, { ...base, title: 'v2b' }), 'conflict');
    await rejects(store.transition(ADMIN, c.id, c.version, 'submit'), 'conflict');
  });

  test('geçersiz durum geçişleri reddedilir', async () => {
    let { content: c } = await store.create(ADMIN, base);
    await rejects(store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }), 'state');
    await rejects(store.transition(ADMIN, c.id, c.version, 'schedule', { scheduledAt: Date.now() + 3600000 }), 'state');
    await rejects(store.transition(ADMIN, c.id, c.version, 'unschedule'), 'state');
    await rejects(store.transition(ADMIN, c.id, c.version, 'publish'), 'action');
  });

  test('reddetme not ister; reddedilen içerik düzeltilip yeniden gönderilebilir', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    await rejects(store.transition(ADMIN, c.id, c.version, 'reject', { note: '' }), 'invalid');
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'reject', { note: 'Ton fazla resmi' }));
    assert.equal(c.status, 'rejected');
    assert.equal(c.rejection.note, 'Ton fazla resmi');
    ({ content: c } = await store.update(ADMIN, c.id, c.version, { ...base, caption: 'Daha samimi' }));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    assert.equal(c.status, 'in_review');
  });

  test('takvim zamanı geçmişte veya bir yıldan uzak olamaz', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'submit'));
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'approve', { contentHash: c.contentHash }));
    await rejects(store.transition(ADMIN, c.id, c.version, 'schedule', { scheduledAt: Date.now() - 1000 }), 'invalid');
    await rejects(store.transition(ADMIN, c.id, c.version, 'schedule', { scheduledAt: Date.now() + 400 * 86400000 }), 'invalid');
  });

  test('iptal edilen içerik düzenlenemez', async () => {
    let { content: c } = await store.create(ADMIN, base);
    ({ content: c } = await store.transition(ADMIN, c.id, c.version, 'cancel'));
    assert.equal(c.status, 'cancelled');
    await rejects(store.update(ADMIN, c.id, c.version, base), 'state');
  });

  test('Türkçe çeviri asıl içeriğe bağlanabilir', async () => {
    const { content: en } = await store.create(ADMIN, base);
    const { content: tr } = await store.create(ADMIN, { ...base, language: 'tr', title: 'Film arkadaşını bul', translationOf: en.id });
    assert.equal(tr.language, 'tr');
    assert.equal(tr.translationOf, en.id);
  });

  test('liste durum sayılarını döndürür; Instagram yapılandırılmamışsa yayın reddedilir', async () => {
    const { items, counts } = await dispatch(store, ADMIN, { action: 'list' });
    assert.ok(items.length >= 10);
    assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), items.length);
    await rejects(dispatch(store, ADMIN, { action: 'publish', id: items[0].id }), 'ig_not_configured');
    await rejects(dispatch(store, ADMIN, { action: 'unknown_action', id: items[0].id }), 'action');
  });
});

describe('growth: yayın kapısı (assertPublishable)', () => {
  const approved = () => {
    const f = sanitizeFields(base);
    const h = contentHash(f);
    return { ...f, status: 'approved', version: 3, contentHash: h, approval: { uid: ADMIN, version: 3, contentHash: h } };
  };
  test('geçerli onay', () => assert.equal(assertPublishable(approved(), admins).ok, true));
  test('onaylayan artık yönetici değilse', () => assert.equal(assertPublishable(approved(), new Set([OTHER])).reason, 'approver'));
  test('sürüm farklıysa', () => assert.equal(assertPublishable({ ...approved(), version: 4 }, admins).reason, 'version'));
  test('veritabanında metin değiştirilmişse', () => assert.equal(assertPublishable({ ...approved(), caption: 'hacked' }, admins).reason, 'changed'));
  test('onay yoksa veya durum uygun değilse', () => {
    assert.equal(assertPublishable({ ...approved(), approval: null }, admins).reason, 'no_approval');
    assert.equal(assertPublishable({ ...approved(), status: 'in_review' }, admins).reason, 'status');
    assert.equal(assertPublishable({ ...approved(), status: 'published' }, admins).reason, 'status');
  });
});

describe('growth: ön yüz erişimi (Firestore kuralları değişmeden kapalı)', () => {
  let env;
  before(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-fiyomo',
      firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 }
    });
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'growthContent/x'), { title: 't', status: 'approved' });
    });
  });
  after(async () => { await env?.cleanup(); });

  test('giriş yapmış doğrulanmış kullanıcı (yönetici bile) growth verisini okuyamaz ve yazamaz', async () => {
    const fs = env.authenticatedContext(ADMIN, { email_verified: true }).firestore();
    await assertFails(getDoc(doc(fs, 'growthContent/x')));
    await assertFails(getDocs(collection(fs, 'growthContent')));
    await assertFails(setDoc(doc(fs, 'growthContent/y'), { title: 't', status: 'approved' }));
    await assertFails(setDoc(doc(fs, 'growthApprovals/a'), { decision: 'approved' }));
    await assertFails(getDocs(collection(fs, 'growthAuditLog')));
  });
  test('giriş yapmamış ziyaretçi erişemez', async () => {
    const fs = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(fs, 'growthContent/x')));
  });
});
