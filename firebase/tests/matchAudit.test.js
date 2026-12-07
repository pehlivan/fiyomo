// FIYOMO — matches denetim aracının testleri
// Sentetik (uydurma) verilerle, yalnızca yerel Emulator'de çalışır.

import { readFileSync, readdirSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { before, after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, Timestamp } from 'firebase/firestore';
import { auditMatches } from '../audit/matchAudit.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AUDIT_DIR = resolve(__dirname, '../audit');
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const WHEN = '2026-12-31T18:00:00.000Z';

let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } }); });
after(async () => { await env?.cleanup(); });

const invite = (owner, extra = {}) => ({
  ownerUid: owner, authorName: owner, authorPhoto: '', city: 'Istanbul', kind: 'tickets',
  movie: 'Dune: Part Two', cinema: 'Paribu Cineverse Kanyon', when: WHEN,
  message: 'x', interestCount: 0, status: 'open', createdAt: Timestamp.now(), ...extra
});
const interest = (uid, status, extra = {}) => ({
  userUid: uid, displayName: uid.toUpperCase(), photoURL: '', status,
  createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...extra
});
const match = (inviteId, host, other, extra = {}) => ({
  inviteId, hostUid: host, participantUids: [host, other],
  participantNames: [host, other.toUpperCase()],
  movie: 'Dune: Part Two', cinema: 'Paribu Cineverse Kanyon', when: WHEN,
  status: 'matched', createdAt: Timestamp.now(), ...extra
});

// Senaryo: id → [belge, beklenen sınıf, beklenen kriterler]
const CASES = {
  'inv1_alice':  [match('inv1', 'host', 'alice'), 'TEMİZ', []],
  'inv1_bob':    [match('inv1', 'mallory', 'bob'), 'KESİN SAHTE', ['K4', 'K5']],                  // ilan sahibi olmayan + rızasız
  'spam-1':      [{ ...match('inv1', 'mallory', 'x'), participantUids: ['mallory', 'a', 'b', 'c'] }, 'KESİN SAHTE', ['K1', 'K3', 'K4', 'K5']],
  'ghost_alice': [match('ghost', 'host', 'alice'), 'KESİN SAHTE', ['K4']],                         // olmayan ilan (ilgi kaydı tek başına var)
  'inv1_carol':  [match('inv1', 'host', 'carol'), 'KESİN SAHTE', ['K5']],                          // kendi ilanı, ilgisiz kurban
  'inv1_dave':   [match('inv1', 'host', 'dave'), 'KESİN SAHTE', ['K5']],                           // ilgi pending
  'inv1_erin':   [{ ...match('inv1', 'host', 'erin'), participantUids: ['erin', 'host'] }, 'KESİN SAHTE', ['K2']],
  'inv2_frank':  [match('inv2', 'host', 'frank', { movie: 'Bana şu linkten yaz' }), 'ŞÜPHELİ', ['K6']],
  'inv2_gina':   [match('inv2', 'host', 'gina', { participantNames: ['host', 'Admin'] }), 'ŞÜPHELİ', ['K7']],
  'inv2_hank':   [match('inv2', 'host', 'hank', { status: 'confirmed', note: 'spam' }), 'ŞÜPHELİ', ['K6']],
  'inv2_ivy':    [match('inv2', 'host', 'ivy', { createdAt: Timestamp.fromDate(new Date('2099-01-01')) }), 'ŞÜPHELİ', ['K6']]
};

async function seedAll() {
  await env.withSecurityRulesDisabled(async ctx => {
    const fs = ctx.firestore();
    await setDoc(doc(fs, 'movieDates', 'inv1'), invite('host'));
    await setDoc(doc(fs, 'movieDates', 'inv2'), invite('host'));
    await setDoc(doc(fs, 'movieDates', 'inv1', 'interests', 'alice'), interest('alice', 'accepted'));
    await setDoc(doc(fs, 'movieDates', 'ghost', 'interests', 'alice'), interest('alice', 'accepted'));
    await setDoc(doc(fs, 'movieDates', 'inv1', 'interests', 'dave'), interest('dave', 'pending'));
    await setDoc(doc(fs, 'movieDates', 'inv1', 'interests', 'erin'), interest('erin', 'accepted'));
    for (const u of ['frank', 'gina', 'hank', 'ivy']) {
      await setDoc(doc(fs, 'movieDates', 'inv2', 'interests', u), interest(u, 'accepted'));
    }
    for (const [id, [data]] of Object.entries(CASES)) await setDoc(doc(fs, 'matches', id), data);
  });
}

