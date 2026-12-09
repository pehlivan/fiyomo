// Yönetici paneli istatistikleri (Faz 3). Vercel sunucusuz fonksiyonu.
//
// Yalnızca ADMIN_UIDS ortam değişkeninde (virgülle ayrılmış) kimliği olan kullanıcılar okuyabilir.
// Belgeler tek tek okunmaz: Firestore count() toplama sorguları kullanılır (ucuz ve hızlı).
// Kullanıcı sayıları Firebase Authentication'dan gelir (kayıt ve son oturum yenileme zamanı).
// Kişisel veri (ad, e-posta, mesaj metni) döndürülmez; yalnızca sayılar.

import { getAdmin } from './_lib/admin.js';

const DAY = 86400000;
const TZ_OFFSET = 3 * 3600000; // İstanbul: UTC+3, yaz saati yok
export const SERIES_DAYS = 30;

export function parseAdmins(raw) {
  return new Set(String(raw || '').split(',').map(s => s.trim()).filter(s => /^[A-Za-z0-9_-]{6,128}$/.test(s)));
}

// İstanbul saatine göre son N günün gün başlangıçları (UTC ms), eskiden yeniye.
export function dayStarts(now = Date.now(), days = SERIES_DAYS) {
  const todayStart = Math.floor((now + TZ_OFFSET) / DAY) * DAY - TZ_OFFSET;
  return Array.from({ length: days }, (_, i) => todayStart - (days - 1 - i) * DAY);
}
export function dayLabel(ms) {
  return new Date(ms + TZ_OFFSET).toISOString().slice(0, 10);
}

async function count(q) {
  const snap = await q.count().get();
  return snap.data().count;
}

// Bir koleksiyonun günlük yeni belge sayıları (createdAt alanına göre).
async function dailyCounts(db, Timestamp, path, starts) {
  const col = db.collection(path);
  return Promise.all(starts.map(start =>
    count(col.where('createdAt', '>=', Timestamp.fromMillis(start)).where('createdAt', '<', Timestamp.fromMillis(start + DAY)))));
}

// Firebase Auth: toplam, günlük yeni kayıt, aktif kullanıcılar.
export async function authStats(auth, starts, now = Date.now(), maxUsers = 20000) {
  const daily = new Array(starts.length).fill(0);
  let total = 0, active1 = 0, active7 = 0, active30 = 0, pageToken;
  const first = starts[0], end = starts[starts.length - 1] + DAY;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const u of page.users) {
      total++;
      const created = Date.parse(u.metadata.creationTime || '') || 0;
      if (created >= first && created < end) daily[Math.floor((created - first) / DAY)]++;
      const seen = Math.max(Date.parse(u.metadata.lastRefreshTime || '') || 0, Date.parse(u.metadata.lastSignInTime || '') || 0);
      if (now - seen < DAY) active1++;
      if (now - seen < 7 * DAY) active7++;
      if (now - seen < 30 * DAY) active30++;
    }
    pageToken = page.pageToken;
  } while (pageToken && total < maxUsers);
  return { total, daily, active1, active7, active30 };
}

// Kaynak bağlantılarına (?kaynak=) göre yeni üye sayıları, çoktan aza. Yalnızca etiket ve sayı.
export async function sourceCounts(db) {
  const snap = await db.collection('signupSources').select('source').get();
  const counts = new Map();
  snap.forEach(d => { const s = d.get('source'); if (typeof s === 'string') counts.set(s, (counts.get(s) || 0) + 1); });
  return [...counts].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
}

// En az iki kez "Buluştunuz" yaşamış kişi sayısı (tekrar gelme göstergesi).
export async function repeatMeeters(db, Timestamp) {
  const snap = await db.collection('matches').where('metAt', '>', Timestamp.fromMillis(0)).select('participantUids').get();
  const seen = new Map();
  snap.forEach(d => (d.get('participantUids') || []).forEach(u => seen.set(u, (seen.get(u) || 0) + 1)));
  return [...seen.values()].filter(n => n >= 2).length;
}

// CGV Mars salonları (Paribu Cineverse; eski adı Cinemaximum).
export const isParibu = name => /paribu|cineverse|cinemaximum/i.test(String(name || ''));

// Sinemaya göre plan, eşleşme ve "sinemada buluştu" sayıları. Yalnızca salon adı ve sayılar.
export async function cinemaStats(db) {
  const [plans, matches] = await Promise.all([
    db.collection('movieDates').select('cinema').get(),
    db.collection('matches').select('cinema', 'metAt').get()
  ]);
  const map = new Map();
  const row = name => {
    const key = String(name || '').trim() || 'Belirtilmemiş';
    if (!map.has(key)) map.set(key, { name: key, paribu: isParibu(key), plans: 0, matches: 0, met: 0 });
    return map.get(key);
  };
  plans.forEach(d => { row(d.get('cinema')).plans++; });
  matches.forEach(d => { const r = row(d.get('cinema')); r.matches++; if (d.get('metAt')) r.met++; });
  const cinemas = [...map.values()].sort((a, b) => b.plans - a.plans || b.matches - a.matches || a.name.localeCompare(b.name, 'tr'));
  const paribu = cinemas.filter(c => c.paribu);
  const add = (list, k) => list.reduce((s, c) => s + c[k], 0);
  return {
    cinemas,
    paribu: { venues: paribu.filter(c => c.plans || c.matches).length, plans: add(paribu, 'plans'), matches: add(paribu, 'matches'), met: add(paribu, 'met') }
  };
}

