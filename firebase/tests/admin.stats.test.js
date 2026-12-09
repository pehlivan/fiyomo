// api/admin-stats.js sayım mantığı (Emulator, demo-fiyomo; canlıya dokunmaz).
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { buildStats, authStats, parseAdmins, dayStarts, dayLabel } from '../../api/admin-stats.js';

const app = initializeApp({ projectId: 'demo-fiyomo' }, 'stats-test');
const db = getFirestore(app);
const NOW = Date.parse('2026-12-08T12:00:00Z'); // İstanbul 15:00
const DAY = 86400000;
const at = ms => Timestamp.fromMillis(ms);

async function clearAll() {
  for (const c of ['movieDates', 'matches', 'reviews', 'reports', 'publicProfiles', 'users', 'referrals', 'meetSurveys', 'signupSources']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => db.recursiveDelete(d.ref)));
  }
}

describe('yardımcılar', () => {
  test('ADMIN_UIDS ayrıştırma', () => {
    const s = parseAdmins(' abcdef123 , ,x, ghijkl456,bad id!');
    assert.deepEqual([...s].sort(), ['abcdef123', 'ghijkl456']);
    assert.equal(parseAdmins(undefined).size, 0);
  });
  test('gün sınırları İstanbul saatine göre', () => {
    const starts = dayStarts(NOW, 30);
    assert.equal(starts.length, 30);
    assert.equal(dayLabel(starts[29]), '2026-12-08');
    assert.equal(new Date(starts[29]).toISOString(), '2026-12-07T21:00:00.000Z');
    assert.equal(starts[29] - starts[28], DAY);
  });
});

describe('Auth istatistikleri', () => {
  test('toplam, günlük kayıt ve aktif kullanıcılar', async () => {
    const iso = ms => new Date(ms).toUTCString();
    const users = [
      { metadata: { creationTime: iso(NOW - 1000), lastRefreshTime: iso(NOW - 1000) } },          // bugün, aktif
      { metadata: { creationTime: iso(NOW - 3 * DAY), lastSignInTime: iso(NOW - 3 * DAY) } },      // 3 gün önce
      { metadata: { creationTime: iso(NOW - 90 * DAY), lastSignInTime: iso(NOW - 60 * DAY) } }     // eski, pasif
    ];
    const fakeAuth = { listUsers: async () => ({ users, pageToken: undefined }) };
    const r = await authStats(fakeAuth, dayStarts(NOW), NOW);
    assert.equal(r.total, 3);
    assert.equal(r.daily.reduce((a, b) => a + b, 0), 2);
    assert.equal(r.daily[29], 1);
    assert.equal(r.daily[26], 1);
    assert.deepEqual([r.active1, r.active7, r.active30], [1, 2, 2]);
  });
});

