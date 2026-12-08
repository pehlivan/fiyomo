// FIYOMO — Faz 2a güvenlik kuralı testleri (interests + matches)
// Çalıştırma: firebase/ klasöründe `npm test`
// Sadece yerel Firestore Emulator + "demo-fiyomo" projesi kullanılır; canlı projeye bağlanmaz.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import {
  initializeTestEnvironment, assertSucceeds, assertFails
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, getDocs, collection,
  query, where, orderBy, serverTimestamp, writeBatch, Timestamp
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');

const HOST = 'host', ALICE = 'alice', BOB = 'bob', MALLORY = 'mallory';
const INVITE = 'inv1', CLOSED = 'invClosed';
const WHEN = '2026-12-31T18:00:00.000Z';
const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/ACg8ocExample=s96-c';

let env;

// ───────── Yardımcılar ─────────
const db = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const interestRef = (fs, uid, invite = INVITE) => doc(fs, 'movieDates', invite, 'interests', uid);
const matchRef = (fs, id) => doc(fs, 'matches', id);

// index.html:1696 ile aynı alanlar
const newInterest = (uid, extra = {}) => ({
  userUid: uid,
  displayName: uid[0].toUpperCase() + uid.slice(1),
  photoURL: '',
  status: 'pending',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...extra
});

// index.html:1746 ile aynı alanlar
const newMatch = (participant, extra = {}) => ({
  inviteId: INVITE,
  hostUid: HOST,
  participantUids: [HOST, participant],
  participantNames: ['Host', participant[0].toUpperCase() + participant.slice(1)],
  movie: 'Dune: Part Two',
  cinema: 'Paribu Cineverse Kanyon',
  when: WHEN,
  status: 'matched',
  createdAt: serverTimestamp(),
  ...extra
});

// Kurallar devre dışıyken başlangıç verisi
async function seed(fn) {
  await env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));
}
const seededInterest = (uid, status) => ({
  userUid: uid,
  displayName: uid[0].toUpperCase() + uid.slice(1),
  photoURL: '',
  status,
  createdAt: Timestamp.now(),
  updatedAt: Timestamp.now()
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-fiyomo',
    firestore: { rules: RULES }
  });
});
after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async fs => {
    const base = {
      ownerUid: HOST, authorName: 'Host', authorPhoto: '', city: 'Istanbul', kind: 'tickets',
      movie: 'Dune: Part Two', cinema: 'Paribu Cineverse Kanyon', when: WHEN,
      message: 'I have two tickets. Want to come with me?', interestCount: 0, createdAt: Timestamp.now()
    };
    await setDoc(doc(fs, 'movieDates', INVITE), { ...base, status: 'open' });
    await setDoc(doc(fs, 'movieDates', CLOSED), { ...base, status: 'closed' });
  });
});

// ═════════════════════════ INTERESTS ═════════════════════════
describe('interests — izin verilmeli', () => {
  test('kullanıcı ilk ilgisini gönderir (index.html:1696)', async () => {
    await assertSucceeds(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE)));
  });

  test('Google profil fotoğrafıyla ilgi gönderilebilir', async () => {
    await assertSucceeds(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE, { photoURL: GOOGLE_PHOTO })));
  });

  test('kullanıcı kendi (henüz olmayan) kaydını okuyabilir (index.html:1670)', async () => {
    await assertSucceeds(getDoc(interestRef(db(ALICE), ALICE)));
  });

  test('kullanıcı kendi mevcut kaydını okuyabilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertSucceeds(getDoc(interestRef(db(ALICE), ALICE)));
  });

  test('kullanıcı pending ilgisini geri çeker (index.html:1692)', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertSucceeds(updateDoc(interestRef(db(ALICE), ALICE), { status: 'withdrawn', updatedAt: serverTimestamp() }));
  });

  test('kullanıcı geri çektiği ilgiyi setDoc ile yeniden gönderir (index.html:1696)', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'withdrawn')));
    await assertSucceeds(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE)));
  });

  test('ilan sahibi ilgilenenleri listeler (index.html:1717)', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertSucceeds(getDocs(collection(db(HOST), 'movieDates', INVITE, 'interests')));
  });

  test('ilan sahibi tek bir ilgi kaydını okur', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertSucceeds(getDoc(interestRef(db(HOST), ALICE)));
  });

  test('ilan sahibi pending ilgiyi kabul eder (index.html:1744)', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertSucceeds(updateDoc(interestRef(db(HOST), ALICE), { status: 'accepted', updatedAt: serverTimestamp() }));
  });

  test('kullanıcı pending kaydını silebilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertSucceeds(deleteDoc(interestRef(db(ALICE), ALICE)));
  });

  test('kullanıcı withdrawn kaydını silebilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'withdrawn')));
    await assertSucceeds(deleteDoc(interestRef(db(ALICE), ALICE)));
  });
});

