// FIYOMO — matches denetimi: Emulator içinde çalışan kısım (SALT OKUNUR)
//
// Doğrudan çalıştırmayın; `npm run audit -- <export-klasörü>` (start-audit.mjs) bunu
// `firebase emulators:exec` içinde başlatır.
//
// Güvenlik kilitleri — biri bile sağlanmazsa hiçbir bağlantı kurulmadan çıkılır:
//   1. FIRESTORE_EMULATOR_HOST tanımlı ve yerel adres (127.0.0.1 / localhost / ::1) olmalı.
//   2. Proje kimliği "demo-" ile başlamalı. Firebase "demo-" projelerini hiçbir zaman
//      gerçek bir projeye bağlamaz.
//   3. Bağlantı @firebase/rules-unit-testing ile kurulur; bu kütüphane yalnızca Emulator'e
//      bağlanabilir, canlı Firebase'e bağlanma yeteneği yoktur. Kimlik bilgisi kullanılmaz.
//   4. Denetim mantığı (matchAudit.js) yalnızca okuma fonksiyonlarını import eder.
//   5. Rapor yalnızca yerel diske (audit/reports/, git dışı) yazılır.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, getCountFromServer } from 'firebase/firestore';
import { auditMatches, toMarkdown } from './matchAudit.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fail = (msg, code = 2) => { console.error(`\n[DURDURULDU] ${msg}\n`); process.exit(code); };

// ── Kilit 1: yalnızca yerel Emulator ──
const hostEnv = process.env.FIRESTORE_EMULATOR_HOST;
if (!hostEnv) fail('FIRESTORE_EMULATOR_HOST tanımlı değil. Bu betik yalnızca `npm run audit` ile, Emulator içinde çalışır.');
const m = hostEnv.match(/^(\[::1\]|::1|127\.0\.0\.1|localhost):(\d+)$/);
if (!m) fail(`FIRESTORE_EMULATOR_HOST yerel bir adres değil: "${hostEnv}". Yalnızca 127.0.0.1, localhost veya ::1 kabul edilir.`);
const host = m[1].replace(/^\[|\]$/g, '');
const port = Number(m[2]);

// ── Kilit 2: yalnızca demo- projesi ──
const projectId = process.env.FIYOMO_AUDIT_PROJECT || process.env.GCLOUD_PROJECT || '';
if (!/^demo-[a-z0-9-]+$/.test(projectId)) fail(`Proje kimliği "${projectId}" "demo-" ile başlamıyor. Denetim yalnızca demo projesinde çalışır.`);

// ── Kimlik bilgisi kullanılmadığını garanti et ──
for (const k of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN', 'FIREBASE_SERVICE_ACCOUNT']) {
  if (process.env[k]) fail(`${k} ortam değişkeni tanımlı. Bu araç kimlik bilgisi gerektirmez; güvenlik için bu değişken tanımlıyken çalışmaz.`);
}

const env = await initializeTestEnvironment({ projectId, firestore: { host, port } });
let result, counts;
try {
  await env.withSecurityRulesDisabled(async ctx => {
    const fs = ctx.firestore();
    const c = async name => (await getCountFromServer(collection(fs, name))).data().count;
    counts = { matches: await c('matches'), movieDates: await c('movieDates') };
    result = await auditMatches(fs);
  });
} finally {
  await env.cleanup(); // yalnızca istemci bağlantısını kapatır; veriyi silmez
}

if (counts.matches === 0 && counts.movieDates === 0) {
  fail('Emulator\'de hiç veri yok (matches=0, movieDates=0). Import başarısız olmuş veya export farklı bir proje kimliğiyle yüklenmiş olabilir. Rapor üretilmedi; audit/README.md "Sorun giderme" bölümüne bakın.', 3);
}

const tarih = new Date().toISOString();
const meta = {
  tarih,
  kaynak: process.env.FIYOMO_AUDIT_SOURCE || '(belirtilmedi)',
  emulator: `${host}:${port}`,
  projectId,
  sayimlar: counts
};
const outDir = resolve(__dirname, 'reports');
mkdirSync(outDir, { recursive: true });
const stamp = tarih.replace(/[:.]/g, '-');
const jsonPath = resolve(outDir, `matches-audit-${stamp}.json`);
const mdPath = resolve(outDir, `matches-audit-${stamp}.md`);
writeFileSync(jsonPath, JSON.stringify({ meta, ...result }, null, 2), 'utf8');
writeFileSync(mdPath, toMarkdown(result, meta), 'utf8');

const o = result.ozet;
console.log('\n══════ FIYOMO matches denetimi (Emulator, salt okunur) ══════');
console.log(`Kaynak         : ${meta.kaynak}`);
console.log(`Koleksiyonlar  : matches=${counts.matches}, movieDates=${counts.movieDates}`);
console.log(`KESİN SAHTE    : ${o.kesinSahte}`);
console.log(`ŞÜPHELİ        : ${o.supheli}`);
console.log(`TEMİZ          : ${o.temiz}`);
console.log(`Kriter ihlalleri: ${JSON.stringify(o.kriterSayilari)}`);
console.log(`\nRapor (kişisel veri içerir, paylaşmayın):\n  ${mdPath}\n  ${jsonPath}`);
console.log('Hiçbir kayıt silinmedi veya değiştirilmedi.\n');