describe('Firestore sayımları', () => {
  before(async () => {
    await clearAll();
    await db.doc('publicProfiles/a').set({ uid: 'a' });
    await db.doc('publicProfiles/b').set({ uid: 'b' });
    await db.doc('movieDates/p1').set({ ownerUid: 'a', cinema: 'Paribu Cineverse Akasya', when: '2026-12-09T21:00', createdAt: at(NOW - 1000) });
    await db.doc('movieDates/p2').set({ ownerUid: 'b', cinema: 'Paribu Cineverse Kanyon', when: '2026-12-01T21:00', createdAt: at(NOW - 5 * DAY) });
    await db.doc('movieDates/p1/interests/b').set({ status: 'pending' });
    await db.doc('movieDates/p2/interests/a').set({ status: 'accepted' });
    await db.doc('matches/p2_a').set({ participantUids: ['b', 'a'], cinema: 'Paribu Cineverse Kanyon', when: '2026-12-01T21:00', createdAt: at(NOW - 4 * DAY), lastMessageAt: at(NOW - 2 * DAY), metAt: at(NOW - 7 * DAY) });
    await db.doc('matches/p2_a/messages/m1').set({ text: 'x', createdAt: at(NOW - 2 * DAY) });
    await db.doc('matches/p2_a/messages/m2').set({ text: 'y', createdAt: at(NOW - 2 * DAY) });
    await db.doc('matches/p1_b').set({ cinema: 'Paribu Cineverse Akasya', when: '2026-12-09T21:00', createdAt: at(NOW - 1000) });
    await db.doc('reviews/1_a').set({ createdAt: at(NOW - 1000) });
    await db.doc('reviews/1_a/likes/b').set({ uid: 'b' });
    await db.doc('reports/r1').set({ createdAt: at(NOW) });
    await db.doc('users/a/fcmTokens/tok').set({ token: 'tok' });
    await db.doc('referrals/b').set({ inviterUid: 'a', createdAt: at(NOW - 2 * DAY) });
    // Ölçüm: 'a' iki kez buluştu (tekrar buluşan 1 kişi), 3 cevaptan 2'si "gelmezdim", kaynaklar
    await db.doc('matches/p3_a').set({ participantUids: ['c', 'a'], cinema: 'Atlas 1948', when: '2026-11-20T21:00', createdAt: at(NOW - 20 * DAY), metAt: at(NOW - 18 * DAY) });
    await db.doc('meetSurveys/p2_a_a').set({ matchId: 'p2_a', uid: 'a', answer: 'no', createdAt: at(NOW - 7 * DAY) });
    await db.doc('meetSurveys/p2_a_b').set({ matchId: 'p2_a', uid: 'b', answer: 'yes', createdAt: at(NOW - 7 * DAY) });
    await db.doc('meetSurveys/p3_a_c').set({ matchId: 'p3_a', uid: 'c', answer: 'no', createdAt: at(NOW - 18 * DAY) });
    await db.doc('signupSources/b').set({ source: 'afis-kanyon', createdAt: at(NOW - 2 * DAY) });
    await db.doc('signupSources/c').set({ source: 'paylasim', createdAt: at(NOW - 20 * DAY) });
    await db.doc('signupSources/d').set({ source: 'afis-kanyon', createdAt: at(NOW - 1 * DAY) });
  });

  test('toplamlar, oranlar ve günlük seriler', async () => {
    const s = await buildStats({ db, auth: null, Timestamp, now: NOW });
    assert.deepEqual(s.totals, {
      users: 2, profiles: 2, plans: 2, upcomingPlans: 1, interests: 2, matches: 3, chattedMatches: 1,
      messages: 2, reviews: 1, likes: 1, reports: 1, pushDevices: 1, referrals: 1,
      metMatches: 2, pastMatches: 2,
      surveys: 3, surveyNo: 2, sourceSignups: 3, repeatMeeters: 1
    });
    assert.deepEqual(s.sources, [{ source: 'afis-kanyon', count: 2 }, { source: 'paylasim', count: 1 }]);
    assert.equal(s.ratios.wouldNotComeShare, 0.67);
    assert.equal(s.ratios.metShare, 1);
    assert.equal(s.ratios.referralShare, 0.5);
    assert.equal(s.series.referrals[27], 1);
    assert.equal(s.ratios.interestsPerPlan, 1);
    assert.equal(s.ratios.chattedMatchShare, 0.33);
    assert.equal(s.ratios.messagesPerChat, 2);
    assert.equal(s.series.days.length, 30);
    assert.equal(s.series.plans[29], 1);
    assert.equal(s.series.plans[24], 1);
    assert.equal(s.series.matches.reduce((a, b) => a + b, 0), 3);
    assert.equal(s.series.reviews[29], 1);
    assert.equal(s.active, null);
    // Sinema dağılımı (CGV Mars = Paribu Cineverse)
    assert.deepEqual(s.paribu, { venues: 2, plans: 2, matches: 2, met: 1 });
    assert.deepEqual(s.cinemas[0], { name: 'Paribu Cineverse Akasya', paribu: true, plans: 1, matches: 1, met: 0 });
    assert.deepEqual(s.cinemas.find(c => c.name === 'Atlas 1948'), { name: 'Atlas 1948', paribu: false, plans: 0, matches: 1, met: 1 });
    // Kişisel veri yok
    assert.ok(!JSON.stringify(s).includes('"text"'));
  });
});