// Tüm veritabanının anlık görüntüsü (değişmezlik kanıtı için)
async function dump() {
  let out;
  await env.withSecurityRulesDisabled(async ctx => {
    const fs = ctx.firestore();
    const rows = [];
    for (const c of ['matches', 'movieDates']) {
      for (const d of (await getDocs(collection(fs, c))).docs) rows.push([d.ref.path, d.data()]);
    }
    for (const inv of ['inv1', 'inv2', 'ghost']) {
      for (const d of (await getDocs(collection(fs, 'movieDates', inv, 'interests'))).docs) rows.push([d.ref.path, d.data()]);
    }
    out = JSON.stringify(rows.sort((a, b) => a[0].localeCompare(b[0])));
  });
  return out;
}

describe('denetim aracı — sınıflandırma (7 kriter)', () => {
  let result;
  before(async () => {
    await env.clearFirestore();
    await seedAll();
    await env.withSecurityRulesDisabled(async ctx => { result = await auditMatches(ctx.firestore()); });
  });

  test('özet sayıları doğru', () => {
    assert.equal(result.ozet.toplam, 11);
    assert.equal(result.ozet.kesinSahte, 6);
    assert.equal(result.ozet.supheli, 4);
    assert.equal(result.ozet.temiz, 1);
  });

  for (const [id, [, sinif, kriterler]] of Object.entries(CASES)) {
    test(`${id} → ${sinif} ${kriterler.length ? '(' + kriterler.join(', ') + ')' : ''}`, () => {
      const all = [...result.kesin, ...result.supheli, ...result.temiz];
      const r = all.find(x => x.matchId === id);
      assert.ok(r, `${id} raporda yok`);
      assert.equal(r.sinif, sinif);
      assert.deepEqual([...new Set(r.ihlaller.map(x => x.kriter))].sort(), kriterler);
      for (const x of r.ihlaller) assert.ok(x.mesaj.length > 10, 'her ihlalin açıklaması olmalı');
    });
  }

  test('kesin sahte kayıtlarda hedef alınan kullanıcılar listelenir', () => {
    const h = result.ozet.hedefAlinanKullanicilar;
    for (const u of ['bob', 'carol', 'dave']) assert.ok(h[u] >= 1, `${u} hedef listesinde olmalı`);
    assert.equal(h.host, undefined, 'meşru host hedef sayılmamalı');
  });

  test('sahte kayıt oluşturan hesaplar listelenir', () => {
    assert.equal(result.ozet.sahteKayitOlusturanlar.mallory, 2);
  });
});

