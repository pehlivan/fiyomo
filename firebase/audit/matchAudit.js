// FIYOMO — matches denetim mantığı (SALT OKUNUR)
//
// Bu modül yalnızca Firestore OKUMA fonksiyonlarını kullanır: collection, doc, getDoc, getDocs.
// Yazma/silme fonksiyonları burada bilerek import edilmez; tests/matchAudit.test.js bunu statik
// olarak da denetler. Bağlantıyı bu modül kurmaz; çağıran (run-audit.mjs) yalnızca Emulator'e
// bağlı bir Firestore örneği verir.
//
// Sınıflandırma:
//   KESİN SAHTE : K1–K5'ten en az biri ihlal. Bu kayıt uygulamanın kendi akışıyla (index.html)
//                 oluşamaz: ya doğrudan API ile sahte oluşturuldu ya da sonradan kurcalandı.
//   ŞÜPHELİ     : K1–K5 temiz, ama K6–K7'den en az biri ihlal. Meşru bir eşleşme olabilir;
//                 içeriği sonradan değişmiş veya tutarsız.
//   TEMİZ       : Hiçbir ihlal yok.

import { collection, doc, getDoc, getDocs } from 'firebase/firestore';

export const ALLOWED_FIELDS = Object.freeze([
  'inviteId', 'hostUid', 'participantUids', 'participantNames',
  'movie', 'cinema', 'when', 'status', 'createdAt'
]);
export const REQUIRED_FIELDS = Object.freeze([
  'inviteId', 'hostUid', 'participantUids', 'participantNames', 'status', 'createdAt'
]);

export const CRITERIA = Object.freeze({
  K1: 'Tam olarak 2 katılımcı (participantUids)',
  K2: 'İlk katılımcı host (participantUids[0] == hostUid)',
  K3: 'Belge kimliği inviteId + "_" + katılımcı biçiminde',
  K4: 'İlan var ve sahibi host (movieDates/{inviteId}.ownerUid == hostUid)',
  K5: 'Katılımcının ilgi kaydı var ve "accepted"',
  K6: 'Şema ve içerik ilanla tutarlı (izinli alanlar, status, film/sinema/tarih, createdAt)',
  K7: 'Katılımcı adı ilgi kaydındaki adla aynı'
});

const KESIN = 'kesin';
const SUPHELI = 'şüpheli';

const isNonEmptyString = v => typeof v === 'string' && v.length > 0;
// Firestore belge kimliği olarak güvenle kullanılabilir mi (alt yol enjeksiyonunu önler)
const isSafeId = v => isNonEmptyString(v) && !v.includes('/') && v !== '.' && v !== '..' && v.length <= 1500;
const isTimestamp = v => v && typeof v.toDate === 'function' && typeof v.seconds === 'number';
const short = v => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s === undefined ? 'undefined' : (s.length > 80 ? s.slice(0, 77) + '…' : s);
};

/**
 * Tek bir matches belgesini 7 kritere göre denetler.
 * @param {(path: string[]) => Promise<{exists: boolean, data: object|null}>} read  salt okunur belge okuyucu
 */