export async function buildStats({ db, auth, Timestamp, now = Date.now() }) {
  const starts = dayStarts(now);
  // Plan zamanları İstanbul yerel saatiyle "YYYY-MM-DDTHH:MM" biçiminde saklanır.
  const nowIso = new Date(now + TZ_OFFSET).toISOString().slice(0, 16);
  const [
    users, profiles, plans, upcomingPlans, interests, matches, chattedMatches, messages,
    reviews, likes, reports, pushDevices, referrals, metMatches, pastMatches,
    surveys, surveyNo, sourceSignups, sources, repeat, cinema,
    plansDaily, matchesDaily, reviewsDaily, referralsDaily
  ] = await Promise.all([
    auth ? authStats(auth, starts, now) : null,
    count(db.collection('publicProfiles')),
    count(db.collection('movieDates')),
    count(db.collection('movieDates').where('when', '>=', nowIso)),
    count(db.collectionGroup('interests')),
    count(db.collection('matches')),
    count(db.collection('matches').where('lastMessageAt', '>', Timestamp.fromMillis(0))),
    count(db.collectionGroup('messages')),
    count(db.collection('reviews')),
    count(db.collectionGroup('likes')),
    count(db.collection('reports')),
    count(db.collectionGroup('fcmTokens')),
    count(db.collection('referrals')),
    // Faz 3: iki tarafın da "Sinemaya geldim" dediği eşleşmeler / tarihi geçmiş eşleşmeler
    count(db.collection('matches').where('metAt', '>', Timestamp.fromMillis(0))),
    count(db.collection('matches').where('when', '<', nowIso)),
    // Ölçüm: buluşma sonrası soru, kaynak bağlantıları, tekrar buluşanlar
    count(db.collection('meetSurveys')),
    count(db.collection('meetSurveys').where('answer', '==', 'no')),
    count(db.collection('signupSources')),
    sourceCounts(db),
    repeatMeeters(db, Timestamp),
    cinemaStats(db),
    dailyCounts(db, Timestamp, 'movieDates', starts),
    dailyCounts(db, Timestamp, 'matches', starts),
    dailyCounts(db, Timestamp, 'reviews', starts),
    dailyCounts(db, Timestamp, 'referrals', starts)
  ]);
  const ratio = (a, b) => (b ? Math.round((a / b) * 100) / 100 : 0);
  return {
    generatedAt: new Date(now).toISOString(),
    totals: {
      users: users ? users.total : profiles, profiles, plans, upcomingPlans, interests, matches, chattedMatches,
      messages, reviews, likes, reports, pushDevices, referrals, metMatches, pastMatches,
      surveys, surveyNo, sourceSignups, repeatMeeters: repeat
    },
    sources,
    cinemas: cinema.cinemas.slice(0, 40),
    paribu: cinema.paribu,
    active: users ? { day: users.active1, week: users.active7, month: users.active30 } : null,
    ratios: {
      interestsPerPlan: ratio(interests, plans),
      matchesPerPlan: ratio(matches, plans),
      chattedMatchShare: ratio(chattedMatches, matches),
      messagesPerChat: ratio(messages, chattedMatches),
      referralShare: ratio(referrals, users ? users.total : profiles),
      metShare: ratio(metMatches, pastMatches),
      // "FIYOMO olmasa gelmezdim" diyenlerin payı
      wouldNotComeShare: ratio(surveyNo, surveys)
    },
    series: {
      days: starts.map(dayLabel),
      users: users ? users.daily : null,
      plans: plansDaily,
      matches: matchesDaily,
      reviews: reviewsDaily,
      referrals: referralsDaily
    }
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  const admin = getAdmin();
  if (!admin) return res.status(503).json({ error: 'not_configured' });

  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!bearer) return res.status(401).json({ error: 'auth' });
  let uid;
  try { uid = (await admin.auth.verifyIdToken(bearer[1])).uid; }
  catch { return res.status(401).json({ error: 'auth' }); }

  // Yetkisiz kişiye yalnızca kendi kimliği söylenir (yöneticiye eklenebilmesi için).
  if (!parseAdmins(process.env.ADMIN_UIDS).has(uid)) return res.status(403).json({ error: 'forbidden', uid });

  try {
    const { Timestamp } = await import('firebase-admin/firestore');
    const stats = await buildStats({ db: admin.db, auth: admin.auth, Timestamp });
    return res.status(200).json(stats);
  } catch (error) {
    console.error('admin-stats failed', error?.code || error?.message);
    return res.status(500).json({ error: 'server' });
  }
}
