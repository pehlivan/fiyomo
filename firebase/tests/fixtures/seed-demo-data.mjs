// FIYOMO — denetim provası için SENTETİK veri üretir (yalnızca yerel Emulator).
// `npm run audit:demo-export` bunu çalıştırır ve sonucu audit/data/demo-export/ altına
// Emulator formatında dışa aktarır. Canlı veriyle hiçbir ilgisi yoktur; tüm uid'ler uydurmadır.

import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';

const hostEnv = process.env.FIRESTORE_EMULATOR_HOST || '';
const projectId = process.env.GCLOUD_PROJECT || '';
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(hostEnv) || !projectId.startsWith('demo-')) {
  console.error('[DURDURULDU] Yalnızca yerel Emulator ve demo- projesinde çalışır.');
  process.exit(2);
}
const [host, port] = [hostEnv.slice(0, hostEnv.lastIndexOf(':')), Number(hostEnv.split(':').pop())];

const WHEN = '2026-12-31T18:00:00.000Z';
const now = Timestamp.now();
const invite = owner => ({ ownerUid: owner, authorName: owner, authorPhoto: '', city: 'Istanbul', kind: 'tickets',
  movie: 'Dune: Part Two', cinema: 'Paribu Cineverse Kanyon', when: WHEN, message: 'x', interestCount: 0, status: 'open', createdAt: now });
const interest = (uid, status) => ({ userUid: uid, displayName: uid.toUpperCase(), photoURL: '', status, createdAt: now, updatedAt: now });
const match = (inviteId, h, other, extra = {}) => ({ inviteId, hostUid: h, participantUids: [h, other],
  participantNames: [h, other.toUpperCase()], movie: 'Dune: Part Two', cinema: 'Paribu Cineverse Kanyon',
  when: WHEN, status: 'matched', createdAt: now, ...extra });

const env = await initializeTestEnvironment({ projectId, firestore: { host, port } });
await env.withSecurityRulesDisabled(async ctx => {
  const fs = ctx.firestore();
  await setDoc(doc(fs, 'movieDates', 'demoInv1'), invite('demo-host'));
  await setDoc(doc(fs, 'movieDates', 'demoInv1', 'interests', 'demo-alice'), interest('demo-alice', 'accepted'));
  await setDoc(doc(fs, 'movieDates', 'demoInv1', 'interests', 'demo-dave'), interest('demo-dave', 'pending'));
  await setDoc(doc(fs, 'movieDates', 'demoInv1', 'interests', 'demo-gina'), interest('demo-gina', 'accepted'));
  await setDoc(doc(fs, 'matches', 'demoInv1_demo-alice'), match('demoInv1', 'demo-host', 'demo-alice'));               // TEMİZ
  await setDoc(doc(fs, 'matches', 'demoInv1_demo-bob'), match('demoInv1', 'demo-mallory', 'demo-bob'));               // KESİN (K4, K5)
  await setDoc(doc(fs, 'matches', 'demoInv1_demo-dave'), match('demoInv1', 'demo-host', 'demo-dave'));                // KESİN (K5)
  await setDoc(doc(fs, 'matches', 'demoInv1_demo-gina'), match('demoInv1', 'demo-host', 'demo-gina',
    { participantNames: ['demo-host', 'Admin'] }));                                                                   // ŞÜPHELİ (K7)
});
await env.cleanup();
console.log(`Sentetik prova verisi yazıldı (proje: ${projectId}).`);
