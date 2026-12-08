// FIYOMO — Faz 3 profil fotoğrafı: yükleme doğrulaması ve fotoğraf adresi kuralları
// (Emulator, demo-fiyomo; canlıya ve Vercel Blob'a dokunmaz).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { before, after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { parseImage, ownPhotoOf, MAX_BYTES } from '../../api/upload-photo.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');
const UID = 'aliceUid0001';
const BLOB = `https://abc123xyz.public.blob.vercel-storage.com/profile-photos/${UID}/photo-Xk29fQ7LmB.webp`;

const pad = (head, n = 300) => Buffer.concat([head, Buffer.alloc(n)]).toString('base64');
const WEBP = pad(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'));
const JPEG = pad(Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
const PNG = pad(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

describe('yükleme doğrulaması', () => {
  test('WebP, JPEG ve PNG baytlarından tanınır', () => {
    assert.equal(parseImage(WEBP).contentType, 'image/webp');
    assert.equal(parseImage(JPEG).contentType, 'image/jpeg');
    assert.equal(parseImage(PNG).contentType, 'image/png');
  });
  test('resim olmayan, bozuk, boş veya çok büyük dosya reddedilir', () => {
    assert.equal(parseImage(pad(Buffer.from('<svg onload=alert(1)>'))).error, 'format');
    assert.equal(parseImage('***').error, 'format');
    assert.equal(parseImage('').error, 'size');
    assert.equal(parseImage(undefined).error, 'size');
    assert.equal(parseImage(pad(Buffer.from([0xff, 0xd8, 0xff]), MAX_BYTES)).error, 'size');
  });
  test('yalnızca kişinin kendi yüklediği fotoğraf silinebilir', () => {
    assert.equal(ownPhotoOf(BLOB, UID), true);
    assert.equal(ownPhotoOf(BLOB, 'bobUid000001'), false);
    assert.equal(ownPhotoOf('https://lh3.googleusercontent.com/a/x', UID), false);
    assert.equal(ownPhotoOf('https://evil.example.com/profile-photos/' + UID + '/x.webp', UID), false);
  });
});

describe('fotoğraf adresi kuralları', () => {
  let env;
  const db = () => env.authenticatedContext(UID, { email_verified: true }).firestore();
  const save = photoURL => setDoc(doc(db(), 'publicProfiles', UID), { uid: UID, displayName: 'Alice', photoURL, updatedAt: serverTimestamp() }, { merge: true });
  before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-fiyomo', firestore: { rules: RULES } }); });
  after(async () => { await env?.cleanup(); });
  beforeEach(async () => { await env.clearFirestore(); });

  test('Vercel Blob profil fotoğrafı, Google fotoğrafı ve boş değer kabul edilir', async () => {
    await assertSucceeds(save(BLOB));
    await assertSucceeds(save('https://lh3.googleusercontent.com/a/abc'));
    await assertSucceeds(save(''));
  });
  test('başka klasör, başka alan adı veya http reddedilir', async () => {
    await assertFails(save('https://abc123xyz.public.blob.vercel-storage.com/other/x.webp'));
    await assertFails(save('https://abc123xyz.private.blob.vercel-storage.com/profile-photos/x/y.webp'));
    await assertFails(save('https://evil.example.com/profile-photos/a/b.webp'));
    await assertFails(save('http://abc.public.blob.vercel-storage.com/profile-photos/a/b.webp'));
  });
});