describe('interests — engellenmeli', () => {
  test('giriş yapmamış kullanıcı ilgi gönderemez', async () => {
    await assertFails(setDoc(interestRef(anon(), ALICE), newInterest(ALICE)));
  });

  test('başkası adına ilgi gönderilemez (belge kimliği)', async () => {
    await assertFails(setDoc(interestRef(db(MALLORY), ALICE), newInterest(ALICE)));
  });

  test('userUid alanı belge kimliğiyle uyuşmazsa reddedilir', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE, { userUid: BOB })));
  });

  test('ilgi doğrudan "accepted" olarak oluşturulamaz', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE, { status: 'accepted' })));
  });

  test('ilan sahibi kendi ilanına ilgi gösteremez', async () => {
    await assertFails(setDoc(interestRef(db(HOST), HOST), newInterest(HOST)));
  });

  test('kapalı ilana ilgi gönderilemez', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE, CLOSED), newInterest(ALICE)));
  });

  test('var olmayan ilana ilgi gönderilemez', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE, 'nope'), newInterest(ALICE)));
  });

  test('beklenmeyen ek alan reddedilir', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE, { verified: true })));
  });

  test('zararlı photoURL (CSS enjeksiyonu) reddedilir', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE),
      newInterest(ALICE, { photoURL: 'x"), url("https://evil.example/track' })));
  });

  test('boş displayName reddedilir', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE, { displayName: '' })));
  });

  test('istemci saatiyle createdAt reddedilir', async () => {
    await assertFails(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE, { createdAt: Timestamp.fromDate(new Date('2030-01-01')) })));
  });

  test('üçüncü kişi başkasının ilgi kaydını okuyamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(getDoc(interestRef(db(MALLORY), ALICE)));
  });

  test('ilan sahibi olmayan ilgilenenleri listeleyemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(getDocs(collection(db(MALLORY), 'movieDates', INVITE, 'interests')));
    await assertFails(getDocs(collection(db(ALICE), 'movieDates', INVITE, 'interests')));
  });

  test('kullanıcı kendi ilgisini "accepted" yapamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(updateDoc(interestRef(db(ALICE), ALICE), { status: 'accepted', updatedAt: serverTimestamp() }));
  });

  test('kullanıcı accepted kaydını withdrawn yapamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(updateDoc(interestRef(db(ALICE), ALICE), { status: 'withdrawn', updatedAt: serverTimestamp() }));
  });

  test('kullanıcı accepted kaydını setDoc ile pending yapamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(interestRef(db(ALICE), ALICE), newInterest(ALICE)));
  });

  test('kullanıcı geri çekerken başka alan değiştiremez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(updateDoc(interestRef(db(ALICE), ALICE), { status: 'withdrawn', displayName: 'Admin', updatedAt: serverTimestamp() }));
  });

  test('kapalı ilanda geri çekilen ilgi yeniden gönderilemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE, CLOSED), seededInterest(ALICE, 'withdrawn')));
    await assertFails(setDoc(interestRef(db(ALICE), ALICE, CLOSED), newInterest(ALICE)));
  });

  test('ilan sahibi geri çekilmiş (withdrawn) ilgiyi kabul edemez — rıza', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'withdrawn')));
    await assertFails(updateDoc(interestRef(db(HOST), ALICE), { status: 'accepted', updatedAt: serverTimestamp() }));
  });

  test('ilan sahibi kabul ederken displayName değiştiremez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(updateDoc(interestRef(db(HOST), ALICE), { status: 'accepted', displayName: 'X', updatedAt: serverTimestamp() }));
  });

  test('ilan sahibi ilgiyi accepted dışında bir duruma çekemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(updateDoc(interestRef(db(HOST), ALICE), { status: 'withdrawn', updatedAt: serverTimestamp() }));
  });

  test('ilan sahibi olmayan biri ilgiyi kabul edemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(updateDoc(interestRef(db(MALLORY), ALICE), { status: 'accepted', updatedAt: serverTimestamp() }));
  });

  test('accepted kayıt silinemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(deleteDoc(interestRef(db(ALICE), ALICE)));
  });

  test('ilan sahibi başkasının ilgi kaydını silemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    await assertFails(deleteDoc(interestRef(db(HOST), ALICE)));
  });
});