export async function auditMatch(matchId, m, read, now = new Date()) {
  const f = [];
  const add = (k, seviye, mesaj) => f.push({ kriter: k, seviye, mesaj });
  const data = m && typeof m === 'object' ? m : {};
  const p = data.participantUids;
  const host = data.hostUid;

  // K1 — tam 2 katılımcı
  if (!Array.isArray(p)) {
    add('K1', KESIN, `participantUids bir liste değil (${short(p)}).`);
  } else if (p.length !== 2) {
    add('K1', KESIN, `participantUids ${p.length} kişi içeriyor; uygulama her zaman tam 2 kişi yazar. Toplu spam veya sahte kayıt işareti.`);
  } else if (!p.every(isSafeId)) {
    add('K1', KESIN, 'participantUids içinde geçersiz/boş uid var.');
  } else if (p[0] === p[1]) {
    add('K1', KESIN, 'İki katılımcı aynı kişi (kendisiyle eşleşme).');
  }

  // K2 — ilk katılımcı host
  if (!isSafeId(host)) {
    add('K2', KESIN, `hostUid yok veya geçersiz (${short(host)}).`);
  } else if (!Array.isArray(p) || p[0] !== host) {
    add('K2', KESIN, `participantUids[0] (${short(Array.isArray(p) ? p[0] : undefined)}) hostUid ile aynı değil; uygulama host'u her zaman ilk sıraya yazar.`);
  }

  // Denetlenecek "karşı taraf": normalde participantUids[1]; bozuk kayıtlarda host olmayan ilk uid.
  const other = Array.isArray(p)
    ? (p.length >= 2 && p[0] === host ? p[1] : p.find(u => u !== host))
    : undefined;

  // K3 — belge kimliği biçimi
  const inviteId = data.inviteId;
  if (!isSafeId(inviteId)) {
    add('K3', KESIN, `inviteId yok veya geçersiz (${short(inviteId)}).`);
  } else if (!isSafeId(other) || matchId !== `${inviteId}_${other}`) {
    add('K3', KESIN, `Belge kimliği "${short(matchId)}", beklenen "${inviteId}_${short(other)}" değil; uygulama kimliği her zaman bu biçimde üretir.`);
  }

  // K4 — ilan var ve sahibi host
  let invite = null;
  if (isSafeId(inviteId)) {
    const r = await read(['movieDates', inviteId]);
    if (!r.exists) {
      add('K4', KESIN, `movieDates/${inviteId} yok. Uygulamada ilan silme yolu yok; ilan hiç var olmamış ya da API ile silinmiş.`);
    } else {
      invite = r.data || {};
      if (invite.ownerUid !== host) {
        add('K4', KESIN, `İlanın sahibi (${short(invite.ownerUid)}) host (${short(host)}) değil; eşleşmeyi ilan sahibi olmayan biri kurmuş.`);
      }
    }
  } else {
    add('K4', KESIN, 'inviteId geçersiz olduğu için ilan doğrulanamıyor.');
  }

  // K5 — katılımcının ilgisi accepted
  let interest = null;
  if (isSafeId(inviteId) && isSafeId(other)) {
    const r = await read(['movieDates', inviteId, 'interests', other]);
    if (!r.exists) {
      add('K5', KESIN, `Katılımcının (${other}) bu ilana ilgi kaydı yok — rızası olmadan eşleşmeye eklenmiş (klasik sahte eşleşme imzası).`);
    } else {
      interest = r.data || {};
      if (interest.status !== 'accepted') {
        add('K5', KESIN, `İlgi kaydının durumu "${short(interest.status)}", "accepted" değil. Uygulama arayüzü kabul edilmiş ilginin geri çekilmesine izin vermez.`);
      }
      if (interest.userUid !== undefined && interest.userUid !== other) {
        add('K5', KESIN, `İlgi kaydındaki userUid (${short(interest.userUid)}) katılımcı uid'si değil.`);
      }
    }
  } else {
    add('K5', KESIN, 'Katılımcı veya inviteId geçersiz olduğu için ilgi kaydı doğrulanamıyor.');
  }

  // K6 — şema ve içerik
  const keys = Object.keys(data);
  const extra = keys.filter(k => !ALLOWED_FIELDS.includes(k));
  const missing = REQUIRED_FIELDS.filter(k => !(k in data));
  if (extra.length) add('K6', SUPHELI, `Uygulamanın yazmadığı ek alan(lar): ${extra.join(', ')}.`);
  if (missing.length) add('K6', SUPHELI, `Eksik alan(lar): ${missing.join(', ')}.`);
  if ('status' in data && data.status !== 'matched') add('K6', SUPHELI, `status "${short(data.status)}", "matched" değil.`);
  if (invite) {
    for (const k of ['movie', 'cinema', 'when']) {
      if ((data[k] ?? null) !== (invite[k] ?? null)) {
        add('K6', SUPHELI, `${k} ilandakinden farklı: eşleşmede ${short(data[k])}, ilanda ${short(invite[k])}. (İlan sonradan değiştirilmiş veya eşleşme sahte içerik taşıyor.)`);
      }
    }
  }
  if ('createdAt' in data) {
    if (!isTimestamp(data.createdAt)) {
      add('K6', SUPHELI, `createdAt sunucu zaman damgası değil (${short(data.createdAt)}).`);
    } else if (data.createdAt.toDate().getTime() > now.getTime() + 5 * 60 * 1000) {
      add('K6', SUPHELI, `createdAt gelecekte (${data.createdAt.toDate().toISOString()}); istemci saatiyle yazılmış.`);
    }
  }

  // K7 — katılımcı adı
  const names = data.participantNames;
  if (!Array.isArray(names) || names.length !== 2) {
    add('K7', SUPHELI, `participantNames 2 elemanlı liste değil (${short(names)}).`);
  } else if (interest) {
    const expected = interest.displayName || 'FIYOMO Member';
    if (names[1] !== expected) {
      add('K7', SUPHELI, `Katılımcı adı "${short(names[1])}", ilgi kaydında "${short(expected)}". Ad taklit edilmiş veya sonradan değişmiş.`);
    }
  }

  const sinif = f.some(x => x.seviye === KESIN) ? 'KESİN SAHTE' : f.length ? 'ŞÜPHELİ' : 'TEMİZ';
  return {
    matchId,
    sinif,
    hostUid: isNonEmptyString(host) ? host : null,
    participantUids: Array.isArray(p) ? p : null,
    inviteId: isNonEmptyString(inviteId) ? inviteId : null,
    createdAt: isTimestamp(data.createdAt) ? data.createdAt.toDate().toISOString() : null,
    ihlaller: f
  };
}

/**
 * Tüm matches koleksiyonunu denetler. Yalnızca okuma yapar.
 * @param {import('firebase/firestore').Firestore} fs  Emulator'e bağlı Firestore örneği
 */