describe('denetim aracı — salt okunurluk', () => {
  test('denetim çalıştıktan sonra veritabanı bayt düzeyinde aynı kalır', async () => {
    await env.clearFirestore();
    await seedAll();
    const beforeDump = await dump();
    await env.withSecurityRulesDisabled(async ctx => { await auditMatches(ctx.firestore()); });
    const afterDump = await dump();
    assert.equal(afterDump, beforeDump);
  });

  test('audit/ kaynak kodunda hiçbir yazma/silme API\'si veya yönetici SDK\'sı yok (statik denetim)', () => {
    const forbidden = [
      /\bsetDoc\b/, /\baddDoc\b/, /\bupdateDoc\b/, /\bdeleteDoc\b/, /\bwriteBatch\b/, /\brunTransaction\b/,
      /\bdeleteField\b/, /\bclearFirestore\b/, /firebase-admin/, /firebase\/firestore\/lite/,
      /['"]--export-on-exit['"]/, /\bserviceAccount\b/, /\bcredential\b/i
    ];
    const files = readdirSync(AUDIT_DIR).filter(f => /\.(m?js)$/.test(f));
    assert.ok(files.length >= 3, 'audit/ dosyaları bulunamadı');
    for (const f of files) {
      const src = readFileSync(join(AUDIT_DIR, f), 'utf8')
        .split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');   // yorum satırları hariç
      for (const re of forbidden) assert.ok(!re.test(src), `${f} içinde yasak ifade: ${re}`);
    }
  });
});

describe('güvenlik kilitleri — run-audit.mjs bağlantı kurmadan durmalı', () => {
  const run = extraEnv => {
    const env = { ...process.env, ...extraEnv };
    for (const [k, v] of Object.entries(extraEnv)) if (v === undefined) delete env[k];
    return spawnSync(process.execPath, [join(AUDIT_DIR, 'run-audit.mjs')], { env, encoding: 'utf8', timeout: 30000 });
  };
  const base = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', FIYOMO_AUDIT_PROJECT: 'demo-fiyomo',
                 GOOGLE_APPLICATION_CREDENTIALS: undefined, FIREBASE_TOKEN: undefined, FIREBASE_SERVICE_ACCOUNT: undefined };

  test('Emulator adresi yoksa durur', () => {
    const r = run({ ...base, FIRESTORE_EMULATOR_HOST: undefined });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /FIRESTORE_EMULATOR_HOST tanımlı değil/);
  });

  test('canlı Firestore adresi verilirse durur', () => {
    const r = run({ ...base, FIRESTORE_EMULATOR_HOST: 'firestore.googleapis.com:443' });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /yerel bir adres değil/);
  });

  test('gerçek proje kimliği (fiyomo-a2c45) verilirse durur', () => {
    const r = run({ ...base, FIYOMO_AUDIT_PROJECT: 'fiyomo-a2c45', GCLOUD_PROJECT: 'fiyomo-a2c45' });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /"demo-" ile başlamıyor/);
  });

  test('servis hesabı anahtarı ortam değişkeni tanımlıysa durur', () => {
    const r = run({ ...base, GOOGLE_APPLICATION_CREDENTIALS: 'C:\\fake\\key.json' });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /GOOGLE_APPLICATION_CREDENTIALS/);
  });

  test('Emulator boşsa rapor üretmeden durur (import/proje kimliği uyuşmazlığı uyarısı)', async () => {
    await env.clearFirestore();
    const r = run(base);
    assert.equal(r.status, 3, r.stderr + r.stdout);
    assert.match(r.stderr, /hiç veri yok/);
  });
});

describe('güvenlik kilitleri — start-audit.mjs Emulator başlatmadan durmalı', () => {
  const start = (arg, extraEnv = {}) =>
    spawnSync(process.execPath, [join(AUDIT_DIR, 'start-audit.mjs'), ...(arg ? [arg] : [])],
      { env: { ...process.env, ...extraEnv }, encoding: 'utf8', timeout: 30000 });

  test('klasör verilmezse durur', () => {
    const r = start();
    assert.equal(r.status, 2);
    assert.match(r.stderr, /Export klasörü verilmedi/);
  });

  test('proje içinde, audit/data dışındaki klasör reddedilir (Vercel/GitHub sızıntısı)', () => {
    const r = start(resolve(AUDIT_DIR, '../../assets'));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /audit\/data\/ dışında/);
  });

  test('metadata dosyası olmayan klasör reddedilir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fiyomo-audit-empty-'));
    try {
      const r = start(dir);
      assert.equal(r.status, 2);
      assert.match(r.stderr, /overall_export_metadata/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('projede servis hesabı anahtarı varsa Emulator başlatılmaz', () => {
    const exportDir = mkdtempSync(join(tmpdir(), 'fiyomo-audit-fake-'));
    writeFileSync(join(exportDir, 'x.overall_export_metadata'), '');
    const keyDir = resolve(__dirname, 'tmp-key-check');
    mkdirSync(keyDir, { recursive: true });
    // Tamamen uydurma, geçersiz içerik — yalnızca tarayıcının tetiklenmesi için
    writeFileSync(join(keyDir, 'fake.json'), JSON.stringify({ type: 'service_account', private_key: 'FAKE-NOT-A-KEY' }));
    try {
      const r = start(exportDir);
      assert.equal(r.status, 2, r.stderr + r.stdout);
      assert.match(r.stderr, /servis hesabı anahtarı bulundu/);
    } finally {
      rmSync(keyDir, { recursive: true, force: true });
      rmSync(exportDir, { recursive: true, force: true });
    }
  });
});
