// FIYOMO — matches denetimi başlatıcı
//
// Kullanım (firebase/ klasöründe):
//   npm run audit -- <gcloud-export-klasörü>
//
// Yaptıkları:
//   1. Export klasörünü doğrular (mutlak yola çevirir, .overall_export_metadata arar).
//   2. Klasörün Vercel'e/GitHub'a gidebilecek bir yerde OLMADIĞINI doğrular.
//   3. Projede servis hesabı anahtarı (JSON) bulunmadığını doğrular.
//   4. Kimlik bilgisi ortam değişkenlerini alt sürece AKTARMADAN
//      `firebase emulators:exec --only firestore --project demo-fiyomo --import <klasör>`
//      ile Emulator'ü başlatır ve run-audit.mjs'i çalıştırır.
//   5. --export-on-exit KULLANILMAZ: Emulator kapanınca bellekteki kopya atılır,
//      export klasörüne hiçbir şey yazılmaz.
//
// Canlı Firebase'e hiçbir aşamada bağlanılmaz.

import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIREBASE_DIR = resolve(__dirname, '..');          // firebase/
const REPO_ROOT = resolve(FIREBASE_DIR, '..');          // proje kökü (Vercel'e yayınlanan klasör)
const SAFE_DATA_DIR = resolve(__dirname, 'data');       // git dışı (.gitignore)
const PROJECT_ID = 'demo-fiyomo';

const fail = msg => { console.error(`\n[DURDURULDU] ${msg}\n`); process.exit(2); };
const inside = (child, parent) => {
  const r = relative(parent, child);
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
};

// ── 1. Export klasörü ──
const arg = process.argv[2];
if (!arg) fail('Export klasörü verilmedi.\nKullanım: npm run audit -- <gcloud-export-klasörü>\nAyrıntı: audit/README.md');
const importDir = resolve(arg);
if (!existsSync(importDir) || !lstatSync(importDir).isDirectory()) fail(`Klasör bulunamadı: ${importDir}`);

// ── 2. Export kişisel veri içerir: yayınlanabilecek bir yerde olmamalı ──
if (inside(importDir, REPO_ROOT) && !inside(importDir, SAFE_DATA_DIR)) {
  fail(`Export klasörü proje içinde ama audit/data/ dışında:\n  ${importDir}\nBu klasör Vercel ile yayınlanabilir veya GitHub'a gidebilir. Export'u firebase/audit/data/ altına ya da proje klasörünün tamamen dışına taşıyın.`);
}

const metaFile = readdirSync(importDir).find(f => f.endsWith('.overall_export_metadata'));
if (!metaFile) fail(`"${importDir}" içinde *.overall_export_metadata dosyası yok.\ngcloud export klasörünün KENDİSİNİ verin (ör. audit/data/fiyomo-audit-20261207), üst klasörünü değil.`);

// ── 3. Projede servis hesabı anahtarı olmamalı ──
const SKIP = new Set(['node_modules', '.git', 'data', 'reports', '.firebase']);
const found = [];
(function walk(dir, depth) {
  if (depth > 6) return;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) { if (!SKIP.has(name)) walk(p, depth + 1); continue; }
    if (!name.toLowerCase().endsWith('.json') || st.size > 64 * 1024) continue;
    try {
      const t = readFileSync(p, 'utf8');
      if (t.includes('"private_key"') && t.includes('service_account')) found.push(p);
    } catch { /* okunamayan dosyayı atla */ }
  }
})(REPO_ROOT, 0);
if (found.length) fail(`Proje klasöründe servis hesabı anahtarı bulundu:\n  ${found.join('\n  ')}\nBu araç anahtar gerektirmez. Anahtarı proje dışına taşıyın ve Google Cloud Console'dan iptal etmeyi değerlendirin.`);

// ── 4. Emulator'ü kimlik bilgisi olmadan başlat ──
const childEnv = { ...process.env };
for (const k of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN', 'FIREBASE_SERVICE_ACCOUNT',
                 'GOOGLE_CLOUD_PROJECT', 'GCLOUD_PROJECT', 'FIRESTORE_EMULATOR_HOST']) delete childEnv[k];
childEnv.FIYOMO_AUDIT_PROJECT = PROJECT_ID;
childEnv.FIYOMO_AUDIT_SOURCE = importDir;

const bin = join(FIREBASE_DIR, 'node_modules', '.bin', process.platform === 'win32' ? 'firebase.cmd' : 'firebase');
if (!existsSync(bin)) fail('firebase-tools kurulu değil. firebase/ klasöründe `npm install` çalıştırın.');
const q = s => `"${s.replace(/"/g, '\\"')}"`;
const args = [
  'emulators:exec',
  '--only', 'firestore',
  '--project', PROJECT_ID,
  '--import', q(importDir),               // mutlak yol (firebase-tools göreli yolda yolu iki kez birleştirir)
  q('node audit/run-audit.mjs')
];

console.log(`\nKaynak export : ${importDir}`);
console.log(`Metadata      : ${metaFile}`);
console.log(`Emulator      : yalnızca yerel, proje ${PROJECT_ID}, --export-on-exit YOK\n`);

const child = spawn(q(bin), args, { cwd: FIREBASE_DIR, env: childEnv, stdio: 'inherit', shell: true });
child.on('exit', code => process.exit(code ?? 1));