export async function auditMatches(fs, { now = new Date() } = {}) {
  const cache = new Map();
  const read = async segments => {
    const key = segments.join('/');
    if (!cache.has(key)) {
      const s = await getDoc(doc(fs, ...segments));
      cache.set(key, { exists: s.exists(), data: s.exists() ? s.data() : null });
    }
    return cache.get(key);
  };

  const snap = await getDocs(collection(fs, 'matches'));
  const sonuclar = [];
  for (const d of snap.docs) {
    sonuclar.push(await auditMatch(d.id, d.data(), read, now));
  }
  sonuclar.sort((a, b) => a.matchId.localeCompare(b.matchId));

  const kesin = sonuclar.filter(r => r.sinif === 'KESİN SAHTE');
  const supheli = sonuclar.filter(r => r.sinif === 'ŞÜPHELİ');
  const temiz = sonuclar.filter(r => r.sinif === 'TEMİZ');

  // Hedef alınan kullanıcılar: kesin sahte kayıtlarda host olmayan katılımcılar
  const hedefler = {};
  const olusturanlar = {};
  for (const r of kesin) {
    for (const u of r.participantUids || []) if (u !== r.hostUid) hedefler[u] = (hedefler[u] || 0) + 1;
    if (r.hostUid) olusturanlar[r.hostUid] = (olusturanlar[r.hostUid] || 0) + 1;
  }
  const kriterSayilari = {};
  for (const r of sonuclar) for (const k of new Set(r.ihlaller.map(x => x.kriter))) kriterSayilari[k] = (kriterSayilari[k] || 0) + 1;

  return {
    ozet: {
      toplam: sonuclar.length,
      kesinSahte: kesin.length,
      supheli: supheli.length,
      temiz: temiz.length,
      kriterSayilari,
      hedefAlinanKullanicilar: hedefler,
      sahteKayitOlusturanlar: olusturanlar
    },
    kesin, supheli, temiz
  };
}

/** İnsan tarafından okunacak Markdown raporu üretir. */
export function toMarkdown(result, meta) {
  const L = [];
  const o = result.ozet;
  L.push('# FIYOMO — matches denetim raporu', '');
  L.push(`- Tarih: ${meta.tarih}`, `- Kaynak: ${meta.kaynak}`, `- Emulator: ${meta.emulator} · proje: ${meta.projectId}`, '');
  L.push('> Bu rapor kişisel veri (uid, görünen ad) içerir. Paylaşmayın, inceleme bitince silin.', '');
  L.push('## Özet', '', '| Sınıf | Kayıt |', '|---|---|',
    `| KESİN SAHTE | ${o.kesinSahte} |`, `| ŞÜPHELİ | ${o.supheli} |`, `| TEMİZ | ${o.temiz} |`, `| **Toplam** | **${o.toplam}** |`, '');
  L.push('## Kriterler', '', '| Kriter | Açıklama | İhlal eden kayıt |', '|---|---|---|');
  for (const [k, v] of Object.entries(CRITERIA)) L.push(`| ${k} | ${v} | ${o.kriterSayilari[k] || 0} |`);
  L.push('');
  const hedef = Object.entries(o.hedefAlinanKullanicilar).sort((a, b) => b[1] - a[1]);
  if (hedef.length) {
    L.push('## Kesin sahte kayıtlarda hedef alınan kullanıcılar', '', '| uid | kayıt |', '|---|---|');
    hedef.forEach(([u, n]) => L.push(`| ${u} | ${n} |`));
    L.push('');
  }
  const olusturan = Object.entries(o.sahteKayitOlusturanlar).sort((a, b) => b[1] - a[1]);
  if (olusturan.length) {
    L.push('## Kesin sahte kayıtları oluşturan hesaplar (hostUid)', '', '| uid | kayıt |', '|---|---|');
    olusturan.forEach(([u, n]) => L.push(`| ${u} | ${n} |`));
    L.push('');
  }
  const section = (title, list) => {
    L.push(`## ${title} (${list.length})`, '');
    if (!list.length) { L.push('_Yok._', ''); return; }
    for (const r of list) {
      L.push(`### \`${r.matchId}\``, '',
        `- host: \`${r.hostUid}\` · katılımcılar: \`${(r.participantUids || []).join(', ')}\` · ilan: \`${r.inviteId}\` · oluşturulma: ${r.createdAt || '—'}`);
      for (const x of r.ihlaller) L.push(`- **${x.kriter}** (${x.seviye}): ${x.mesaj}`);
      L.push('');
    }
  };
  section('KESİN SAHTE', result.kesin);
  section('ŞÜPHELİ', result.supheli);
  L.push(`## TEMİZ (${result.temiz.length})`, '', result.temiz.length ? result.temiz.map(r => `\`${r.matchId}\``).join(', ') : '_Yok._', '');
  L.push('---', 'Bu araç hiçbir kaydı silmez veya değiştirmez. Silme kararı ve işlemi elle, onayla yapılır.');
  return L.join('\n');
}
