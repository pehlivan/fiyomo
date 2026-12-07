// Firebase Admin SDK (yalnızca sunucu). Hizmet hesabı anahtarı Vercel ortam
// değişkeni FIREBASE_SERVICE_ACCOUNT içinde (JSON) durur; tarayıcıya asla gitmez.
// Dosya adı "_" ile başladığı için Vercel bunu ayrı bir uç nokta yapmaz.

import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

let cached = null;

export function getAdmin() {
  if (cached) return cached;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  let account;
  try { account = JSON.parse(raw); } catch { return null; }
  const app = getApps()[0] || initializeApp({ credential: cert(account) });
  cached = { auth: getAuth(app), db: getFirestore(app), messaging: getMessaging(app) };
  return cached;
}