// ═════════════════════════ MATCHES ═════════════════════════
describe('matches — izin verilmeli', () => {
  test('uygulama akışı: önce kabul, sonra eşleşme (index.html:1744 → 1746)', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    const host = db(HOST);
    await assertSucceeds(updateDoc(interestRef(host, ALICE), { status: 'accepted', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(matchRef(host, `${INVITE}_${ALICE}`), newMatch(ALICE)));
  });

  test('ileriki atomik akış: kabul + eşleşme tek batch içinde (getAfter)', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'pending')));
    const host = db(HOST);
    const batch = writeBatch(host);
    batch.update(interestRef(host, ALICE), { status: 'accepted', updatedAt: serverTimestamp() });
    batch.set(matchRef(host, `${INVITE}_${ALICE}`), newMatch(ALICE));
    await assertSucceeds(batch.commit());
  });

  test('katılımcılar eşleşmeyi okuyabilir ve sorgulayabilir (index.html:1780)', async () => {
    await seed(async fs => {
      await setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted'));
      await setDoc(matchRef(fs, `${INVITE}_${ALICE}`), { ...newMatch(ALICE), createdAt: Timestamp.now() });
    });
    for (const uid of [HOST, ALICE]) {
      const fs = db(uid);
      await assertSucceeds(getDoc(matchRef(fs, `${INVITE}_${ALICE}`)));
      await assertSucceeds(getDocs(query(collection(fs, 'matches'), where('participantUids', 'array-contains', uid))));
    }
  });
});

// Temel çizgi: aşağıdaki negatif testlerin kullandığı başlangıç verisi (accepted ilgi + geçerli
// eşleşme) değiştirilmeden KABUL edilmeli. Böylece her negatif test tek bir farkla reddedilmiş olur.
describe('matches — temel çizgi (negatif testlerin kontrol grubu)', () => {
  test('accepted ilgi ile, hiçbir alan değiştirilmeden eşleşme oluşturulabilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertSucceeds(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE)));
  });

  test('BOB için de aynı temel çizgi geçerli', async () => {
    await seed(fs => setDoc(interestRef(fs, BOB), seededInterest(BOB, 'accepted')));
    await assertSucceeds(setDoc(matchRef(db(HOST), `${INVITE}_${BOB}`), newMatch(BOB)));
  });
});

describe('interests — temel çizgi (negatif testlerin kontrol grubu)', () => {
  test('değiştirilmemiş newInterest kabul edilir', async () => {
    await assertSucceeds(setDoc(interestRef(db(BOB), BOB), newInterest(BOB)));
  });
});

describe('matches — engellenmeli', () => {
  test('EXPLOIT: ilan sahibi olmayan biri rastgele kişiyle eşleşme oluşturamaz', async () => {
    await assertFails(setDoc(matchRef(db(MALLORY), `${INVITE}_${ALICE}`), newMatch(ALICE, {
      hostUid: MALLORY, participantUids: [MALLORY, ALICE], movie: 'Taciz metni'
    })));
  });

  test('EXPLOIT: uydurma inviteId ile eşleşme oluşturulamaz', async () => {
    await assertFails(setDoc(matchRef(db(MALLORY), `fake_${ALICE}`), newMatch(ALICE, {
      inviteId: 'fake', hostUid: MALLORY, participantUids: [MALLORY, ALICE]
    })));
  });

  test('EXPLOIT: çok katılımcılı toplu spam eşleşmesi oluşturulamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, {
      participantUids: [HOST, ALICE, BOB, MALLORY],
      participantNames: ['Host', 'Alice', 'Bob', 'Mallory']
    })));
  });

  test('ilgisi pending olan kişiyle (kabul edilmeden) eşleşme oluşturulamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, BOB), seededInterest(BOB, 'pending')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${BOB}`), newMatch(BOB)));
  });

  test('ilgisini geri çekmiş kişiyle eşleşme oluşturulamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, BOB), seededInterest(BOB, 'withdrawn')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${BOB}`), newMatch(BOB)));
  });

  test('hiç ilgi göstermemiş kişiyle eşleşme oluşturulamaz', async () => {
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${BOB}`), newMatch(BOB)));
  });

  test('yanlış eşleşme kimliği reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), 'random-id'), newMatch(ALICE)));
  });

  test('host ilk katılımcı değilse reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${HOST}`), newMatch(ALICE, {
      participantUids: [ALICE, HOST]
    })));
  });

  test('host kendisiyle eşleşemez', async () => {
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${HOST}`), newMatch(HOST, {
      participantUids: [HOST, HOST], participantNames: ['Host', 'Host']
    })));
  });

  test('hostUid oturumdaki kullanıcı değilse reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { hostUid: BOB })));
  });

  test('film adı ilandan farklıysa (sahte içerik) reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { movie: 'Bana şu linkten yaz' })));
  });

  test('sinema veya tarih ilandan farklıysa reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { cinema: 'Başka yer' })));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { when: '2027-01-01T10:00:00.000Z' })));
  });

  test('katılımcının adı taklit edilemez', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { participantNames: ['Host', 'Başka biri'] })));
  });

  test('beklenmeyen ek alan reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { message: 'spam' })));
  });

  test('status "matched" dışında olamaz', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { status: 'confirmed' })));
  });

  test('istemci saatiyle createdAt reddedilir', async () => {
    await seed(fs => setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted')));
    await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE, { createdAt: Timestamp.now() })));
  });

  test('giriş yapmamış kullanıcı eşleşme oluşturamaz', async () => {
    await assertFails(setDoc(matchRef(anon(), `${INVITE}_${ALICE}`), newMatch(ALICE)));
  });

  describe('mevcut eşleşme üzerinde', () => {
    beforeEach(async () => {
      await seed(async fs => {
        await setDoc(interestRef(fs, ALICE), seededInterest(ALICE, 'accepted'));
        await setDoc(matchRef(fs, `${INVITE}_${ALICE}`), { ...newMatch(ALICE), createdAt: Timestamp.now() });
      });
    });

    test('eşleşme güncellenemez', async () => {
      await assertFails(updateDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), { movie: 'X' }));
    });

    test('eşleşme silinemez', async () => {
      await assertFails(deleteDoc(matchRef(db(ALICE), `${INVITE}_${ALICE}`)));
    });

    test('mevcut eşleşme setDoc ile üzerine yazılamaz', async () => {
      await assertFails(setDoc(matchRef(db(HOST), `${INVITE}_${ALICE}`), newMatch(ALICE)));
    });

    test('katılımcı olmayan eşleşmeyi okuyamaz', async () => {
      await assertFails(getDoc(matchRef(db(MALLORY), `${INVITE}_${ALICE}`)));
    });

    test('katılımcı olmayan başkasının eşleşmelerini sorgulayamaz', async () => {
      await assertFails(getDocs(query(collection(db(MALLORY), 'matches'), where('participantUids', 'array-contains', ALICE))));
    });

    test('filtresiz eşleşme listesi reddedilir', async () => {
      await assertFails(getDocs(collection(db(ALICE), 'matches')));
    });

    test('giriş yapmamış kullanıcı okuyamaz', async () => {
      await assertFails(getDoc(matchRef(anon(), `${INVITE}_${ALICE}`)));
    });
  });
});

// ═════════════ UÇTAN UCA: index.html akışının tamamı ═════════════
// Faz 2b koleksiyonlarının (users / publicProfiles / movieDates) davranışı değişmedi;
// burada yalnızca uygulamanın gerçek çağrı sırasının yeni kurallarla çalıştığı doğrulanır.
describe('uçtan uca uygulama akışı (regresyon)', () => {
  test('ilan yayınla → ilgi gönder → geri çek → yeniden gönder → kabul → eşleşme → listele', async () => {
    const host = db(HOST), alice = db(ALICE);

    // index.html:1830 — ilan yayınlama (movieDates kuralı değişmedi)
    const invRef = await assertSucceeds(addDoc(collection(host, 'movieDates'), {
      ownerUid: HOST, authorName: 'Host', authorPhoto: '', city: 'Istanbul', kind: 'popcorn',
      movie: 'Interstellar', cinema: 'Paribu Cineverse Zorlu Center', when: WHEN,
      message: 'I have popcorn to share. Want to join?', interestCount: 0, status: 'open',
      createdAt: serverTimestamp()
    }));
    const inviteId = invRef.id;

    // index.html:1861 — akış sorgusu
    await assertSucceeds(getDocs(query(collection(alice, 'movieDates'), orderBy('createdAt', 'desc'))));

    const aliceInterest = doc(alice, 'movieDates', inviteId, 'interests', ALICE);
    await assertSucceeds(getDoc(aliceInterest));                                   // 1670
    await assertSucceeds(setDoc(aliceInterest, newInterest(ALICE)));               // 1696
    await assertSucceeds(getDoc(aliceInterest));                                   // 1690
    await assertSucceeds(updateDoc(aliceInterest, { status: 'withdrawn', updatedAt: serverTimestamp() })); // 1692
    await assertSucceeds(setDoc(aliceInterest, newInterest(ALICE)));               // 1696 (yeniden)

    const list = await assertSucceeds(getDocs(collection(host, 'movieDates', inviteId, 'interests'))); // 1717
    const pending = list.docs.filter(d => d.data().status === 'pending');
    if (pending.length !== 1) throw new Error(`1 pending bekleniyordu, ${pending.length} bulundu`);
    const person = pending[0].data();

    await assertSucceeds(updateDoc(doc(host, 'movieDates', inviteId, 'interests', ALICE),
      { status: 'accepted', updatedAt: serverTimestamp() }));                        // 1744
    await assertSucceeds(setDoc(doc(host, 'matches', `${inviteId}_${ALICE}`), {      // 1746
      inviteId, hostUid: HOST, participantUids: [HOST, ALICE],
      participantNames: ['Host', person.displayName || 'FIYOMO Member'],
      movie: 'Interstellar', cinema: 'Paribu Cineverse Zorlu Center', when: WHEN,
      status: 'matched', createdAt: serverTimestamp()
    }));

    for (const [uid, fs] of [[HOST, host], [ALICE, alice]]) {                         // 1780
      const snap = await assertSucceeds(getDocs(query(collection(fs, 'matches'), where('participantUids', 'array-contains', uid))));
      if (snap.size !== 1) throw new Error(`${uid} için 1 eşleşme bekleniyordu, ${snap.size} bulundu`);
    }
  });
});
