
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, collection, addDoc, onSnapshot, query, orderBy, getDocs, updateDoc, where, writeBatch, increment, limit, deleteField, deleteDoc, getCountFromServer } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  updateProfile, onAuthStateChanged, signOut, sendEmailVerification, reload, sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getMessaging, getToken, deleteToken, isSupported as messagingSupported } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDD3nq8hyaXKa5bHjm34oTfsAHjZjF-gaM',
  authDomain: 'www.fiyomo.com',
  projectId: 'fiyomo-a2c45',
  storageBucket: 'fiyomo-a2c45.firebasestorage.app',
  messagingSenderId: '451147034083',
  appId: '1:451147034083:web:51876602659731384904d6',
  measurementId: 'G-SR51ZJWHKX'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = 'tr'; // doğrulama ve şifre e-postaları Türkçe
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
const authModal = document.getElementById('authModal');
const accountBtn = document.getElementById('accountBtn');
const authForm = document.getElementById('authForm');
const authMessage = document.getElementById('authMessage');
const authHeading = document.getElementById('authHeading');
const authDescription = document.getElementById('authDescription');
const authSubmit = document.getElementById('authSubmit');
const nameField = document.getElementById('nameField');
const authName = document.getElementById('authName');
const authEmail = document.getElementById('authEmail');
const authPassword = document.getElementById('authPassword');
const googleButton = document.getElementById('googleSignIn');
const signOutButton = document.getElementById('signOutBtn');
let authMode = 'login';

function setMessage(message, type = '') {
  authMessage.textContent = message;
  authMessage.className = 'auth-message' + (type ? ' ' + type : '');
}
function openAuth() { authModal.classList.add('show'); setMessage(''); }
function closeAuth() { authModal.classList.remove('show'); }
function setMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  document.getElementById('loginTab').classList.toggle('active', !signup);
  document.getElementById('signupTab').classList.toggle('active', signup);
  nameField.classList.toggle('auth-hidden', !signup);
  authName.required = signup;
  document.getElementById('consentField').classList.toggle('auth-hidden', !signup);
  document.getElementById('authConsent').required = signup;
  authPassword.autocomplete = signup ? 'new-password' : 'current-password';
  authHeading.textContent = signup ? 'FIYOMO hesabını oluştur.' : 'Film arkadaşını bul.';
  authDescription.textContent = signup ? 'Hesap oluştur ve film planlarını paylaşmaya başla.' : 'Film planı oluşturmak ve eşleşmek için giriş yap.';
  authSubmit.textContent = signup ? 'Hesap oluştur' : 'Giriş yap';
  document.getElementById('emailSuggest').hidden = true;
  document.getElementById('emailFix').hidden = true;
  document.getElementById('forgotPassword').hidden = signup;
  setMessage('');
}
function friendlyError(error) {
  const messages = {
    'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı. Lütfen giriş yap.',
    'auth/invalid-email': 'Lütfen geçerli bir e-posta adresi gir.',
    'auth/weak-password': 'Lütfen daha güçlü bir şifre seç (en az 6 karakter).',
    'auth/invalid-credential': 'E-posta veya şifre hatalı. Şifreni unuttuysan "Şifremi unuttum"a bas.',
    'auth/user-not-found': 'Bu e-postayla kayıtlı bir hesap bulunamadı.',
    'auth/wrong-password': 'Şifre hatalı.',
    'auth/popup-closed-by-user': 'Google giriş penceresi tamamlanmadan kapatıldı.',
    'auth/popup-blocked': 'Tarayıcın açılır pencereyi engelledi. İzin verip tekrar dene.',
    'auth/unauthorized-domain': 'Bu alan adı Firebase Authentication ayarlarında yetkili değil.',
    'auth/too-many-requests': 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar dene.',
    'auth/network-request-failed': 'Bağlantı hatası. İnternetini kontrol edip tekrar dene.'
  };
  return messages[error.code] || 'Bir şeyler ters gitti. Lütfen tekrar dene.';
}
// Faz 3: profil fotoğrafı profilde (publicProfiles.photoURL) tutulur; yüklenmiş fotoğraf veya
// kaldırılmış (boş) değer Google fotoğrafından önce gelir. Profil yüklenmeden Google fotoğrafı kullanılır.
function myPhoto(user = auth.currentUser) {
  if (currentProfile && 'photoURL' in currentProfile) return currentProfile.photoURL || '';
  return user?.photoURL || '';
}
function showSignedInUser(user) {
  window.fiyomoUser = user ? {
    uid: user.uid,
    displayName: user.displayName || '',
    email: user.email || '',
    photoURL: myPhoto(user)
  } : null;
  const label = user.displayName || user.email || 'Hesabım';
  accountBtn.textContent = user.displayName ? user.displayName.trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toLocaleUpperCase('tr-TR') : (user.email || 'U').slice(0,1).toLocaleUpperCase('tr-TR');
  accountBtn.title = label + ' · Profil';
  const accountPhoto = cssImageUrl(myPhoto(user));
  accountBtn.style.backgroundImage = accountPhoto;
  accountBtn.style.backgroundSize = 'cover';
  accountBtn.style.color = accountPhoto ? 'transparent' : 'white';
}

const profileModal = document.getElementById('profileModal');
const profileForm = document.getElementById('profileForm');
const profileMessage = document.getElementById('profileMessage');
const profileFields = {
  name: document.getElementById('profileName'),
  age: document.getElementById('profileAge'),
  city: document.getElementById('profileCity'),
  district: document.getElementById('profileDistrict'),
  gender: document.getElementById('profileGender'),
  languages: document.getElementById('profileLanguages'),
  bio: document.getElementById('profileBio'),
  genres: document.getElementById('profileGenres')
};
let currentProfile = null;

// ───────── Favori filmler (TMDB, Faz 1) ─────────
const FAV_MAX = 10;
const favList = document.getElementById('favList');
const favSearch = document.getElementById('favSearch');
const favResults = document.getElementById('favResults');
const favCount = document.getElementById('favCount');
let favFilms = [];

// Yalnızca TMDB afiş yolu kabul edilir; adres burada kurulur.
function tmdbPoster(path, size = 'w92') {
  return typeof path === 'string' && /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path)
    ? `https://image.tmdb.org/t/p/${size}${path}` : '';
}
function normalizeFavs(data) {
  if (Array.isArray(data?.favoriteFilms)) {
    return data.favoriteFilms
      .filter(f => f && typeof f.title === 'string' && f.title.trim())
      .slice(0, FAV_MAX)
      .map(f => ({ id: Number.isInteger(f.id) ? f.id : null, title: f.title.trim().slice(0, 120), poster: tmdbPoster(f.poster) ? f.poster : '' }));
  }
  // Eski profiller: yalnızca film adları.
  return (data?.favoriteMovies || []).filter(t => typeof t === 'string' && t.trim())
    .slice(0, FAV_MAX).map(t => ({ id: null, title: t.trim().slice(0, 120), poster: '' }));
}
// Çizgi ikonlar (emoji yerine). Yalnızca sabit SVG; kullanıcı verisi içermez.
const ICONS = {
  film: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="m3.5 9 1.6-4.2 15.4 1.3L20 9M8.4 5.1 10 9M14 5.6 15.3 9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'
};
const iconSvg = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
function posterThumb(film, className = 'fav-poster') {
  const url = tmdbPoster(film.poster);
  const el = document.createElement(url ? 'img' : 'span');
  el.className = className;
  if (url) { el.src = url; el.alt = ''; el.loading = 'lazy'; }
  else el.innerHTML = iconSvg('film');
  return el;
}
function renderFavs() {
  favList.replaceChildren();
  favCount.textContent = `${favFilms.length}/${FAV_MAX}`;
  if (!favFilms.length) {
    const hint = document.createElement('span');
    hint.className = 'fav-empty';
    hint.textContent = 'Henüz favori film eklemedin.';
    favList.append(hint);
  }
  favFilms.forEach((film, i) => {
    const chip = document.createElement('span');
    chip.className = 'fav-chip';
    const title = document.createElement('span');
    title.textContent = film.title;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `${film.title} favorilerden çıkar`);
    remove.onclick = () => { favFilms.splice(i, 1); renderFavs(); };
    chip.append(posterThumb(film), title, remove);
    favList.append(chip);
  });
  favSearch.disabled = favFilms.length >= FAV_MAX;
  favSearch.placeholder = favSearch.disabled ? 'En fazla 10 favori film ekleyebilirsin.' : 'Film ara ve ekle: Yıldızlararası, Babam ve Oğlum…';
}
function addFav(film) {
  if (favFilms.length >= FAV_MAX) return;
  const dup = favFilms.some(f => (film.id && f.id === film.id) || f.title.toLocaleLowerCase('tr-TR') === film.title.toLocaleLowerCase('tr-TR'));
  if (!dup) favFilms.push({ id: Number.isInteger(film.id) ? film.id : null, title: film.title.slice(0, 120), poster: tmdbPoster(film.poster) ? film.poster : '' });
  favSearch.value = '';
  closeFavResults();
  renderFavs();
  favSearch.focus();
}
function closeFavResults() { favResults.hidden = true; favResults.replaceChildren(); }
let favTimer = null;
let favSeq = 0;
let favLast = [];
async function searchFavs(q) {
  const seq = ++favSeq;
  try {
    const r = await fetch(`/api/search-movie?q=${encodeURIComponent(q)}`);
    const data = await r.json();
    if (seq !== favSeq) return;
    favLast = Array.isArray(data.movies) ? data.movies : [];
    favResults.replaceChildren();
    if (!r.ok && !favLast.length) {
      favResults.append(Object.assign(document.createElement('div'), { className: 'fav-note', textContent: 'Arama şu an çalışmıyor. Film adını yazıp Enter ile ekleyebilirsin.' }));
    } else if (!favLast.length) {
      favResults.append(Object.assign(document.createElement('div'), { className: 'fav-note', textContent: 'Sonuç bulunamadı. Enter ile yazdığın adı ekleyebilirsin.' }));
    }
    favLast.forEach(m => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'fav-option';
      opt.setAttribute('role', 'option');
      const label = document.createElement('span');
      const t = document.createElement('strong');
      t.textContent = m.title;
      const y = document.createElement('small');
      y.textContent = m.year || '';
      label.append(t, y);
      opt.append(posterThumb(m), label);
      opt.onclick = () => addFav(m);
      favResults.append(opt);
    });
    favResults.hidden = false;
  } catch {
    if (seq === favSeq) closeFavResults();
  }
}
favSearch.addEventListener('input', () => {
  clearTimeout(favTimer);
  const q = favSearch.value.trim();
  if (q.length < 2) { favSeq++; closeFavResults(); return; }
  favTimer = setTimeout(() => searchFavs(q), 300);
});
favSearch.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeFavResults(); return; }
  if (e.key !== 'Enter') return;
  e.preventDefault(); // profil formunu göndermesin
  const q = favSearch.value.trim();
  if (!q) return;
  const exact = favLast.find(m => m.title.toLocaleLowerCase('tr-TR') === q.toLocaleLowerCase('tr-TR'));
  addFav(exact || (favResults.hidden ? null : favLast[0]) || { id: null, title: q, poster: '' });
});
document.addEventListener('click', e => { if (!favResults.hidden && !e.target.closest('.fav-search')) closeFavResults(); });

function profileNotice(message, type = '') {
  profileMessage.textContent = message;
  profileMessage.className = 'auth-message' + (type ? ' ' + type : '');
}
function openProfile() {
  if (!auth.currentUser) { setMode('login'); openAuth(); return; }
  profileModal.classList.add('show');
  loadMyReviews();
  loadInviteCard();
}
function closeProfile() { profileModal.classList.remove('show'); }
function splitCsv(value) {
  return value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 20);
}
function setProfilePreview(name, photoURL) {
  document.getElementById('profileNamePreview').textContent = name || 'FIYOMO Üyesi';
  const preview = document.getElementById('profilePhotoPreview');
  if (photoURL && cssImageUrl(photoURL)) {
    const img = document.createElement('img');
    img.src = photoURL;
    img.alt = 'Profil fotoğrafı';
    preview.replaceChildren(img);
  }
  else preview.textContent = (name || 'F').trim().slice(0, 1).toLocaleUpperCase('tr-TR');
  const has = !!(photoURL && cssImageUrl(photoURL));
  const label = document.getElementById('photoUploadLabel');
  if (label) label.textContent = has ? 'Fotoğrafı değiştir' : 'Fotoğraf yükle';
  const remove = document.getElementById('photoRemove');
  if (remove) remove.hidden = !has;
}
function fillProfileForm(data, user) {
  profileFields.name.value = data.displayName || user.displayName || '';
  profileFields.age.value = data.age || '';
  profileFields.city.value = data.city || 'İstanbul';
  profileFields.district.value = data.district || '';
  profileFields.gender.value = data.gender || '';
  profileFields.languages.value = (data.languages || []).join(', ');
  profileFields.bio.value = data.bio || '';
  profileFields.genres.value = (data.favoriteGenres || []).join(', ');
  favFilms = normalizeFavs(data);
  favSearch.value = '';
  closeFavResults();
  renderFavs();
  setProfilePreview(profileFields.name.value || user.email, myPhoto(user));
}
async function loadOrCreateProfile(user) {
  const profileRef = doc(db, 'users', user.uid);
  const publicProfileRef = doc(db, 'publicProfiles', user.uid);
  const [snap, publicSnap] = await Promise.all([getDoc(profileRef), getDoc(publicProfileRef)]);
  if (snap.exists() || publicSnap.exists()) {
    // Eski üye davet veya kaynak bağlantısıyla geldiyse kayıt oluşturulmaz.
    try { localStorage.removeItem(REF_KEY); localStorage.removeItem(SRC_KEY); } catch {}
    currentProfile = { ...(snap.exists() ? snap.data() : {}), ...(publicSnap.exists() ? publicSnap.data() : {}) };
    fillProfileForm(currentProfile, user);
    return;
  }
  const initialProfile = {
    uid: user.uid,
    displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'FIYOMO Üyesi'),
    email: user.email || '',
    photoURL: user.photoURL || '',
    age: null,
    gender: '',
    city: 'İstanbul',
    district: '',
    bio: '',
    languages: [],
    favoriteGenres: [],
    favoriteMovies: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  const publicProfile = {
    uid: user.uid,
    displayName: initialProfile.displayName,
    photoURL: initialProfile.photoURL,
    age: null,
    gender: '',
    city: 'İstanbul',
    district: '',
    bio: '',
    languages: [],
    favoriteGenres: [],
    favoriteMovies: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  await Promise.all([
    setDoc(profileRef, { uid: user.uid, email: user.email || '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }),
    setDoc(publicProfileRef, publicProfile, { merge: true })
  ]);
  recordReferral(user);
  recordSource(user);
  currentProfile = { ...initialProfile, ...publicProfile };
  fillProfileForm(initialProfile, user);
  // First-time users are invited to complete their profile.
  profileModal.classList.add('show');
  profileNotice('Hoş geldin! Başlamak için profilini tamamla.', 'success');
}

accountBtn.addEventListener('click', () => {
  if (auth.currentUser) {
    document.querySelector('.auth-tabs').classList.remove('auth-hidden');
    googleButton.classList.remove('auth-hidden');
    document.querySelector('.auth-divider').classList.remove('auth-hidden');
    authForm.classList.remove('auth-hidden');
    signOutButton.classList.add('auth-hidden');
    openProfile();
  } else {
    document.querySelector('.auth-tabs').classList.remove('auth-hidden');
    googleButton.classList.remove('auth-hidden');
    document.querySelector('.auth-divider').classList.remove('auth-hidden');
    authForm.classList.remove('auth-hidden');
    signOutButton.classList.add('auth-hidden');
    setMode('login');
    openAuth();
  }
});
document.getElementById('closeProfile').addEventListener('click', closeProfile);
profileModal.addEventListener('click', event => { if (event.target === profileModal) closeProfile(); });

profileForm.addEventListener('submit', async event => {
  event.preventDefault();
  const user = auth.currentUser;
  if (!user) { profileNotice('Profilini kaydetmek için lütfen tekrar giriş yap.', 'error'); return; }
  const displayName = profileFields.name.value.trim();
  const ageRaw = profileFields.age.value.trim();
  const age = ageRaw ? Number(ageRaw) : null;
  if (!displayName) { profileNotice('Lütfen bir görünen ad gir.', 'error'); return; }
  if (age !== null && (!Number.isInteger(age) || age < 18 || age > 99)) {
    profileNotice('FIYOMO yetişkinler içindir. Lütfen 18 ile 99 arasında bir yaş gir.', 'error'); return;
  }
  const saveButton = document.getElementById('saveProfile');
  saveButton.disabled = true;
  profileNotice('Profilin kaydediliyor…');
  const profileData = {
    uid: user.uid,
    displayName,
    email: user.email || '',
    photoURL: myPhoto(user),
    age,
    gender: profileFields.gender.value,
    city: profileFields.city.value.trim() || 'İstanbul',
    district: profileFields.district.value.trim(),
    languages: splitCsv(profileFields.languages.value),
    bio: profileFields.bio.value.trim(),
    favoriteGenres: splitCsv(profileFields.genres.value),
    updatedAt: serverTimestamp()
  };
  const favoriteFilms = favFilms.map(f => ({ id: f.id, title: f.title, poster: f.poster }));
  const favoriteMovies = favFilms.map(f => f.title);
  try {
    const privateData = { uid: user.uid, email: user.email || '', updatedAt: serverTimestamp() };
    const publicData = {
      uid: user.uid,
      displayName,
      photoURL: myPhoto(user),
      age,
      gender: profileFields.gender.value,
      city: profileFields.city.value.trim() || 'İstanbul',
      district: profileFields.district.value.trim(),
      languages: splitCsv(profileFields.languages.value),
      bio: profileFields.bio.value.trim(),
      favoriteGenres: splitCsv(profileFields.genres.value),
      favoriteMovies,
      favoriteFilms,
      updatedAt: serverTimestamp()
    };
    await Promise.all([
      setDoc(doc(db, 'users', user.uid), privateData, { merge: true }),
      setDoc(doc(db, 'publicProfiles', user.uid), publicData, { merge: true })
    ]);
    if (user.displayName !== displayName) await updateProfile(user, { displayName });
    currentProfile = { ...privateData, ...publicData };
    showSignedInUser({ ...user, displayName });
    setProfilePreview(displayName, myPhoto(user));
    profileNotice('Profilin kaydedildi.', 'success');
    window.showFiyomoToast?.('Profil kaydedildi.');
    setTimeout(closeProfile, 850);
  } catch (error) {
    console.error('FIYOMO profile save failed:', error);
    profileNotice('Profil kaydedilemedi. Lütfen tekrar dene.', 'error');
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById('profileSignOut').addEventListener('click', async () => {
  try { await signOutUser(); closeProfile(); window.showFiyomoToast?.('Çıkış yaptın.'); }
  catch (error) { profileNotice(friendlyError(error), 'error'); }
});

window.addEventListener('fiyomoAuthRequired', () => { setMode('login'); openAuth(); });
document.getElementById('closeAuth').addEventListener('click', closeAuth);
authModal.addEventListener('click', event => { if (event.target === authModal) closeAuth(); });
document.getElementById('loginTab').addEventListener('click', () => setMode('login'));
document.getElementById('signupTab').addEventListener('click', () => setMode('signup'));

googleButton.addEventListener('click', async () => {
  googleButton.disabled = true;
  setMessage('Google\'a bağlanılıyor…');
  try {
    await signInWithPopup(auth, googleProvider);
    closeAuth();
    setMessage('');
    document.querySelector('.auth-tabs').classList.remove('auth-hidden');
    googleButton.classList.remove('auth-hidden');
    document.querySelector('.auth-divider').classList.remove('auth-hidden');
    authForm.classList.remove('auth-hidden');
    signOutButton.classList.add('auth-hidden');
    window.showFiyomoToast?.('FIYOMO\'ya hoş geldin! Giriş yaptın.');
  } catch (error) {
    // Tarayıcı açılır pencereyi engellerse tam sayfa yönlendirmeyle tekrar dene.
    if (error.code === 'auth/popup-blocked') {
      setMessage('Google girişi açılıyor…');
      try {
        await signInWithRedirect(auth, googleProvider);
        return;
      } catch (redirectError) {
        setMessage(friendlyError(redirectError), 'error');
      }
    } else {
      setMessage(friendlyError(error), 'error');
    }
  } finally {
    googleButton.disabled = false;
  }
});

getRedirectResult(auth).then(result => {
  if (result && result.user) {
    closeAuth();
    window.showFiyomoToast?.('FIYOMO\'ya hoş geldin! Giriş yaptın.');
  }
}).catch(error => {
  console.error('FIYOMO Google redirect sign-in failed:', error);
  setMessage(friendlyError(error), 'error');
});

// ───────── E-posta yazımı: alan adı önerileri ve yazım hatası düzeltmesi ─────────
// "@" yazınca sık kullanılan alan adları tek dokunuşla eklenir; "gmai.com" gibi bir yazım
// hatasında "gmail.com mu demek istedin?" sorulur (kayıtta ilk denemede durdurur).
const emailSuggest = document.getElementById('emailSuggest');
const emailFix = document.getElementById('emailFix');
const MAIL_DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'yahoo.com',
  'yandex.com', 'hotmail.com.tr', 'outlook.com.tr', 'live.com', 'yandex.com.tr', 'msn.com', 'me.com', 'protonmail.com'];
// Gerçek ama popüler adlara çok benzeyen alan adları: bunlar için düzeltme önerilmez.
const MAIL_OK = new Set([...MAIL_DOMAINS, 'mail.com', 'ymail.com', 'gmx.com', 'gmx.de', 'aol.com', 'proton.me',
  'yandex.ru', 'hotmail.co.uk', 'yahoo.com.tr', 'mynet.com', 'windowslive.com', 'email.com']);
const MAIL_MAIN = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'yandex.com', 'live.com'];
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// Yazım hatası varsa doğru alan adını döndürür (ör. gmai.com → gmail.com, gmail → gmail.com).
function domainTypoFix(domain) {
  const dom = String(domain || '').toLowerCase().replace(/[.,]+$/, '');
  if (!dom || MAIL_OK.has(dom)) return null;
  let best = null, bestD = 99;
  for (const m of MAIL_MAIN) {
    const name = m.split('.')[0];
    const d = Math.min(editDistance(dom, m), dom.includes('.') ? 99 : editDistance(dom, name));
    if (d < bestD) { best = m; bestD = d; }
  }
  return bestD <= (best === 'live.com' ? 1 : 2) ? best : null;
}
function splitEmail(v) {
  const i = v.lastIndexOf('@');
  return i < 0 ? null : { local: v.slice(0, i), domain: v.slice(i + 1) };
}
function setEmail(value) {
  authEmail.value = value;
  renderEmailHelp();
  authEmail.focus();
}
let emailFixShownFor = '';
function renderEmailHelp({ onBlur = false } = {}) {
  const v = authEmail.value.trim();
  const parts = splitEmail(v);
  // Alan adı önerileri: "@" yazıldı ve alan adı henüz tamamlanmadı.
  emailSuggest.replaceChildren();
  const typed = parts?.domain.toLowerCase() || '';
  const options = parts && parts.local && !onBlur && !MAIL_DOMAINS.includes(typed)
    ? MAIL_DOMAINS.filter(d => d.startsWith(typed)).slice(0, 5) : [];
  options.forEach(d => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '@' + d;
    // mousedown: input odağını kaybetmeden önce yakala (mobilde de çalışır)
    b.addEventListener('pointerdown', e => { e.preventDefault(); setEmail(`${parts.local}@${d}`); });
    emailSuggest.append(b);
  });
  emailSuggest.hidden = !options.length;
  // Yazım hatası: alan adı yazılıp alandan çıkıldığında (veya kayıt denendiğinde) göster.
  const fix = parts && parts.local && (onBlur || emailFix.dataset.open) ? domainTypoFix(parts.domain) : null;
  emailFix.replaceChildren();
  emailFix.hidden = !fix;
  delete emailFix.dataset.open;
  if (fix) {
    const fixed = `${parts.local}@${fix}`;
    emailFix.dataset.open = '1';
    emailFix.append(document.createTextNode('Bunu mu demek istedin: '));
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = fixed;
    b.addEventListener('pointerdown', e => { e.preventDefault(); emailFixShownFor = ''; setEmail(fixed); });
    emailFix.append(b, document.createTextNode(' ?'));
  }
  return fix;
}
// ───────── Şifremi unuttum ─────────
// Firebase'in hazır sıfırlama e-postası (Türkçe). Hesabın olup olmadığı söylenmez (e-posta taraması önlenir).
let resetLastSent = 0;
document.getElementById('forgotPassword').addEventListener('click', async e => {
  const b = e.currentTarget;
  const email = authEmail.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setMessage('Önce e-posta adresini yaz, sonra "Şifremi unuttum"a bas.', 'error');
    authEmail.focus();
    return;
  }
  const fix = domainTypoFix(splitEmail(email)?.domain);
  if (fix) { renderEmailHelp({ onBlur: true }); setMessage('E-posta adresini kontrol et.', 'error'); return; }
  const wait = resetLastSent + 60000 - Date.now();
  if (wait > 0) { setMessage(`Yeni bağlantı için ${Math.ceil(wait / 1000)} saniye bekle.`, 'error'); return; }
  b.disabled = true;
  setMessage('Gönderiliyor…');
  try {
    try { await sendPasswordResetEmail(auth, email, { url: `${location.origin}/app/` }); }
    catch (error) {
      if (error?.code !== 'auth/unauthorized-continue-uri' && error?.code !== 'auth/invalid-continue-uri') throw error;
      await sendPasswordResetEmail(auth, email);
    }
    resetLastSent = Date.now();
    setMessage(`Bu adresle bir hesap varsa şifre sıfırlama bağlantısını ${email} adresine gönderdik. Gelen kutunu ve Spam klasörünü kontrol et. Google ile kaydolduysan "Google ile devam et"i kullan.`, 'success');
  } catch (error) {
    console.warn('Password reset failed:', error?.code || error);
    if (error?.code === 'auth/user-not-found') {
      // E-posta taraması koruması kapalıysa bile hesabın varlığını belli etme.
      resetLastSent = Date.now();
      setMessage(`Bu adresle bir hesap varsa şifre sıfırlama bağlantısını ${email} adresine gönderdik. Gelen kutunu ve Spam klasörünü kontrol et.`, 'success');
    } else {
      setMessage(error?.code === 'auth/too-many-requests' ? 'Çok sık deneme yapıldı. Birkaç dakika sonra tekrar dene.' : friendlyError(error), 'error');
    }
  } finally {
    b.disabled = false;
  }
});

authEmail.addEventListener('input', () => renderEmailHelp());
authEmail.addEventListener('blur', () => renderEmailHelp({ onBlur: true }));
authEmail.addEventListener('focus', () => renderEmailHelp());

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (authMode === 'signup' && !document.getElementById('authConsent').checked) {
    setMessage('Devam etmek için 18 yaşından büyük olduğunu ve koşulları kabul ettiğini onaylamalısın.', 'error');
    return;
  }
  // Kayıtta yazım hatası olası alan adı: ilk denemede dur ve sor; ikinci denemede kişinin yazdığıyla devam et.
  if (authMode === 'signup') {
    const v = authEmail.value.trim();
    if (renderEmailHelp({ onBlur: true }) && emailFixShownFor !== v) {
      emailFixShownFor = v;
      setMessage('E-posta adresini kontrol et: doğrulama bağlantısı bu adrese gidecek.', 'error');
      return;
    }
  }
  authSubmit.disabled = true;
  setMessage(authMode === 'signup' ? 'Hesabın oluşturuluyor…' : 'Giriş yapılıyor…');
  try {
    if (authMode === 'signup') {
      const credential = await createUserWithEmailAndPassword(auth, authEmail.value.trim(), authPassword.value);
      const displayName = authName.value.trim();
      if (displayName) await updateProfile(credential.user, { displayName });
      await sendVerification(credential.user);
    } else {
      await signInWithEmailAndPassword(auth, authEmail.value.trim(), authPassword.value);
    }
    closeAuth();
    authForm.reset();
    if (needsVerify()) openVerify();
    else window.showFiyomoToast?.('Tekrar hoş geldin!');
  } catch (error) { setMessage(friendlyError(error), 'error'); }
  finally { authSubmit.disabled = false; }
});

signOutButton.addEventListener('click', async () => {
  try {
    await signOutUser();
    closeAuth();
    document.querySelector('.auth-tabs').classList.remove('auth-hidden');
    googleButton.classList.remove('auth-hidden');
    document.querySelector('.auth-divider').classList.remove('auth-hidden');
    authForm.classList.remove('auth-hidden');
    signOutButton.classList.add('auth-hidden');
    window.showFiyomoToast?.('Çıkış yaptın.');
  } catch (error) { setMessage(friendlyError(error), 'error'); }
});

// ───────── E-posta doğrulaması ─────────
// E-postayla kaydolan kişiye doğrulama bağlantısı gider. Doğrulayana kadar planları görebilir ama
// plan açamaz, ilgi gönderemez, mesaj/yorum yazamaz (Firestore kuralları: verified()).
// Google ile girenler zaten doğrulanmıştır.
const verifyModal = document.getElementById('verifyModal');
const verifyBanner = document.getElementById('verifyBanner');
const verifyResendBtn = document.getElementById('verifyResend');
const VERIFY_COOLDOWN = 60000;      // "Tekrar gönder" en sık bu aralıkla
const VERIFY_AUTO_RESEND = 600000;  // pencere açılınca son 10 dakikada gönderilmediyse otomatik gönder
let verifyTimer = null;
function needsVerify(user = auth.currentUser) { return !!user && !user.emailVerified; }
const verifySentKey = () => `fiyomoVerifySent:${auth.currentUser?.uid || ''}`;
function verifyLastSent() { try { return Number(localStorage.getItem(verifySentKey())) || 0; } catch { return 0; } }
function verifyCooldownLeft() { return Math.max(0, verifyLastSent() + VERIFY_COOLDOWN - Date.now()); }
function verifyMsg(text, type = '') {
  const el = document.getElementById('verifyMessage');
  el.textContent = text;
  el.className = 'auth-message' + (type ? ' ' + type : '');
}
function paintResend() {
  const left = verifyCooldownLeft();
  const secs = Math.ceil(left / 1000);
  verifyResendBtn.disabled = left > 0;
  verifyResendBtn.textContent = left > 0 ? `Tekrar gönder (${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')})` : 'Tekrar gönder';
  if (left <= 0 && verifyTimer) { clearInterval(verifyTimer); verifyTimer = null; }
}
function startResendTimer() {
  paintResend();
  if (!verifyTimer && verifyCooldownLeft() > 0) verifyTimer = setInterval(paintResend, 1000);
}
async function sendVerification(user = auth.currentUser) {
  if (!user || user.emailVerified || verifyCooldownLeft() > 0) return false;
  const mark = v => { try { localStorage.setItem(`fiyomoVerifySent:${user.uid}`, String(v)); } catch {} };
  mark(Date.now());
  try {
    // Bağlantıya tıklayınca "Devam" ile uygulamaya döner ve doğrulama kendiliğinden fark edilir.
    try { await sendEmailVerification(user, { url: `${location.origin}/app/?dogrulandi=1` }); }
    catch (error) {
      if (error?.code !== 'auth/unauthorized-continue-uri' && error?.code !== 'auth/invalid-continue-uri') throw error;
      await sendEmailVerification(user);
    }
    return true;
  } catch (error) {
    console.warn('Verification email failed:', error?.code || error);
    if (error?.code !== 'auth/too-many-requests') mark(0);
    verifyMsg(error?.code === 'auth/too-many-requests'
      ? 'Çok sık deneme yapıldı. Birkaç dakika sonra tekrar dene.'
      : 'Doğrulama e-postası gönderilemedi. Lütfen tekrar dene.', 'error');
    return false;
  }
}
function openVerify() {
  const user = auth.currentUser;
  if (!needsVerify(user)) return;
  document.getElementById('verifyEmail').textContent = user.email || 'e-posta adresine';
  verifyMsg('');
  verifyModal.classList.add('show');
  if (Date.now() - verifyLastSent() > VERIFY_AUTO_RESEND) sendVerification(user).then(startResendTimer);
  startResendTimer();
}
function closeVerify() {
  verifyModal.classList.remove('show');
  if (verifyTimer) { clearInterval(verifyTimer); verifyTimer = null; }
}
function updateVerifyUi() {
  if (verifyBanner) verifyBanner.hidden = !needsVerify();
}
// Doğrulanmamışsa pencereyi açar ve false döner; işlem yapmadan önce çağrılır.
function requireVerified() {
  if (!needsVerify()) return true;
  openVerify();
  return false;
}
let verifyChecking = false;
async function checkVerified(silent = false) {
  const user = auth.currentUser;
  if (!user || verifyChecking) return false;
  verifyChecking = true;
  try {
    await reload(user);
    if (!auth.currentUser?.emailVerified) {
      if (!silent) verifyMsg('Henüz doğrulanmamış görünüyor. E-postadaki bağlantıya tıkladıktan sonra tekrar dene.', 'error');
      return false;
    }
    await auth.currentUser.getIdToken(true); // Firestore kuralları yeni (doğrulanmış) belirteci görsün
    closeVerify();
    updateVerifyUi();
    window.showFiyomoToast?.('E-postan doğrulandı. Artık plan açabilir ve eşleşebilirsin.');
    return true;
  } catch (error) {
    console.warn('Verification check failed:', error?.code || error);
    if (!silent) verifyMsg('Bağlantı kurulamadı. Lütfen tekrar dene.', 'error');
    return false;
  } finally {
    verifyChecking = false;
  }
}
document.getElementById('verifyCheck').addEventListener('click', async e => {
  const b = e.currentTarget;
  b.disabled = true;
  verifyMsg('Kontrol ediliyor…');
  await checkVerified(false);
  b.disabled = false;
});
verifyResendBtn.addEventListener('click', async () => {
  verifyMsg('Gönderiliyor…');
  if (await sendVerification()) verifyMsg('Yeni bağlantı gönderildi. Gelen kutunu ve Spam klasörünü kontrol et.', 'success');
  startResendTimer();
});
document.getElementById('verifySignOut').addEventListener('click', async e => {
  e.preventDefault();
  closeVerify();
  try { await signOutUser(); } catch {}
  setMode('signup');
  openAuth();
});
document.getElementById('closeVerify').addEventListener('click', closeVerify);
verifyModal.addEventListener('click', e => { if (e.target === verifyModal) closeVerify(); });
document.getElementById('verifyBannerBtn')?.addEventListener('click', openVerify);
// Kişi e-postadaki bağlantıya tıklayıp sekmeye dönünce sessizce kontrol et.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && needsVerify()) checkVerified(true);
});
// "Plan oluştur" penceresi açılmadan önce (form boşuna doldurulmasın).
document.getElementById('openModal')?.addEventListener('click', e => {
  if (needsVerify()) { e.preventDefault(); e.stopImmediatePropagation(); openVerify(); }
}, true);
const cameFromVerifyLink = new URLSearchParams(location.search).has('dogrulandi');


// Ortak film planları: giriş yapmış herkes aynı Firestore akışını okur.
let stopInvitesListener = null;
let liveInvites = [];
const matchesModal = document.getElementById('matchesModal');
const matchesContent = document.getElementById('matchesContent');

function inviteTypeLabel(kind) {
  return ({ tickets: 'İki bilet', popcorn: 'Patlamış mısır', looking: 'Film arkadaşı', spontaneous: 'Spontane' })[kind] || 'Film planı';
}
function defaultInviteMessage(kind) {
  return kind === 'popcorn' ? 'Paylaşacak patlamış mısırım var. Gelmek ister misin?'
    : kind === 'tickets' ? 'İki biletim var. Benimle gelmek ister misin?'
    : 'İyi bir filmi birlikte izleyecek birini arıyorum.';
}
function initials(name) {
  return String(name || 'F').trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toLocaleUpperCase('tr-TR');
}
function emptyState(text) {
  const el = document.createElement('div');
  el.className = 'empty-state';
  el.textContent = text;
  return el;
}
function isUpcoming(item) {
  return item.status === 'open' && item.when && new Date(item.when).getTime() > Date.now() - 60 * 60 * 1000;
}
// Haritadaki sinema baloncuğu, o sinemadaki açık plan sayısını buradan okur.
window.fiyomoOpenInvitesAt = cinemaName => liveInvites.filter(item => isUpcoming(item) && item.cinema === cinemaName).length;

// Kullanıcının bu plana ilgisi: yalnızca 'pending' veya 'accepted' aktif sayılır.
function interestState(item) {
  const s = item.myInterest?.status;
  return s === 'pending' || s === 'accepted' ? s : null;
}

function renderSharedInvites() {
  dateCards.replaceChildren();
  const user = auth.currentUser;
  const visible = liveInvites.filter(isUpcoming);
  visible.sort((a,b) => new Date(a.when) - new Date(b.when));
  visible.forEach(item => {
    const own = !!user && item.ownerUid === user.uid;
    const card = document.createElement('article');
    card.className = 'datecard' + (item.id === highlightPlanId ? ' shared-focus' : '');
    card.dataset.id = item.id;
    card.dataset.type = item.kind === 'looking' ? 'spontaneous' : item.kind;
    const poster = document.createElement('div');
    poster.className = 'poster';
    // Afiş yalnızca TMDB görsel sunucusundan kabul edilir.
    const posterUrl = typeof item.moviePoster === 'string' && item.moviePoster.startsWith('https://image.tmdb.org/') ? cssImageUrl(item.moviePoster) : '';
    poster.style.backgroundImage = posterUrl
      ? `linear-gradient(0deg,#171525aa,#17152511),${posterUrl}`
      : 'linear-gradient(0deg,#171525aa,#17152522),linear-gradient(135deg,#FF5C5C,#1A1A2E)';
    if (posterUrl) poster.style.backgroundPosition = 'center 20%';
    const when = new Date(item.when);
    const today = when.toDateString() === new Date().toDateString();
    card.dataset.tonight = today ? '1' : '0';
    const time = document.createElement('span');
    time.className = 'posterlabel';
    const dayLabel = today ? (when.getHours() >= 17 ? 'BU AKŞAM' : 'BUGÜN') : when.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }).toLocaleUpperCase('tr-TR');
    time.textContent = `${dayLabel} · ${when.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    poster.append(time);

    const details = document.createElement('div');
    details.className = 'details';
    const meta = document.createElement('div');
    meta.className = 'meta';
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = inviteTypeLabel(item.kind);
    const cinemaMeta = document.createElement('span');
    cinemaMeta.className = 'distance';
    cinemaMeta.textContent = (item.city || 'İstanbul').replace(/^Istanbul$/, 'İstanbul');
    meta.append(tag, cinemaMeta);

    const title = document.createElement('h3');
    title.textContent = item.movie || 'Film planı';
    const sub = document.createElement('p');
    sub.className = 'sub';
    sub.textContent = item.cinema || 'Sinema belli değil';
    const inviteText = document.createElement('p');
    inviteText.className = 'invite';
    inviteText.textContent = defaultInviteMessage(item.kind);

    const bottom = document.createElement('div');
    bottom.className = 'cardbottom';
    const host = document.createElement('span');
    host.className = 'host';
    const avatar = document.createElement('i');
    avatar.className = 'miniavatar';
    avatar.textContent = initials(item.authorName);
    const authorPhoto = cssImageUrl(item.authorPhoto || '');
    if (authorPhoto) {
      avatar.style.backgroundImage = authorPhoto;
      avatar.style.backgroundSize = 'cover';
      avatar.textContent = '';
    }
    const hostName = document.createElement('span');
    hostName.textContent = own ? 'Senin planın' : (item.authorName || 'FIYOMO Üyesi');
    host.append(avatar, hostName);

    const actions = document.createElement('div');
    actions.className = 'shared-date-actions';
    const interestCount = document.createElement('span');
    interestCount.className = 'interest-count';
    interestCount.textContent = `${item.interestCount || 0} ilgilenen`;
    actions.append(interestCount);
    const action = document.createElement('button');
    action.className = 'join';
    action.type = 'button';
    if (own) {
      action.textContent = 'İlgilenenleri gör';
      action.onclick = () => openInviteInterests(item);
    } else {
      const state = interestState(item);
      action.textContent = state === 'accepted' ? 'Eşleştiniz ✓' : state === 'pending' ? 'İlgileniyorsun ✓' : 'İlgileniyorum';
      action.disabled = state === 'accepted';
      if (state === 'pending') {
        action.classList.add('is-interested');
        action.title = 'İlgini geri çekmek için tıkla';
      }
      action.onclick = () => toggleInviteInterest(item, action);
    }
    actions.append(action);
    bottom.append(host, actions);
    details.append(meta, title, sub, inviteText, bottom);
    if (own) {
      const share = document.createElement('button');
      share.type = 'button';
      share.className = 'poster-share';
      share.textContent = 'Paylaş';
      share.title = 'Planını Instagram veya WhatsApp\'ta paylaş';
      share.onclick = () => openShare(item);
      poster.append(share);
    }
    card.append(poster, details);
    dateCards.append(card);
  });
  focusSharedPlan();
  document.getElementById('inviteCount').textContent = `${visible.length} açık plan`;
  if (!visible.length) {
    dateCards.append(emptyState(user ? 'Henüz açık plan yok. İlk planı sen oluştur!' : 'Topluluğun film planlarını görmek için giriş yap.'));
  }
  window.fiyomoApplyDateFilter?.();
  if (typeof refreshSwipeDeck === 'function') refreshSwipeDeck();
  try { updateConnCounts(); } catch { /* henüz hazır değil */ }
}

async function loadMyInterest(invite) {
  const user = auth.currentUser;
  if (!user || invite.ownerUid === user.uid) return null;
  try {
    const snap = await getDoc(doc(db,'movieDates',invite.id,'interests',user.uid));
    return snap.exists() ? snap.data() : null;
  } catch (e) { console.warn('Could not load invite interest', e); return null; }
}

// İlgi sayısı: kurallar gereği plan belgesini yalnızca sahibi güncelleyebilir.
// Bu yüzden sahibi uygulamayı açtığında bekleyen ilgiler sayılır ve
// plan belgesindeki interestCount gerekirse düzeltilir.
async function syncOwnInterestCount(invite) {
  const user = auth.currentUser;
  if (!user || invite.ownerUid !== user.uid || !isUpcoming(invite)) return;
  try {
    const snap = await getDocs(collection(db,'movieDates',invite.id,'interests'));
    const pending = snap.docs.filter(d => d.data().status === 'pending').length;
    if (pending !== (invite.interestCount || 0)) {
      await updateDoc(doc(db,'movieDates',invite.id), { interestCount: pending });
    }
  } catch (e) { console.warn('Could not sync interest count', e); }
}

async function refreshInviteInterestStates() {
  const user = auth.currentUser;
  if (!user) return;
  const snapshot = liveInvites;
  const enriched = await Promise.all(snapshot.map(async item => ({...item, myInterest: await loadMyInterest(item)})));
  // Daha yeni bir akış geldiyse eski sonucu yazma.
  if (auth.currentUser?.uid === user.uid && liveInvites === snapshot) {
    liveInvites = enriched;
    renderSharedInvites();
  }
  snapshot.forEach(item => syncOwnInterestCount(item));
}

// İlgi kaydı ve plan üzerindeki sayaç aynı toplu yazmada değişir (Faz 2b kuralı buna izin verir).
// Kurallar henüz yayınlanmamışsa toplu yazma reddedilir; o zaman yalnızca ilgi kaydı yazılır
// ve sayaç, plan sahibi uygulamayı açtığında düzeltilir.
async function writeInterestWithCounter(interestRef, inviteId, delta, addToBatch, fallback) {
  try {
    const batch = writeBatch(db);
    addToBatch(batch);
    batch.update(doc(db,'movieDates',inviteId), { interestCount: increment(delta) });
    await batch.commit();
  } catch (error) {
    if (error?.code !== 'permission-denied') throw error;
    await fallback();
  }
}

// mode 'like': yalnızca ilgi gönderir (kaydırmalı keşif); mevcut ilgiyi asla geri çekmez.
async function toggleInviteInterest(item, button, mode = 'toggle') {
  const user = auth.currentUser;
  if (!user) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (item.ownerUid === user.uid) { showToast('Bu senin kendi planın.'); return; }
  if (!requireVerified()) return;
  const interestRef = doc(db,'movieDates',item.id,'interests',user.uid);
  if (button) button.disabled = true;
  try {
    const existing = await getDoc(interestRef);
    const status = existing.exists() ? existing.data().status : null;
    if (status === 'accepted') {
      item.myInterest = existing.data();
      showToast('Bu planla zaten eşleştiniz.');
    } else if (status === 'pending' && mode === 'like') {
      item.myInterest = existing.data();
      showToast('Bu plana zaten ilgi göndermiştin.');
    } else if (status === 'pending') {
      const change = {status:'withdrawn',updatedAt:serverTimestamp()};
      await writeInterestWithCounter(interestRef, item.id, -1, b => b.update(interestRef, change), () => updateDoc(interestRef, change));
      item.myInterest = { ...existing.data(), status: 'withdrawn' };
      item.interestCount = Math.max(0, (item.interestCount || 0) - 1);
      showToast('İlgini geri çektin.');
    } else {
      const profile = currentProfile || {};
      const data = {
        userUid:user.uid,
        displayName:(profile.displayName || user.displayName || user.email?.split('@')[0] || 'FIYOMO Üyesi').slice(0, 80),
        photoURL:myPhoto(user),
        status:'pending',
        createdAt:serverTimestamp(),
        updatedAt:serverTimestamp()
      };
      await writeInterestWithCounter(interestRef, item.id, +1, b => b.set(interestRef, data), () => setDoc(interestRef, data));
      item.myInterest = { status: 'pending' };
      item.interestCount = (item.interestCount || 0) + 1;
      showToast('İlgin plan sahibine iletildi!');
      notifyEvent('interest', { inviteId: item.id });
      maybeOfferNotifications();
    }
  } catch(error) {
    console.error('Invite interest error:',error);
    showToast('İşlem yapılamadı. Lütfen tekrar dene.');
  } finally {
    // Kartı hemen güncelle; plan belgesi değişmediği için akış kendiliğinden yenilenmez.
    liveInvites = liveInvites.map(x => x.id === item.id ? { ...x, myInterest: item.myInterest, interestCount: item.interestCount } : x);
    renderSharedInvites();
  }
}

// ───────── Kaydırmalı keşif (Faz 1) ─────────
const swipeModal = document.getElementById('swipeModal');
const swipeDeck = document.getElementById('swipeDeck');
const swipeControls = document.getElementById('swipeControls');
const swipeUndoBtn = document.getElementById('swipeUndo');
const SWIPE_THRESHOLD = 100;
const profileCache = new Map(); // uid → Promise<publicProfile|null>
const swipeActed = new Set();   // bu oturumda beğenilen planlar (ilgi yazılırken tekrar gelmesin)
let swipeDragging = false;
let swipeBusy = false;
let lastSkipped = null;

function getPublicProfile(uid) {
  if (!profileCache.has(uid)) {
    profileCache.set(uid, getDoc(doc(db, 'publicProfiles', uid))
      .then(s => s.exists() ? s.data() : null)
      .catch(() => null));
  }
  return profileCache.get(uid);
}
const skipKey = () => `fiyomoSkip:${auth.currentUser?.uid || ''}`;
function skippedIds() {
  try { return new Set(JSON.parse(localStorage.getItem(skipKey()) || '[]')); } catch { return new Set(); }
}
function saveSkipped(set) {
  // Yalnızca hâlâ akışta olan planları sakla; liste şişmesin.
  const alive = new Set(liveInvites.map(x => x.id));
  try { localStorage.setItem(skipKey(), JSON.stringify([...set].filter(id => alive.has(id)).slice(-300))); } catch { /* depolama kapalı */ }
}
function swipeCandidates() {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const skipped = skippedIds();
  return liveInvites
    .filter(item => isUpcoming(item) && item.ownerUid !== uid && !interestState(item)
      && !skipped.has(item.id) && !swipeActed.has(item.id))
    .sort((a, b) => new Date(a.when) - new Date(b.when));
}
function whenLabel(whenIso) {
  const when = new Date(whenIso);
  const today = when.toDateString() === new Date().toDateString();
  const day = today ? (when.getHours() >= 17 ? 'Bu akşam' : 'Bugün')
    : when.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'short' });
  return `${day} · ${when.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}

// Çizgi ikonlar (sabit SVG; kullanıcı verisi içermez).
const ICON_PATHS = {
  ticket: '<path d="M3 9a3 3 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a3 3 0 0 0 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z"/><path d="M14 5v2M14 11v2M14 17v2"/>',
  popcorn: '<path d="M6 9h12l-1.5 11h-9z"/><path d="M8.5 9V8a3.5 3.5 0 0 1 7 0v1M10 9l.5 11M14 9l-.5 11"/>',
  people: '<circle cx="8" cy="8" r="3.2"/><circle cx="16.5" cy="8" r="3.2"/><path d="M2.5 20a5.5 5.5 0 0 1 11 0M12.5 15.2A5.5 5.5 0 0 1 22 19.5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  film: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="m3.5 9 1.6-4.2 15.4 1.3L20 9M8.4 5.1 10 9M14 5.6 15.3 9"/>',
  chat: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>'
};
function icon(name, className = 'ico') {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24">${ICON_PATHS[name] || ''}</svg>`;
  return span;
}
function kindIcon(kind) { return ({ tickets: 'ticket', popcorn: 'popcorn', looking: 'people', spontaneous: 'spark' })[kind] || 'film'; }
// Avatar: fotoğraf (yalnızca izinli adresler) ya da baş harfler.
function avatarEl(name, photo, className = 'avatar') {
  const el = document.createElement('span');
  el.className = className;
  const url = cssImageUrl(photo || '');
  if (url) { el.style.backgroundImage = url; el.classList.add('has-photo'); }
  else el.textContent = initials(name);
  return el;
}
function withIcon(name, text, className) {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.append(icon(name), document.createTextNode(text));
  return el;
}
function personMeta(p) {
  return [Number.isInteger(p?.age) ? `${p.age}` : '', p?.district || ''].filter(Boolean).join(' · ');
}

function buildSwipeCard(item) {
  const card = document.createElement('article');
  card.className = 'swipe-card';
  card.dataset.id = item.id;
  const posterUrl = typeof item.moviePoster === 'string' && item.moviePoster.startsWith('https://image.tmdb.org/') ? cssImageUrl(item.moviePoster) : '';
  card.style.backgroundImage = posterUrl
    ? `linear-gradient(180deg,#0000 35%,#14121fee 78%),${posterUrl}`
    : 'linear-gradient(180deg,#0000 30%,#14121fee 80%),linear-gradient(135deg,#FF5C5C,#1A1A2E)';

  const likeStamp = document.createElement('span');
  likeStamp.className = 'swipe-stamp like';
  likeStamp.textContent = 'İLGİLENİYORUM';
  const skipStamp = document.createElement('span');
  skipStamp.className = 'swipe-stamp skip';
  skipStamp.textContent = 'GEÇ';

  const top = document.createElement('div');
  top.className = 'swipe-top';
  top.append(withIcon(kindIcon(item.kind), inviteTypeLabel(item.kind), 'swipe-tag'), withIcon('calendar', whenLabel(item.when), 'swipe-tag time'));

  const body = document.createElement('div');
  body.className = 'swipe-body';
  const title = document.createElement('h3');
  title.textContent = item.movie || 'Film planı';
  const cinema = document.createElement('p');
  cinema.className = 'swipe-cinema';
  cinema.append(withIcon('pin', item.cinema || 'Sinema belli değil'));
  const msg = document.createElement('p');
  msg.className = 'swipe-msg';
  msg.textContent = `“${defaultInviteMessage(item.kind)}”`;

  const host = document.createElement('div');
  host.className = 'swipe-host';
  const avatar = avatarEl(item.authorName, item.authorPhoto, 'avatar swipe-avatar');
  const hostText = document.createElement('div');
  hostText.className = 'swipe-host-text';
  const hostName = document.createElement('strong');
  hostName.textContent = item.authorName || 'FIYOMO Üyesi';
  const hostMeta = document.createElement('small');
  hostText.append(hostName, hostMeta);
  const commonSlot = document.createElement('span');
  commonSlot.className = 'swipe-common';
  const favRow = document.createElement('div');
  favRow.className = 'swipe-favs';
  host.append(avatar, hostText, commonSlot, favRow);
  body.append(title, cinema, msg, host);

  // Favori filmlerinde bu film varsa vurgula.
  const myFavs = normalizeFavs(currentProfile || {});
  if (item.movieId && myFavs.some(f => f.id === item.movieId)) {
    const fav = document.createElement('span');
    fav.className = 'swipe-tag fav';
    fav.append(icon('star'), document.createTextNode('Favorilerinde'));
    top.append(fav);
  }

  // Plan sahibinin profili: yaş, ilçe, favoriler ve ortak favoriler.
  getPublicProfile(item.ownerUid).then(p => {
    if (!p) return;
    if (Number.isInteger(p.age)) hostName.textContent = `${item.authorName || 'FIYOMO Üyesi'}, ${p.age}`;
    if (p.district) hostMeta.replaceChildren(withIcon('pin', p.district));
    const theirs = normalizeFavs(p);
    if (!theirs.length) return;
    const mine = new Set(myFavs.map(filmKey));
    const common = theirs.filter(f => mine.has(filmKey(f)));
    if (common.length) {
      commonSlot.replaceChildren(icon('film'), document.createTextNode(`${common.length} ortak film`));
      commonSlot.title = common.map(f => f.title).join(', ');
      commonSlot.classList.add('on');
    }
    [...common, ...theirs.filter(f => !common.includes(f))].slice(0, 4).forEach(f => {
      const t = posterThumb(f, 'swipe-fav-poster');
      t.title = f.title;
      favRow.append(t);
    });
  });

  card.append(likeStamp, skipStamp, top, body);
  return card;
}

function renderSwipeDeck() {
  swipeDeck.replaceChildren();
  const list = swipeCandidates();
  swipeControls.hidden = !list.length;
  swipeUndoBtn.disabled = !lastSkipped;
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'swipe-empty';
    const emptyIcon = icon('popcorn', 'swipe-empty-icon');
    const h = document.createElement('strong');
    h.textContent = 'Şimdilik bu kadar!';
    const p = document.createElement('p');
    p.textContent = 'Yeni planlar geldikçe burada görünecek. Beklerken kendi planını paylaşabilirsin.';
    const actions = document.createElement('div');
    actions.className = 'match-actions';
    const create = document.createElement('button');
    create.type = 'button';
    create.className = 'match-accept';
    create.textContent = '＋ Plan oluştur';
    create.onclick = () => { closeSwipe(); document.getElementById('openModal').click(); };
    actions.append(create);
    if (skippedIds().size) {
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'match-muted';
      again.textContent = 'Geçtiklerimi tekrar göster';
      again.onclick = () => { try { localStorage.removeItem(skipKey()); } catch { /* yok say */ } lastSkipped = null; renderSwipeDeck(); };
      actions.append(again);
    }
    empty.append(emptyIcon, h, p, actions);
    swipeDeck.append(empty);
    return;
  }
  // En fazla 3 kart üst üste; ilki en üstte.
  list.slice(0, 3).reverse().forEach((item, i, arr) => {
    const card = buildSwipeCard(item);
    const depth = arr.length - 1 - i;
    card.style.setProperty('--depth', depth);
    if (depth === 0) { card.classList.add('top'); enableDrag(card, item); }
    swipeDeck.append(card);
  });
}
function refreshSwipeDeck() {
  if (swipeModal.classList.contains('show') && !swipeDragging && !swipeBusy) renderSwipeDeck();
}

function enableDrag(card, item) {
  let startX = 0, startY = 0, dx = 0, dy = 0, pointerId = null;
  const likeStamp = card.querySelector('.swipe-stamp.like');
  const skipStamp = card.querySelector('.swipe-stamp.skip');
  card.addEventListener('pointerdown', e => {
    if (swipeBusy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pointerId = e.pointerId;
    startX = e.clientX; startY = e.clientY; dx = dy = 0;
    swipeDragging = true;
    card.setPointerCapture(pointerId);
    card.classList.add('dragging');
  });
  card.addEventListener('pointermove', e => {
    if (e.pointerId !== pointerId) return;
    dx = e.clientX - startX; dy = e.clientY - startY;
    card.style.transform = `translate(${dx}px, ${dy * 0.3}px) rotate(${dx / 18}deg)`;
    likeStamp.style.opacity = Math.max(0, Math.min(1, dx / SWIPE_THRESHOLD));
    skipStamp.style.opacity = Math.max(0, Math.min(1, -dx / SWIPE_THRESHOLD));
  });
  const end = e => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    swipeDragging = false;
    card.classList.remove('dragging');
    if (dx > SWIPE_THRESHOLD) decide(item, 'like', card);
    else if (dx < -SWIPE_THRESHOLD) decide(item, 'skip', card);
    else { card.style.transform = ''; likeStamp.style.opacity = 0; skipStamp.style.opacity = 0; }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

async function decide(item, action, card = swipeDeck.querySelector('.swipe-card.top')) {
  if (swipeBusy || !item) return;
  swipeBusy = true;
  if (card) {
    card.classList.add('leaving');
    card.style.transform = `translate(${action === 'like' ? 640 : -640}px, -30px) rotate(${action === 'like' ? 24 : -24}deg)`;
    card.querySelector(`.swipe-stamp.${action}`).style.opacity = 1;
  }
  if (action === 'skip') {
    const set = skippedIds();
    set.add(item.id);
    saveSkipped(set);
    lastSkipped = item.id;
  } else {
    swipeActed.add(item.id);
    lastSkipped = null;
  }
  await new Promise(r => setTimeout(r, 260));
  swipeBusy = false;
  renderSwipeDeck();
  if (action === 'like') {
    const live = liveInvites.find(x => x.id === item.id) || item;
    await toggleInviteInterest(live, null, 'like');
    swipeActed.delete(item.id); // artık ilgi durumu akışta; listede tekrar görünmez
  }
}

function topItem() {
  const id = swipeDeck.querySelector('.swipe-card.top')?.dataset.id;
  return id ? liveInvites.find(x => x.id === id) : null;
}
function openSwipe() {
  if (!auth.currentUser) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  lastSkipped = null;
  swipeModal.classList.add('show');
  renderSwipeDeck();
}
function closeSwipe() { swipeModal.classList.remove('show'); }
document.getElementById('openSwipe').addEventListener('click', openSwipe);
document.getElementById('closeSwipe').addEventListener('click', closeSwipe);
swipeModal.addEventListener('click', e => { if (e.target === swipeModal) closeSwipe(); });
document.getElementById('swipeLike').addEventListener('click', () => decide(topItem(), 'like'));
document.getElementById('swipeSkip').addEventListener('click', () => decide(topItem(), 'skip'));
swipeUndoBtn.addEventListener('click', () => {
  if (!lastSkipped || swipeBusy) return;
  const set = skippedIds();
  set.delete(lastSkipped);
  saveSkipped(set);
  lastSkipped = null;
  renderSwipeDeck();
});
document.addEventListener('keydown', e => {
  if (!swipeModal.classList.contains('show') || e.target.closest?.('input,textarea,select')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); decide(topItem(), 'like'); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); decide(topItem(), 'skip'); }
  else if (e.key === 'Escape') closeSwipe();
});

// İlgilenen kişinin favori filmleri ve seninle ortak olanlar.
function filmKey(f) { return f.id ? `id:${f.id}` : `t:${f.title.toLocaleLowerCase('tr-TR')}`; }
async function showPersonFavorites(uid, container) {
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    const theirs = snap.exists() ? normalizeFavs(snap.data()) : [];
    if (!theirs.length) return;
    const mine = new Set(normalizeFavs(currentProfile || {}).map(filmKey));
    const common = theirs.filter(f => mine.has(filmKey(f)));
    const row = document.createElement('div');
    row.className = 'person-favs';
    if (common.length) {
      const badge = document.createElement('span');
      badge.className = 'common-badge';
      badge.innerHTML = `${iconSvg('heart')} ${Number(common.length)} ortak favori`;
      badge.title = common.map(f => f.title).join(', ');
      row.append(badge);
    }
    [...common, ...theirs.filter(f => !common.includes(f))].slice(0, 4).forEach(f => {
      const p = posterThumb(f, 'person-fav-poster');
      p.title = f.title;
      row.append(p);
    });
    container.append(row);
  } catch (error) {
    console.warn('Favorites load failed:', error);
  }
}

// ───────── Bağlantılarım: Yeni ilgiler / Eşleşmeler / Sohbetler (Faz 2 tasarım) ─────────
const connTabs = document.getElementById('connTabs');
let interestsFilter = null; // yalnızca tek bir planın ilgileri gösterilecekse plan kimliği

function myOpenInvites() {
  const uid = auth.currentUser?.uid;
  return uid ? liveInvites.filter(x => x.ownerUid === uid && isUpcoming(x)) : [];
}
function invitePosterPath(url) {
  // Plan belgelerinde tam TMDB adresi saklanır; posterThumb yalnızca yolu ister.
  const m = typeof url === 'string' && url.match(/^https:\/\/image\.tmdb\.org\/t\/p\/w\d+(\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp))$/);
  return m ? m[1] : '';
}
function setConnTab(tab) {
  matchesView = tab;
  connTabs.querySelectorAll('button').forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}
function updateConnCounts() {
  const uid = auth.currentUser?.uid;
  const map = readMap();
  const counts = {
    interests: myOpenInvites().reduce((s, x) => s + (x.interestCount || 0), 0),
    matches: myMatches.length,
    chats: uid ? myMatches.filter(m => isUnread(m, uid, map)).length : 0
  };
  connTabs.querySelectorAll('button').forEach(b => {
    const el = b.querySelector('.tab-count');
    const n = counts[b.dataset.tab] || 0;
    el.hidden = !n;
    el.textContent = n > 9 ? '9+' : String(n);
  });
}
connTabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  interestsFilter = null;
  openConnections(b.dataset.tab);
}));

// Ortak kart: kişi + plan + sağda eylem düğmesi.
function connCard({ name, photo, uid, label, movie, poster, when, cinema, preview, unread, action }) {
  const card = document.createElement('article');
  card.className = 'conn-card' + (unread ? ' unread' : '') + (label ? ' fresh' : '');
  if (label) {
    const tag = document.createElement('span');
    tag.className = 'conn-label';
    tag.textContent = label;
    card.append(tag);
  }
  const main = document.createElement('div');
  main.className = 'conn-main';
  const avatar = avatarEl(name, photo, 'avatar conn-avatar');
  const text = document.createElement('div');
  text.className = 'conn-text';
  const title = document.createElement('strong');
  title.textContent = name || 'FIYOMO üyesi';
  const meta = document.createElement('small');
  meta.className = 'conn-meta';
  text.append(title, meta);
  const extra = document.createElement('div');
  extra.className = 'conn-extra';
  text.append(extra);
  if (preview) {
    const p = document.createElement('div');
    p.className = 'conn-preview';
    p.textContent = preview;
    text.append(p);
  }
  const thumb = posterThumb({ poster: poster || '' }, 'conn-poster');
  if (movie) thumb.title = movie;
  main.append(avatar, text, thumb);
  if (action) main.append(action);
  const foot = document.createElement('div');
  foot.className = 'conn-foot';
  if (movie) foot.append(withIcon('film', movie));
  if (when) foot.append(withIcon('calendar', formatWhen(when)));
  if (cinema) foot.append(withIcon('pin', cinema));
  card.append(main, foot);
  if (uid) getPublicProfile(uid).then(p => {
    if (!p) return;
    if (Number.isInteger(p.age)) title.textContent = `${name || 'FIYOMO üyesi'}, ${p.age}`;
    if (p.district) meta.replaceChildren(withIcon('pin', p.district));
    if (!photo && p.photoURL && cssImageUrl(p.photoURL)) {
      avatar.textContent = '';
      avatar.style.backgroundImage = cssImageUrl(p.photoURL);
      avatar.classList.add('has-photo');
    }
  });
  return { card, extra };
}
function roundAction(iconName, label, onClick, className = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'conn-action ' + className;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(icon(iconName));
  b.onclick = onClick;
  return b;
}

async function acceptInterest(invite, personId, person, button) {
  if (!requireVerified()) return;
  button.disabled = true;
  try {
    await updateDoc(doc(db,'movieDates',invite.id,'interests',personId),{status:'accepted',updatedAt:serverTimestamp()});
    const matchId = `${invite.id}_${personId}`;
    await setDoc(doc(db,'matches',matchId),{
      inviteId:invite.id,
      hostUid:invite.ownerUid,
      participantUids:[invite.ownerUid,personId],
      participantNames:[invite.authorName || 'FIYOMO Üyesi',person.displayName],
      movie:invite.movie,
      cinema:invite.cinema,
      when:invite.when,
      status:'matched',
      createdAt:serverTimestamp()
    });
    notifyEvent('match', { matchId });
    syncOwnInterestCount(invite);
    interestsFilter = null;
    openConnections('matches');
    // Kutlama ekranı eşleşme dinleyicisinden gelir (iki taraf için aynı akış).
  } catch(error) {
    console.error('Accept interest failed:',error);
    showToast('Kabul edilemedi. Lütfen tekrar dene.');
    button.disabled = false;
  }
}

let interestsSeq = 0;
async function renderInterests() {
  const seq = ++interestsSeq;
  const invites = myOpenInvites().filter(x => !interestsFilter || x.id === interestsFilter);
  if (interestsFilter && !invites.length) {
    const one = liveInvites.find(x => x.id === interestsFilter);
    if (one) invites.push(one);
  }
  matchesContent.replaceChildren(emptyState('İlgilenenler yükleniyor…'));
  if (!invites.length) {
    matchesContent.replaceChildren(emptyState('Açık planın yok. Bir plan paylaş, ilgilenenler burada görünsün.'));
    return;
  }
  try {
    const groups = await Promise.all(invites.map(async inv => {
      const snap = await getDocs(collection(db,'movieDates',inv.id,'interests'));
      return snap.docs.filter(d => d.data().status === 'pending').map(d => ({ inv, id: d.id, person: d.data() }));
    }));
    if (seq !== interestsSeq || matchesView !== 'interests') return;
    const rows = groups.flat().sort((a, b) => tsMillis(b.person.updatedAt) - tsMillis(a.person.updatedAt));
    matchesContent.replaceChildren();
    if (interestsFilter) {
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'conn-filter';
      all.textContent = `${invites[0].movie || 'Bu plan'} için ilgilenenler · Tüm planlarım`;
      all.onclick = () => { interestsFilter = null; renderInterests(); };
      matchesContent.append(all);
    }
    if (!rows.length) {
      matchesContent.append(emptyState('Henüz bekleyen ilgi yok. Yeni ilgilenenler burada görünecek.'));
      return;
    }
    rows.forEach(({ inv, id, person }) => {
      const accept = document.createElement('button');
      accept.type = 'button';
      accept.className = 'conn-accept';
      accept.append(icon('check'), document.createTextNode('Kabul et'));
      accept.onclick = () => acceptInterest(inv, id, person, accept);
      const { card, extra } = connCard({
        name: person.displayName, photo: person.photoURL, uid: id, label: 'Yeni ilgi',
        movie: inv.movie, poster: invitePosterPath(inv.moviePoster), when: inv.when, cinema: inv.cinema, action: accept
      });
      showPersonFavorites(id, extra);
      matchesContent.append(card);
    });
  } catch (error) {
    console.error('Loading interests failed:', error);
    if (seq === interestsSeq) matchesContent.replaceChildren(emptyState('İlgilenenler yüklenemedi. Lütfen tekrar dene.'));
  }
}

async function openInviteInterests(invite) {
  interestsFilter = invite.id;
  openConnections('interests');
}
// ───────── Eşleşmeler (canlı) ve mesajlaşma (Faz 1) ─────────
let myMatches = [];
let matchesReady = false;
let matchesError = false;
let matchesView = 'matches'; // 'matches' | 'interests'
let stopMatchesListener = null;
let stopChatListener = null;
let activeChatId = null;

const tsMillis = t => (t && typeof t.toMillis === 'function') ? t.toMillis() : 0;
const readKey = () => `fiyomoRead:${auth.currentUser?.uid || ''}`;
function readMap() { try { return JSON.parse(localStorage.getItem(readKey()) || '{}'); } catch { return {}; } }
function markRead(matchId) {
  const map = readMap();
  map[matchId] = Date.now();
  try { localStorage.setItem(readKey(), JSON.stringify(map)); } catch { /* depolama kapalı olabilir */ }
}
function isUnread(m, uid, map = readMap()) {
  if (!m.lastSenderUid || m.lastSenderUid === uid || m.id === activeChatId) return false;
  return tsMillis(m.lastMessageAt) > (map[m.id] || 0);
}
function otherOf(m, uid) {
  const i = (m.participantUids || []).findIndex(u => u !== uid);
  return { uid: i >= 0 ? m.participantUids[i] : null, name: (i >= 0 && m.participantNames?.[i]) || 'FIYOMO üyesi' };
}
function formatWhen(when) {
  return when ? new Date(when).toLocaleString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}
function updateMatchBadges() {
  const uid = auth.currentUser?.uid;
  const map = readMap();
  const count = uid ? myMatches.filter(m => isUnread(m, uid, map)).length : 0;
  ['navMatches', 'mobileMatches'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (count) { el.dataset.badge = count > 9 ? '9+' : String(count); el.setAttribute('aria-label', `Eşleşmeler, ${count} okunmamış sohbet`); }
    else { delete el.dataset.badge; el.removeAttribute('aria-label'); }
  });
}

function startMatchesListener(user) {
  if (stopMatchesListener) stopMatchesListener();
  matchesReady = false;
  matchesError = false;
  stopMatchesListener = onSnapshot(query(collection(db,'matches'),where('participantUids','array-contains',user.uid)), snap => {
    myMatches = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => Math.max(tsMillis(b.lastMessageAt), tsMillis(b.createdAt)) - Math.max(tsMillis(a.lastMessageAt), tsMillis(a.createdAt)));
    matchesReady = true;
    matchesError = false;
    updateMatchBadges();
    updateConnCounts();
    if (matchesModal.classList.contains('show') && matchesView !== 'interests') renderMatches();
    checkNewMatches(user.uid);
    if (activeChatId) refreshChatState();
  }, error => {
    console.error('Matches listener failed:', error);
    matchesError = true;
    if (matchesModal.classList.contains('show') && matchesView !== 'interests') renderMatches();
  });
}
function stopMatches() {
  if (stopMatchesListener) { stopMatchesListener(); stopMatchesListener = null; }
  myMatches = [];
  matchesReady = false;
  updateMatchBadges();
  closeChat();
}

function renderMatches() {
  const user = auth.currentUser;
  if (!user) { matchesContent.replaceChildren(emptyState('Bağlantılarını görmek için giriş yap.')); return; }
  if (matchesError) { matchesContent.replaceChildren(emptyState('Eşleşmeler yüklenemedi. Lütfen sayfayı yenile.')); return; }
  if (!matchesReady) { matchesContent.replaceChildren(emptyState('Eşleşmelerin yükleniyor…')); return; }
  const chats = matchesView === 'chats';
  const list = chats ? myMatches.filter(m => m.lastMessageText || m.status === 'blocked' || m.status === 'deleted') : myMatches;
  matchesContent.replaceChildren();
  if (!list.length) {
    matchesContent.append(emptyState(chats
      ? 'Henüz sohbetin yok. Eşleştiğin biriyle ilk mesajı sen at!'
      : 'Henüz eşleşmen yok. Bir plana ilgi gönder ya da planına ilgi gösteren birini kabul et.'));
    return;
  }
  const map = readMap();
  list.forEach(m => {
    const other = otherOf(m, user.uid);
    const unread = isUnread(m, user.uid, map);
    const fresh = !m.lastMessageText && m.status === 'matched' && (!tsMillis(m.createdAt) || Date.now() - tsMillis(m.createdAt) < 48 * 3600 * 1000);
    let preview = '';
    if (m.status === 'deleted') preview = 'Bu kullanıcı hesabını sildi';
    else if (m.status === 'blocked') preview = 'Sohbet engellendi';
    else if (m.lastMessageText) preview = (m.lastSenderUid === user.uid ? 'Sen: ' : '') + m.lastMessageText;
    else if (chats) preview = 'Henüz mesaj yok';
    const inv = liveInvites.find(x => x.id === m.inviteId);
    const { card } = connCard({
      name: other.name, uid: other.uid, label: fresh ? 'Yeni eşleşme' : '',
      movie: m.movie, poster: invitePosterPath(inv?.moviePoster), when: m.when, cinema: m.cinema,
      preview: chats || unread ? preview : '', unread,
      action: roundAction('chat', unread ? 'Yeni mesaj' : 'Mesaj yaz', () => openChat(m.id), unread ? 'unread' : '')
    });
    card.classList.add('clickable');
    card.addEventListener('click', e => { if (!e.target.closest('button')) openChat(m.id); });
    matchesContent.append(card);
  });
}

function renderConnections() {
  updateConnCounts();
  if (matchesView === 'interests') renderInterests();
  else renderMatches();
}
function openConnections(tab = 'matches') {
  setConnTab(tab);
  matchesModal.classList.add('show');
  renderConnections();
}
function openMatches() {
  interestsFilter = null;
  // Bekleyen ilgi varsa ve okunmamış sohbet yoksa önce ilgileri göster.
  const uid = auth.currentUser?.uid;
  const pending = myOpenInvites().reduce((s, x) => s + (x.interestCount || 0), 0);
  const unread = uid ? myMatches.some(m => isUnread(m, uid)) : false;
  openConnections(unread ? 'chats' : pending && !myMatches.length ? 'interests' : 'matches');
}

// ───────── Eşleştiniz! kutlaması ─────────
const celebrateModal = document.getElementById('celebrateModal');
let celebrateMatchId = null;
const seenKey = () => `fiyomoSeenMatches:${auth.currentUser?.uid || ''}`;
function checkNewMatches(uid) {
  let seen;
  try { seen = JSON.parse(localStorage.getItem(seenKey()) || 'null'); } catch { seen = null; }
  const ids = myMatches.map(m => m.id);
  if (!Array.isArray(seen)) { // ilk açılış: eski eşleşmeler için kutlama yok
    try { localStorage.setItem(seenKey(), JSON.stringify(ids)); } catch { /* yok say */ }
    return;
  }
  const seenSet = new Set(seen);
  const fresh = myMatches.filter(m => !seenSet.has(m.id) && m.status === 'matched'
    && (!tsMillis(m.createdAt) || Date.now() - tsMillis(m.createdAt) < 3 * 86400 * 1000));
  if (!fresh.length) return;
  try { localStorage.setItem(seenKey(), JSON.stringify([...seenSet, ...fresh.map(m => m.id)].slice(-300))); } catch { /* yok say */ }
  const m = fresh[0];
  if (activeChatId === m.id) return;
  showCelebration(m, uid);
}
function fillFace(el, name, photo) {
  el.replaceChildren();
  el.style.backgroundImage = '';
  el.classList.remove('has-photo');
  const url = cssImageUrl(photo || '');
  if (url) { el.style.backgroundImage = url; el.classList.add('has-photo'); }
  else el.textContent = initials(name);
}
function showCelebration(m, uid) {
  celebrateMatchId = m.id;
  const other = otherOf(m, uid);
  const me = auth.currentUser;
  fillFace(document.getElementById('celebrateMe'), currentProfile?.displayName || me?.displayName, myPhoto(me));
  fillFace(document.getElementById('celebrateOther'), other.name, '');
  if (other.uid) getPublicProfile(other.uid).then(p => { if (p?.photoURL && celebrateMatchId === m.id) fillFace(document.getElementById('celebrateOther'), other.name, p.photoURL); });
  document.getElementById('celebrateSub').textContent = `${other.name} ile aynı filmi birlikte izlemek istiyorsunuz!`;
  const inv = liveInvites.find(x => x.id === m.inviteId);
  const poster = document.getElementById('celebratePoster');
  poster.replaceChildren(posterThumb({ poster: invitePosterPath(inv?.moviePoster) }, 'celebrate-poster-img'));
  document.getElementById('celebrateMovie').textContent = m.movie || 'Film planı';
  document.getElementById('celebrateCinema').replaceChildren(withIcon('pin', m.cinema || 'Sinema belli değil'));
  document.getElementById('celebrateWhen').replaceChildren(withIcon('calendar', formatWhen(m.when) || ''));
  celebrateModal.classList.remove('show');
  void celebrateModal.offsetWidth; // animasyonu yeniden başlat
  celebrateModal.classList.add('show');
}
function closeCelebration() { celebrateModal.classList.remove('show'); celebrateMatchId = null; }
document.getElementById('closeCelebrate').addEventListener('click', closeCelebration);
document.getElementById('celebrateLater').addEventListener('click', closeCelebration);
celebrateModal.addEventListener('click', e => { if (e.target === celebrateModal) closeCelebration(); });
document.getElementById('celebrateChat').addEventListener('click', () => {
  const id = celebrateMatchId;
  closeCelebration();
  if (id) openChat(id);
});
// ───────── Sohbet ─────────
const chatModal = document.getElementById('chatModal');
const chatList = document.getElementById('chatList');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const chatBlocked = document.getElementById('chatBlocked');
const chatMenu = document.getElementById('chatMenu');
const chatMenuBtn = document.getElementById('chatMenuBtn');
const chatBlockBtn = document.getElementById('chatBlock');
const chatReportForm = document.getElementById('chatReportForm');

function activeMatch() { return myMatches.find(m => m.id === activeChatId) || null; }

function openChat(matchId) {
  const user = auth.currentUser;
  const m = myMatches.find(x => x.id === matchId);
  if (!user || !m) return;
  activeChatId = matchId;
  markRead(matchId);
  updateMatchBadges();
  const other = otherOf(m, user.uid);
  document.getElementById('chatTitle').textContent = other.name;
  document.getElementById('chatSub').textContent = [m.movie, m.cinema, formatWhen(m.when)].filter(Boolean).join(' · ');
  chatList.replaceChildren(emptyState('Mesajlar yükleniyor…'));
  chatMenu.hidden = true;
  chatReportForm.hidden = true;
  chatReportForm.reset();
  matchesModal.classList.remove('show');
  chatModal.classList.add('show');
  refreshChatState();
  if (stopChatListener) stopChatListener();
  stopChatListener = onSnapshot(
    query(collection(db,'matches',matchId,'messages'), orderBy('createdAt','desc'), limit(200)),
    snap => {
      if (activeChatId !== matchId) return;
      renderMessages(snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })).reverse(), user.uid);
      markRead(matchId);
      updateMatchBadges();
    },
    error => {
      console.error('Chat listener failed:', error);
      chatList.replaceChildren(emptyState('Mesajlar yüklenemedi. Lütfen tekrar dene.'));
    }
  );
  if (!chatForm.hidden) setTimeout(() => chatInput.focus(), 50);
}

function renderMessages(messages, uid) {
  const firstRender = !chatList.querySelector('.chat-bubble');
  const stick = firstRender || chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 80;
  chatList.replaceChildren();
  if (!messages.length) {
    chatList.append(emptyState('İlk mesajı sen yaz: saati ve buluşma noktasını netleştirin.'));
    return;
  }
  let lastDay = '';
  messages.forEach(msg => {
    const time = tsMillis(msg.createdAt) || Date.now();
    const day = new Date(time).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    if (day !== lastDay) {
      const sep = document.createElement('div');
      sep.className = 'chat-day';
      sep.textContent = day;
      chatList.append(sep);
      lastDay = day;
    }
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble' + (msg.senderUid === uid ? ' mine' : '');
    const text = document.createElement('p');
    text.textContent = msg.text;
    const meta = document.createElement('small');
    meta.textContent = new Date(time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    bubble.append(text, meta);
    chatList.append(bubble);
  });
  if (stick) chatList.scrollTop = chatList.scrollHeight;
}

function refreshChatState() {
  const m = activeMatch();
  const uid = auth.currentUser?.uid;
  if (!m || !uid) { closeChat(); return; }
  const deleted = m.status === 'deleted'; // karşı taraf hesabını sildi
  const blocked = m.status === 'blocked' || deleted;
  const byMe = m.status === 'blocked' && m.blockedBy === uid;
  chatForm.hidden = blocked;
  chatBlocked.hidden = !blocked;
  chatBlocked.replaceChildren();
  if (blocked) {
    const p = document.createElement('p');
    p.textContent = deleted ? 'Bu kullanıcı hesabını sildi. Sohbet kapandı.'
      : byMe ? 'Bu kişiyi engelledin. Mesaj gönderemezsiniz.' : 'Bu sohbet artık kullanılamıyor.';
    chatBlocked.append(p);
    if (byMe) {
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'match-muted';
      undo.textContent = 'Engeli kaldır';
      undo.onclick = () => setBlocked(false);
      chatBlocked.append(undo);
    }
  }
  chatBlockBtn.textContent = byMe ? 'Engeli kaldır' : 'Engelle';
  chatBlockBtn.disabled = blocked && !byMe;
  renderMeet();
}

// ── Faz 3: buluşma günü check-in ──
// Plan günü (İstanbul 00:00) ile ertesi gün 06:00 arasında sohbette "Sinemaya geldim" kartı çıkar.
// İki taraf da gelince eşleşmeye metAt yazılır ("Buluştunuz"). Kurallar aynı zaman aralığını denetler.
const chatMeet = document.getElementById('chatMeet');
function meetWindow(when) {
  const p = /^(\d{4})-(\d{2})-(\d{2})T/.exec(when || '');
  if (!p) return null;
  const start = Date.UTC(+p[1], +p[2] - 1, +p[3]) - 3 * 3600000;
  return { start, end: start + 30 * 3600000 };
}
function renderMeet() {
  if (!chatMeet) return;
  const m = activeMatch();
  const user = auth.currentUser;
  chatMeet.replaceChildren();
  chatMeet.className = 'meet-card';
  renderSurvey(m, user);
  if (!m || !user || m.status !== 'matched') { chatMeet.hidden = true; return; }
  const other = otherOf(m, user.uid);
  const meIn = !!m.checkins?.[user.uid];
  const otherIn = !!m.checkins?.[other.uid];
  const win = meetWindow(m.when);
  const open = !!win && Date.now() >= win.start && Date.now() < win.end;
  const met = meIn && otherIn;
  if (!met && !open) { chatMeet.hidden = true; return; }
  chatMeet.hidden = false;
  if (met) chatMeet.classList.add('met');

  const myName = currentProfile?.displayName || user.displayName || 'Sen';
  const face = (name, photo, done) => {
    const wrap = document.createElement('span');
    wrap.className = 'meet-face' + (done ? ' done' : '');
    wrap.append(avatarEl(name, photo, 'avatar meet-avatar'));
    if (done) wrap.append(icon('check', 'meet-check'));
    return wrap;
  };
  const faces = document.createElement('div');
  faces.className = 'meet-faces';
  const otherFace = face(other.name, '', otherIn);
  faces.append(face(myName, myPhoto(user), meIn), otherFace);
  if (other.uid) getPublicProfile(other.uid).then(p => {
    const url = cssImageUrl(p?.photoURL || '');
    const av = otherFace.querySelector('.meet-avatar');
    if (url && av) { av.textContent = ''; av.style.backgroundImage = url; av.classList.add('has-photo'); }
  }).catch(() => {});

  const time = (m.when || '').slice(11, 16);
  const place = [time, m.cinema].filter(Boolean).join(' · ');
  let title, sub, action = '';
  if (met) { title = 'Buluştunuz!'; sub = 'İkiniz de sinemaya geldiniz. İyi seyirler!'; }
  else if (meIn) { title = 'Geldiğini bildirdin'; sub = `${other.name} gelince burada göreceksin.`; }
  else if (otherIn) { title = `${other.name} sinemaya geldi`; sub = 'Sen de vardığında bildir.'; action = 'Ben de geldim'; }
  else { title = 'Bugün buluşma günü'; sub = place || `Varınca ${other.name} haberdar olsun.`; action = 'Sinemaya geldim'; }

  const text = document.createElement('div');
  text.className = 'meet-text';
  text.append(Object.assign(document.createElement('strong'), { textContent: title }),
    Object.assign(document.createElement('small'), { textContent: sub }));
  chatMeet.append(faces, text);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'meet-btn';
    b.append(icon('pin'), document.createTextNode(action));
    b.onclick = () => checkIn(b);
    chatMeet.append(b);
  }
}
// ── Buluşma sonrası tek soru: "FIYOMO olmasa bu akşam gelir miydin?" ──
// İki taraf da geldikten (metAt) sonra her katılımcıya bir kez sorulur; cevap meetSurveys'e yazılır.
// Yönetici panelinde "FIYOMO sayesinde gelen" oranı buradan çıkar.
const chatSurvey = document.createElement('div');
chatSurvey.className = 'survey-card';
chatSurvey.hidden = true;
chatMeet?.after(chatSurvey);
const surveyState = new Map(); // surveyId → 'loading' | 'open' | 'answered' | 'thanks'
const SURVEY_OPTS = [['yes', '🙂', 'Evet, yine gelirdim'], ['no', '🛋️', 'Hayır, evde kalırdım'], ['unsure', '🤔', 'Emin değilim']];
function renderSurvey(m, user) {
  chatSurvey.replaceChildren();
  chatSurvey.hidden = true;
  if (!m || !user || m.status !== 'matched' || !m.metAt) return;
  const id = `${m.id}_${user.uid}`;
  const state = surveyState.get(id);
  if (!state) {
    surveyState.set(id, 'loading');
    // Kural yalnızca kendi cevabını okutur; henüz cevap yoksa belge olmadığından okuma
    // "permission-denied" döner. Bu "cevaplanmamış" demektir (cevap varsa okuma başarılı olur).
    getDoc(doc(db, 'meetSurveys', id))
      .then(snap => surveyState.set(id, snap.exists() ? 'answered' : 'open'))
      .catch(error => surveyState.set(id, error?.code === 'permission-denied' ? 'open' : 'answered'))
      .finally(() => { if (activeMatch()?.id === m.id) renderSurvey(activeMatch(), auth.currentUser); });
    return;
  }
  if (state === 'loading' || state === 'answered') return;
  chatSurvey.hidden = false;
  if (state === 'thanks') {
    chatSurvey.append(Object.assign(document.createElement('p'), { className: 'survey-done', textContent: '✓ Teşekkürler! Cevabın bize çok yardımcı oluyor.' }));
    return;
  }
  const eyebrow = Object.assign(document.createElement('small'), { className: 'survey-eyebrow', textContent: 'TEK BİR SORU' });
  const q = Object.assign(document.createElement('strong'), { textContent: 'FIYOMO olmasa bu akşam sinemaya gelir miydin?' });
  const note = Object.assign(document.createElement('span'), { className: 'survey-note', textContent: 'Cevabın yalnızca toplu sayılarda kullanılır.' });
  const opts = document.createElement('div');
  opts.className = 'survey-opts';
  SURVEY_OPTS.forEach(([value, emoji, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.append(Object.assign(document.createElement('i'), { textContent: emoji }), document.createTextNode(label));
    b.onclick = async () => {
      opts.querySelectorAll('button').forEach(x => { x.disabled = true; });
      b.classList.add('sel');
      try {
        await setDoc(doc(db, 'meetSurveys', id), { matchId: m.id, uid: user.uid, answer: value, createdAt: serverTimestamp() });
        surveyState.set(id, 'thanks');
        setTimeout(() => { if (surveyState.get(id) === 'thanks') { surveyState.set(id, 'answered'); renderSurvey(activeMatch(), auth.currentUser); } }, 4000);
      } catch (error) {
        console.warn('Survey failed:', error?.code || error);
        surveyState.set(id, 'answered'); // zaten cevaplanmış olabilir; tekrar sorma
      }
      renderSurvey(activeMatch(), auth.currentUser);
    };
    opts.append(b);
  });
  chatSurvey.append(eyebrow, q, note, opts);
}

async function checkIn(button) {
  const user = auth.currentUser;
  const m = activeMatch();
  if (!user || !m) return;
  if (!requireVerified()) return;
  const other = otherOf(m, user.uid);
  const ref = doc(db, 'matches', m.id);
  const write = met => updateDoc(ref, { [`checkins.${user.uid}`]: serverTimestamp(), ...(met ? { metAt: serverTimestamp() } : {}) });
  button.disabled = true;
  try {
    const otherIn = !!m.checkins?.[other.uid];
    // Karşı taraf aynı anda geldiyse ilk deneme reddedilir; diğer biçimle bir kez daha dene.
    try { await write(otherIn); } catch { await write(!otherIn); }
    notifyEvent('checkin', { matchId: m.id });
    showToast(otherIn ? 'Buluştunuz! İyi seyirler.' : `${other.name} geldiğini görecek.`);
  } catch (error) {
    console.error('Check-in failed:', error);
    showToast('Check-in yapılamadı. Lütfen tekrar dene.');
    button.disabled = false;
  }
}
// Gün değişince (sohbet açıkken) kartı güncel tut.
setInterval(() => { if (activeChatId) renderMeet(); }, 60000);

function closeChat() {
  if (stopChatListener) { stopChatListener(); stopChatListener = null; }
  if (activeChatId) markRead(activeChatId);
  activeChatId = null;
  chatModal?.classList.remove('show');
  updateMatchBadges();
}

chatForm.addEventListener('submit', async e => {
  e.preventDefault();
  const user = auth.currentUser;
  const m = activeMatch();
  const text = chatInput.value.trim();
  if (!user || !m || !text || m.status !== 'matched') return;
  if (!requireVerified()) return;
  if (text.length > 1000) { showToast('Mesaj en fazla 1000 karakter olabilir.'); return; }
  const send = chatForm.querySelector('button[type=submit]');
  send.disabled = true;
  try {
    const batch = writeBatch(db);
    const msgRef = doc(collection(db,'matches',m.id,'messages'));
    batch.set(msgRef, { senderUid: user.uid, text, createdAt: serverTimestamp() });
    batch.update(doc(db,'matches',m.id), { lastMessageAt: serverTimestamp(), lastMessageText: text.slice(0, 140), lastSenderUid: user.uid });
    chatInput.value = '';
    await batch.commit();
    notifyEvent('message', { matchId: m.id, messageId: msgRef.id });
  } catch (error) {
    console.error('Send message failed:', error);
    if (!chatInput.value) chatInput.value = text;
    showToast('Mesaj gönderilemedi. Lütfen tekrar dene.');
  } finally {
    send.disabled = false;
    chatInput.focus();
  }
});

async function setBlocked(block) {
  const user = auth.currentUser;
  const m = activeMatch();
  if (!user || !m) return;
  const other = otherOf(m, user.uid);
  if (block && !confirm(`${other.name} engellensin mi? Birbirinize mesaj gönderemezsiniz. İstediğin zaman engeli kaldırabilirsin.`)) return;
  try {
    await updateDoc(doc(db,'matches',m.id), block
      ? { status: 'blocked', blockedBy: user.uid }
      : { status: 'matched', blockedBy: deleteField() });
    showToast(block ? `${other.name} engellendi.` : 'Engel kaldırıldı.');
  } catch (error) {
    console.error('Block toggle failed:', error);
    showToast('İşlem yapılamadı. Lütfen tekrar dene.');
  }
}

chatMenuBtn.addEventListener('click', e => {
  e.stopPropagation();
  chatMenu.hidden = !chatMenu.hidden;
  chatMenuBtn.setAttribute('aria-expanded', String(!chatMenu.hidden));
});
document.addEventListener('click', e => {
  if (!chatMenu.hidden && !chatMenu.contains(e.target)) { chatMenu.hidden = true; chatMenuBtn.setAttribute('aria-expanded', 'false'); }
});
chatBlockBtn.addEventListener('click', () => {
  chatMenu.hidden = true;
  const m = activeMatch();
  setBlocked(!(m?.status === 'blocked' && m.blockedBy === auth.currentUser?.uid));
});
document.getElementById('chatReport').addEventListener('click', () => {
  chatMenu.hidden = true;
  chatReportForm.hidden = false;
  chatReportForm.querySelector('select').focus();
});
document.getElementById('chatReportCancel').addEventListener('click', () => { chatReportForm.hidden = true; chatReportForm.reset(); });
chatReportForm.addEventListener('submit', async e => {
  e.preventDefault();
  const user = auth.currentUser;
  const m = activeMatch();
  if (!user || !m) return;
  const other = otherOf(m, user.uid);
  const reason = document.getElementById('reportReason').value;
  const details = document.getElementById('reportDetails').value.trim().slice(0, 1000);
  const submit = chatReportForm.querySelector('button[type=submit]');
  submit.disabled = true;
  try {
    const data = { reporterUid: user.uid, reportedUid: other.uid, matchId: m.id, reason, createdAt: serverTimestamp() };
    if (details) data.details = details;
    await addDoc(collection(db,'reports'), data);
    chatReportForm.hidden = true;
    chatReportForm.reset();
    showToast('Şikâyetin bize ulaştı, inceleyeceğiz. Teşekkürler.');
    if (m.status === 'matched' && document.getElementById('reportAlsoBlock').checked) await setBlocked(true);
  } catch (error) {
    console.error('Report failed:', error);
    showToast('Şikâyet gönderilemedi. Lütfen tekrar dene.');
  } finally {
    submit.disabled = false;
  }
});
document.getElementById('closeChat').onclick = closeChat;
document.getElementById('chatBack').onclick = () => { closeChat(); openConnections(matchesView === 'interests' ? 'matches' : matchesView); };
chatModal.addEventListener('click', e => { if (e.target === chatModal) closeChat(); });
document.getElementById('navMatches').onclick = e => { e.preventDefault(); openMatches(); };
document.getElementById('mobileMatches').onclick = e => { e.preventDefault(); openMatches(); };
document.getElementById('mobileProfile').onclick = e => { e.preventDefault(); accountBtn.click(); };
document.getElementById('closeMatches').onclick = () => matchesModal.classList.remove('show');
matchesModal.addEventListener('click',e=>{if(e.target===matchesModal)matchesModal.classList.remove('show');});

async function publishSharedInvite() {
  if (!auth.currentUser) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (!requireVerified()) return;
  const movie = window.fiyomoSelectedMovie?.();
  if (!movie || !dateCinema.value || !dateWhen.value) {
    showToast('Lütfen film, sinema ve tarih alanlarını doldur.');
    return;
  }
  const when = new Date(dateWhen.value);
  if (when.getTime() < Date.now() - 60000) { showToast('Lütfen ileri bir tarih ve saat seç.'); return; }
  const user = auth.currentUser;
  // Görünen ad, fotoğraf ve şehir herkese açık profilden okunur (users belgesinde yalnızca e-posta var).
  const profileSnap = await getDoc(doc(db,'publicProfiles',user.uid)).catch(()=>null);
  const profile = profileSnap?.exists() ? profileSnap.data() : (currentProfile || {});
  const publishBtn = document.getElementById('publish');
  publishBtn.disabled = true;
  try {
    const planData = {
      ownerUid:user.uid,
      authorName:profile.displayName || user.displayName || user.email?.split('@')[0] || 'FIYOMO Üyesi',
      authorPhoto:'photoURL' in profile ? (profile.photoURL || '') : myPhoto(user),
      city:profile.city || 'İstanbul',
      kind:kindSelect.value,
      movie:movie.title.slice(0, 120),
      movieId:movie.id,
      moviePoster:movie.poster,
      cinema:dateCinema.value,
      when:when.toISOString(),
      message:defaultInviteMessage(kindSelect.value),
      interestCount:0,
      status:'open',
      createdAt:serverTimestamp()
    };
    const planRef = await addDoc(collection(db,'movieDates'), planData);
    closeModal();
    window.fiyomoResetMovie?.();
    dateCinema.value='';
    dateWhen.value='';
    showToast('Film planın FIYOMO topluluğuyla paylaşıldı!');
    // Yayınlanınca paylaşım kartını öner: plan ne kadar çok yerde görünürse o kadar hızlı eşleşir.
    openShare({ ...planData, id: planRef.id }, true);
    maybeOfferNotifications();
  } catch(error) {
    console.error('Publishing movie date failed:',error);
    showToast('Plan yayınlanamadı. Lütfen tekrar dene.');
  } finally {
    publishBtn.disabled = false;
  }
}
document.getElementById('publish').onclick = publishSharedInvite;

let sharedFeedLoaded = false; // ilk plan listesi geldi mi (paylaşılan plan "artık yok" demeden önce)
function startSharedFeed() {
  if (stopInvitesListener) stopInvitesListener();
  liveInvites = [];
  sharedFeedLoaded = false;
  if (!auth.currentUser) { renderSharedInvites(); return; }
  const q = query(collection(db,'movieDates'),orderBy('createdAt','desc'));
  stopInvitesListener = onSnapshot(q, async snap => {
    sharedFeedLoaded = true;
    // Önceki ilgi durumunu koru; yeni durum gelene kadar kart titremesin.
    const previous = new Map(liveInvites.map(x => [x.id, x.myInterest]));
    liveInvites = snap.docs.map(d=>({id:d.id,...d.data(),myInterest:previous.get(d.id)}));
    renderSharedInvites();
    await refreshInviteInterestStates();
  }, error => {
    console.error('Movie date feed error:',error);
    showToast('Film planları yüklenemedi. Lütfen sayfayı yenile.');
  });
}

onAuthStateChanged(auth, async user => {
  window.fiyomoSignedIn = !!user;
  updateVerifyUi();
  if (user && cameFromVerifyLink && needsVerify(user)) checkVerified(true);
  if (user) {
    showSignedInUser(user);
    startSharedFeed();
    startMatchesListener(user);
    window.dispatchEvent(new Event('fiyomoUserChanged'));
    try {
      await loadOrCreateProfile(user);
      showSignedInUser(user);
    } catch (error) {
      console.error('FIYOMO profile load failed:', error);
      window.showFiyomoToast?.('Giriş yapıldı ama profil bilgileri yüklenemedi.');
    }
  } else {
    currentProfile = null;
    stopMatches();
    if (stopInvitesListener) { stopInvitesListener(); stopInvitesListener = null; }
    liveInvites = [];
    renderSharedInvites();
    window.fiyomoUser = null;
    window.dispatchEvent(new Event('fiyomoUserChanged'));
    accountBtn.innerHTML = iconSvg('user');
    accountBtn.title = 'Giriş yap veya hesap oluştur';
    accountBtn.style.backgroundImage = '';
    accountBtn.style.color = 'white';
  }
  runStartAction(user);
  syncNotifications(user);
  startReviews(user);
});

// ───────── PWA (Faz 2) ─────────
// Ana ekran kısayolları (?action=swipe|create|matches): oturum durumu belli olunca bir kez çalışır.
// Bildirime tıklayınca: ?action=chat&id=<eşleşme> veya ?action=interests&id=<plan>.
const startParams = new URLSearchParams(location.search);
let startAction = startParams.get('action');
const startId = startParams.get('id');
// Veri gelene kadar kısa süre bekle (en fazla ~10 sn).
function whenReady(check, run, tries = 33) {
  const v = check();
  if (v) { run(v); return; }
  if (tries > 0) setTimeout(() => whenReady(check, run, tries - 1), 300);
}
function runStartAction(user) {
  if (!startAction) return;
  const action = startAction;
  startAction = null;
  history.replaceState(null, '', location.pathname);
  if (!user) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (action === 'swipe') openSwipe();
  else if (action === 'create') document.getElementById('openModal').click();
  else if (action === 'matches') openMatches();
  else if (action === 'chat' && startId) whenReady(() => matchesReady && myMatches.find(m => m.id === startId), m => openChat(m.id));
  else if (action === 'interests' && startId) whenReady(() => liveInvites.find(x => x.id === startId && x.ownerUid === user.uid), openInviteInterests);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Service worker kaydedilemedi:', error));
  });
}

const installBtn = document.getElementById('installBtn');
const iosInstall = document.getElementById('iosInstall');
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let deferredInstall = null;

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstall = event;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!deferredInstall) return;
  installBtn.hidden = true;
  deferredInstall.prompt();
  const { outcome } = await deferredInstall.userChoice.catch(() => ({ outcome: 'dismissed' }));
  deferredInstall = null;
  if (outcome === 'accepted') showToast('FIYOMO ana ekranına ekleniyor.');
});
window.addEventListener('appinstalled', () => { installBtn.hidden = true; deferredInstall = null; });

// iPhone/iPad Safari'de yükleme istemi yok: bir kez, kısa bir ipucu göster.
(function showIosInstallHint() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  let seen = false;
  try { seen = localStorage.getItem('fiyomoIosHint') === '1'; } catch { /* depolama kapalı */ }
  if (!ios || !safari || isStandalone() || seen) return;
  setTimeout(() => { iosInstall.hidden = false; }, 4000);
  document.getElementById('iosInstallClose').addEventListener('click', () => {
    iosInstall.hidden = true;
    try { localStorage.setItem('fiyomoIosHint', '1'); } catch { /* depolama kapalı */ }
  });
})();

// ───────── Bildirimler (Faz 2, Firebase Cloud Messaging) ─────────
// Web Push genel anahtarı (Firebase Console → Proje ayarları → Cloud Messaging →
// Web Push sertifikaları). Bu anahtar herkese açıktır; gizli değildir.
const VAPID_KEY = 'BDbU2e64dfwLvM5YOrOgnREvoDaw7vl_47rkMg12pALU0stz_7AQsHWzsEg1rgDrMgPKmpMuKCskA3msChMs1W8';
const notifyToggle = document.getElementById('notifyToggle');
const notifyStatus = document.getElementById('notifyStatus');
const notifyPrompt = document.getElementById('notifyPrompt');
const TOKEN_KEY = 'fiyomoFcmToken';
let messagingPromise = null;

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function getMessagingSafe() {
  if (!messagingPromise) {
    messagingPromise = (async () => {
      if (!VAPID_KEY || !('Notification' in window) || !('serviceWorker' in navigator)) return null;
      try { return (await messagingSupported()) ? getMessaging(app) : null; } catch { return null; }
    })();
  }
  return messagingPromise;
}
function storedToken() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
function storeToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* depolama kapalı */ } }
function platformName() {
  const ua = navigator.userAgent;
  return (isIos() ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop') + (isStandalone() ? '-app' : '-web');
}

async function saveCurrentToken(user) {
  const messaging = await getMessagingSafe();
  if (!messaging || Notification.permission !== 'granted') return null;
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
  if (!token) return null;
  const old = storedToken();
  await setDoc(doc(db, 'users', user.uid, 'fcmTokens', token),
    { token, platform: platformName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
  if (old && old !== token) deleteDoc(doc(db, 'users', user.uid, 'fcmTokens', old)).catch(() => {});
  storeToken(token);
  return token;
}

async function renderNotifyState() {
  const messaging = await getMessagingSafe();
  notifyToggle.disabled = false;
  if (!VAPID_KEY) {
    notifyStatus.textContent = 'Bildirimler çok yakında açılıyor.';
    notifyToggle.textContent = 'Yakında';
    notifyToggle.disabled = true;
  } else if (!messaging) {
    notifyStatus.textContent = isIos() && !isStandalone()
      ? "iPhone'da bildirim için önce FIYOMO'yu ana ekrana ekle (Paylaş → Ana Ekrana Ekle), sonra oradan aç."
      : 'Bu tarayıcı bildirimleri desteklemiyor.';
    notifyToggle.textContent = 'Desteklenmiyor';
    notifyToggle.disabled = true;
  } else if (Notification.permission === 'denied') {
    notifyStatus.textContent = 'Bildirimler tarayıcı ayarlarından engellenmiş. Açmak için site ayarlarından izin ver.';
    notifyToggle.textContent = 'Engelli';
    notifyToggle.disabled = true;
  } else if (Notification.permission === 'granted' && storedToken()) {
    notifyStatus.textContent = 'Açık. Yeni ilgi, eşleşme ve mesajlarda haber veririz.';
    notifyToggle.textContent = 'Kapat';
  } else {
    notifyStatus.textContent = 'Yeni ilgi, eşleşme ve mesajlarda haber verelim.';
    notifyToggle.textContent = 'Aç';
  }
}

async function enableNotifications() {
  const user = auth.currentUser;
  if (!user) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return false; }
  const messaging = await getMessagingSafe();
  if (!messaging) { await renderNotifyState(); showToast(notifyStatus.textContent); return false; }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') { await renderNotifyState(); showToast('Bildirim izni verilmedi.'); return false; }
  try {
    await saveCurrentToken(user);
    showToast('Bildirimler açıldı.');
    return true;
  } catch (error) {
    console.error('Notification setup failed:', error);
    showToast('Bildirimler açılamadı. Lütfen tekrar dene.');
    return false;
  } finally {
    await renderNotifyState();
  }
}

async function disableNotifications() {
  const user = auth.currentUser;
  const token = storedToken();
  try {
    if (user && token) await deleteDoc(doc(db, 'users', user.uid, 'fcmTokens', token));
    const messaging = await getMessagingSafe();
    if (messaging) await deleteToken(messaging).catch(() => {});
  } catch (error) { console.warn('Notification disable failed:', error); }
  storeToken(null);
  showToast('Bildirimler kapatıldı.');
  await renderNotifyState();
}

notifyToggle.addEventListener('click', async () => {
  notifyToggle.disabled = true;
  if (Notification.permission === 'granted' && storedToken()) await disableNotifications();
  else await enableNotifications();
});

// Giriş yapılınca: izin zaten verilmişse cihaz anahtarını tazele.
async function syncNotifications(user) {
  await renderNotifyState();
  if (!user || !('Notification' in window) || Notification.permission !== 'granted' || !storedToken()) return;
  try { await saveCurrentToken(user); } catch (error) { console.warn('Token refresh failed:', error); }
}

// Çıkışta bu cihazın anahtarını sil: aynı cihazda başka biri giriş yaparsa önceki kişinin bildirimleri gelmesin.
async function signOutUser() {
  const user = auth.currentUser;
  const token = storedToken();
  if (user && token) {
    await deleteDoc(doc(db, 'users', user.uid, 'fcmTokens', token)).catch(() => {});
    const messaging = await getMessagingSafe();
    if (messaging) await deleteToken(messaging).catch(() => {});
    storeToken(null);
  }
  await signOut(auth);
}

// ───────── Hesabımı sil (KVKK m.11) ─────────
// Silme sunucuda (/api/delete-account) yapılır; onay için "SİL" yazılır. Ayrıntı: api/delete-account.js
const deleteModal = document.getElementById('deleteModal');
const deleteConfirm = document.getElementById('deleteConfirm');
const deleteSubmit = document.getElementById('deleteSubmit');
// "sil", "SİL" ve İngilizce klavyedeki "SIL" kabul edilir.
const deleteOk = () => deleteConfirm.value.trim().toLocaleUpperCase('tr-TR').replace(/I/g, 'İ') === 'SİL';
function deleteMsg(text, type = '') {
  const el = document.getElementById('deleteMessage');
  el.textContent = text;
  el.className = 'auth-message' + (type ? ' ' + type : '');
}
function closeDelete() { if (!deleteSubmit.dataset.busy) deleteModal.classList.remove('show'); }
document.getElementById('deleteAccountBtn').addEventListener('click', () => {
  if (!auth.currentUser) return;
  deleteConfirm.value = '';
  deleteSubmit.disabled = true;
  deleteMsg('');
  deleteModal.classList.add('show');
});
deleteConfirm.addEventListener('input', () => { deleteSubmit.disabled = !deleteOk(); });
document.getElementById('closeDelete').addEventListener('click', closeDelete);
document.getElementById('deleteCancel').addEventListener('click', closeDelete);
deleteModal.addEventListener('click', e => { if (e.target === deleteModal) closeDelete(); });
deleteSubmit.addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user || !deleteOk()) return;
  deleteSubmit.disabled = true;
  deleteSubmit.dataset.busy = '1';
  deleteMsg('Hesabın siliniyor, lütfen bekle…');
  try {
    const idToken = await user.getIdToken(true);
    const res = await fetch('/api/delete-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ confirm: 'SİL' })
    });
    if (!res.ok) throw new Error(`delete ${res.status}`);
    // Bu cihazdaki bildirim aboneliğini ve yerel kayıtları temizle, oturumu kapat.
    const messaging = await getMessagingSafe().catch(() => null);
    if (messaging) await deleteToken(messaging).catch(() => {});
    storeToken(null);
    try {
      Object.keys(localStorage).filter(k => k.startsWith('fiyomo')).forEach(k => localStorage.removeItem(k));
      sessionStorage.clear();
    } catch {}
    await signOut(auth).catch(() => {});
    delete deleteSubmit.dataset.busy;
    deleteModal.classList.remove('show');
    closeProfile();
    window.showFiyomoToast?.('Hesabın ve verilerin silindi. Seni yeniden görmek isteriz.');
  } catch (error) {
    console.error('Account deletion failed:', error?.message || error);
    delete deleteSubmit.dataset.busy;
    deleteSubmit.disabled = !deleteOk();
    deleteMsg('Hesap silinemedi. Lütfen tekrar dene; sorun sürerse hello@mentorise.net adresine yaz.', 'error');
  }
});

// İlk ilgi veya plandan sonra, izin henüz sorulmadıysa nazikçe öner.
async function maybeOfferNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  let dismissed = false;
  try { dismissed = localStorage.getItem('fiyomoNotifyAsked') === '1'; } catch { /* depolama kapalı */ }
  if (dismissed || !(await getMessagingSafe())) return;
  setTimeout(() => { notifyPrompt.hidden = false; }, 1200);
}
function dismissNotifyPrompt() {
  notifyPrompt.hidden = true;
  try { localStorage.setItem('fiyomoNotifyAsked', '1'); } catch { /* depolama kapalı */ }
}
document.getElementById('notifyPromptClose').addEventListener('click', dismissNotifyPrompt);
document.getElementById('notifyPromptYes').addEventListener('click', async () => {
  dismissNotifyPrompt();
  await enableNotifications();
});

// Olay bildirimi: sunucu her şeyi kendisi doğrular; hata olursa sessizce geçilir.
async function notifyEvent(type, payload) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ type, ...payload }),
      keepalive: true
    });
  } catch (error) { console.warn('Notify failed:', error); }
}

// ───────── Film yorumları ve topluluk (Faz 2) ─────────
// reviews/{filmId}_{uid}: kişi başına film başına bir yorum. Beğeniler reviews/{id}/likes/{uid} + likeCount sayacı.
const reviewFeed = document.getElementById('reviewFeed');
const reviewModal = document.getElementById('reviewModal');
const reviewFilmBox = document.getElementById('reviewFilm');
const reviewSearchWrap = document.getElementById('reviewSearchWrap');
const reviewSearch = document.getElementById('reviewSearch');
const reviewResults = document.getElementById('reviewResults');
const reviewForm = document.getElementById('reviewForm');
const starPicker = document.getElementById('starPicker');
const starLabel = document.getElementById('starLabel');
const reviewText = document.getElementById('reviewText');
const reviewCount = document.getElementById('reviewCount');
const saveReviewBtn = document.getElementById('saveReview');
const deleteReviewBtn = document.getElementById('deleteReview');
const filmModal = document.getElementById('filmModal');
const STAR_TEXT = ['Puan ver', 'Beğenmedim', 'Fena değil', 'İyiydi', 'Çok iyi', 'Muhteşem'];
const PHOTO_OK = /^https:\/\/(lh\d+\.googleusercontent\.com\/|firebasestorage\.googleapis\.com\/|[a-z0-9]+\.public\.blob\.vercel-storage\.com\/profile-photos\/[A-Za-z0-9]+\/[A-Za-z0-9._-]+$)/;
let stopReviewFeed = null;
let reviewFilm = null;      // {id, title, year, poster}
let reviewRating = 0;
let reviewExists = false;
let openFilmData = null;
const likeState = new Map(); // reviewId → true/false (benim beğenim)

function relTime(t) {
  const ms = tsMillis(t);
  if (!ms) return 'az önce';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} gün önce`;
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}
function starsText(n) { return '★'.repeat(n) + '☆'.repeat(5 - n); }
function filmOf(r) { return { id: r.movieId, title: r.movieTitle, year: r.movieYear || '', poster: r.moviePoster || '' }; }

function startReviews(user) {
  if (stopReviewFeed) { stopReviewFeed(); stopReviewFeed = null; }
  likeState.clear();
  if (!user) {
    reviewFeed.replaceChildren(emptyState('Yorumları görmek için giriş yap.'));
    reviewModal.classList.remove('show');
    filmModal.classList.remove('show');
    return;
  }
  reviewFeed.replaceChildren(emptyState('Yorumlar yükleniyor…'));
  stopReviewFeed = onSnapshot(query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(30)), snap => {
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    reviewFeed.replaceChildren();
    if (!items.length) { reviewFeed.append(emptyState('Henüz yorum yok. İzlediğin bir filmi ilk sen yorumla!')); return; }
    items.forEach(r => reviewFeed.append(reviewCard(r)));
  }, error => {
    console.error('Review feed error:', error);
    reviewFeed.replaceChildren(emptyState('Yorumlar yüklenemedi. Sayfayı yenilemeyi dene.'));
  });
}

function reviewCard(r, { compact = false } = {}) {
  const me = auth.currentUser?.uid;
  const own = r.uid === me;
  const card = document.createElement('article');
  card.className = 'review-card' + (compact ? ' compact' : '');

  if (!compact) {
    const poster = document.createElement('button');
    poster.type = 'button';
    poster.className = 'review-poster';
    poster.setAttribute('aria-label', `${r.movieTitle} film sayfası`);
    poster.append(posterThumb(filmOf(r), 'review-poster-img'));
    poster.onclick = () => openFilm(filmOf(r));
    card.append(poster);
  }

  const body = document.createElement('div');
  body.className = 'review-body';
  if (!compact) {
    const title = document.createElement('button');
    title.type = 'button';
    title.className = 'review-title';
    title.textContent = r.movieTitle + (r.movieYear ? ` (${r.movieYear})` : '');
    title.onclick = () => openFilm(filmOf(r));
    body.append(title);
  }
  const stars = document.createElement('div');
  stars.className = 'review-stars';
  stars.textContent = starsText(Math.min(5, Math.max(1, r.rating || 1)));
  stars.setAttribute('aria-label', `${r.rating} / 5 yıldız`);
  body.append(stars);
  if (r.text) {
    const p = document.createElement('p');
    p.className = 'review-text';
    p.textContent = r.text;
    body.append(p);
  }

  const foot = document.createElement('div');
  foot.className = 'review-foot';
  const author = document.createElement('span');
  author.className = 'review-author';
  const avatar = document.createElement('span');
  avatar.className = 'review-avatar';
  if (r.authorPhoto && PHOTO_OK.test(r.authorPhoto)) {
    const img = document.createElement('img');
    img.src = r.authorPhoto; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    avatar.append(img);
  } else avatar.textContent = initials(r.authorName);
  const who = document.createElement('span');
  who.textContent = `${own ? 'Sen' : (r.authorName || 'FIYOMO üyesi')} · ${relTime(r.createdAt)}`;
  author.append(avatar, who);

  const actions = document.createElement('span');
  actions.className = 'review-actions';
  const like = document.createElement('button');
  like.type = 'button';
  like.className = 'review-like';
  let count = Math.max(0, r.likeCount || 0);
  const paint = liked => {
    like.classList.toggle('liked', !!liked);
    like.innerHTML = `${iconSvg('heart')} ${Number(count)}`;
    like.setAttribute('aria-pressed', liked ? 'true' : 'false');
  };
  paint(likeState.get(r.id));
  if (own) { like.disabled = true; like.title = 'Kendi yorumunu beğenemezsin'; }
  else {
    like.title = 'Beğen';
    if (!likeState.has(r.id) && me) {
      getDoc(doc(db, 'reviews', r.id, 'likes', me)).then(s => { likeState.set(r.id, s.exists()); paint(s.exists()); }).catch(() => {});
    }
    like.onclick = async () => {
      if (like.dataset.busy) return;
      if (!requireVerified()) return;
      like.dataset.busy = '1';
      const liked = !!likeState.get(r.id);
      likeState.set(r.id, !liked);
      count += liked ? -1 : 1;
      paint(!liked);
      try {
        const batch = writeBatch(db);
        const likeRef = doc(db, 'reviews', r.id, 'likes', me);
        if (liked) batch.delete(likeRef);
        else batch.set(likeRef, { uid: me, createdAt: serverTimestamp() });
        batch.update(doc(db, 'reviews', r.id), { likeCount: increment(liked ? -1 : 1) });
        await batch.commit();
      } catch (error) {
        console.error('Like failed:', error);
        likeState.set(r.id, liked);
        count += liked ? 1 : -1;
        paint(liked);
        showToast('Beğeni kaydedilemedi. Lütfen tekrar dene.');
      } finally { delete like.dataset.busy; }
    };
  }
  actions.append(like);

  if (own) {
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'review-mini';
    edit.textContent = 'Düzenle';
    edit.onclick = () => { filmModal.classList.remove('show'); openReview(filmOf(r)); };
    actions.append(edit);
  } else {
    const report = document.createElement('button');
    report.type = 'button';
    report.className = 'review-mini';
    report.innerHTML = iconSvg('flag');
    report.title = 'Uygunsuz yorumu bildir';
    report.setAttribute('aria-label', 'Uygunsuz yorumu bildir');
    report.onclick = async () => {
      if (!confirm('Bu yorumu uygunsuz olarak bildirmek istiyor musun? Ekibimiz inceleyecek.')) return;
      try {
        await addDoc(collection(db, 'reports'), { reporterUid: me, reportedUid: r.uid, reviewId: r.id, reason: 'inappropriate', createdAt: serverTimestamp() });
        report.disabled = true;
        showToast('Teşekkürler, yorumu inceleyeceğiz.');
      } catch (error) {
        console.error('Review report failed:', error);
        showToast('Bildirim gönderilemedi. Lütfen tekrar dene.');
      }
    };
    actions.append(report);
  }
  foot.append(author, actions);
  body.append(foot);
  card.append(body);
  return card;
}

// ── Yorum yazma ──
function setRating(v) {
  reviewRating = v;
  starPicker.querySelectorAll('button').forEach(b => {
    const on = Number(b.dataset.v) <= v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', Number(b.dataset.v) === v ? 'true' : 'false');
  });
  starLabel.textContent = STAR_TEXT[v];
}
starPicker.querySelectorAll('button').forEach(b => b.addEventListener('click', () => setRating(Number(b.dataset.v))));
reviewText.addEventListener('input', () => { reviewCount.textContent = `${reviewText.value.length}/500`; });

function closeReviewResults() { reviewResults.hidden = true; reviewResults.replaceChildren(); }
function resetReviewModal() {
  reviewFilm = null; reviewExists = false;
  reviewFilmBox.hidden = true; reviewFilmBox.replaceChildren();
  reviewSearchWrap.hidden = false; reviewSearch.value = '';
  closeReviewResults();
  reviewForm.hidden = true;
  reviewText.value = ''; reviewCount.textContent = '0/500';
  setRating(0);
  deleteReviewBtn.hidden = true;
  saveReviewBtn.textContent = 'Yorumu paylaş';
  saveReviewBtn.disabled = false;
  document.getElementById('reviewHeading').textContent = 'Hangi filmi izledin?';
}
function openReview(film = null) {
  if (!auth.currentUser) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (!requireVerified()) return;
  resetReviewModal();
  reviewModal.classList.add('show');
  if (film && Number.isInteger(film.id)) selectReviewFilm(film);
  else setTimeout(() => reviewSearch.focus(), 50);
}
function closeReview() { reviewModal.classList.remove('show'); closeReviewResults(); }

async function selectReviewFilm(film) {
  reviewFilm = { id: film.id, title: String(film.title || '').slice(0, 200), year: String(film.year || '').slice(0, 4), poster: tmdbPoster(film.poster) ? film.poster : '' };
  closeReviewResults();
  reviewSearchWrap.hidden = true;
  const label = document.createElement('div');
  const t = document.createElement('strong');
  t.textContent = reviewFilm.title;
  const y = document.createElement('small');
  y.textContent = reviewFilm.year;
  label.append(t, y);
  const change = document.createElement('button');
  change.type = 'button';
  change.className = 'review-mini';
  change.textContent = 'Değiştir';
  change.onclick = () => { resetReviewModal(); reviewSearch.focus(); };
  reviewFilmBox.replaceChildren(posterThumb(reviewFilm), label, change);
  reviewFilmBox.hidden = false;
  document.getElementById('reviewHeading').textContent = 'Puanın ve yorumun';
  reviewForm.hidden = false;
  saveReviewBtn.disabled = true;
  try {
    const snap = await getDoc(doc(db, 'reviews', `${reviewFilm.id}_${auth.currentUser.uid}`));
    if (reviewFilm?.id !== film.id) return;
    reviewExists = snap.exists();
    if (reviewExists) {
      const d = snap.data();
      setRating(d.rating || 0);
      reviewText.value = d.text || '';
      reviewCount.textContent = `${reviewText.value.length}/500`;
      saveReviewBtn.textContent = 'Güncelle';
      deleteReviewBtn.hidden = false;
    }
  } catch (error) { console.warn('Review load failed:', error); }
  saveReviewBtn.disabled = false;
}

let reviewTimer = null, reviewSeq = 0;
async function searchReviewFilms(q) {
  const seq = ++reviewSeq;
  try {
    const r = await fetch(`/api/search-movie?q=${encodeURIComponent(q)}`);
    const data = await r.json();
    if (seq !== reviewSeq) return;
    const movies = (Array.isArray(data.movies) ? data.movies : []).filter(m => Number.isInteger(m.id));
    reviewResults.replaceChildren();
    if (!movies.length) {
      reviewResults.append(Object.assign(document.createElement('div'), { className: 'fav-note', textContent: r.ok ? 'Sonuç bulunamadı. Farklı bir ad dene.' : 'Arama şu an çalışmıyor. Biraz sonra tekrar dene.' }));
    }
    movies.forEach(m => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'fav-option';
      opt.setAttribute('role', 'option');
      const label = document.createElement('span');
      const t = document.createElement('strong');
      t.textContent = m.title;
      const y = document.createElement('small');
      y.textContent = m.year || '';
      label.append(t, y);
      opt.append(posterThumb(m), label);
      opt.onclick = () => selectReviewFilm(m);
      reviewResults.append(opt);
    });
    reviewResults.hidden = false;
  } catch { if (seq === reviewSeq) closeReviewResults(); }
}
reviewSearch.addEventListener('input', () => {
  clearTimeout(reviewTimer);
  const q = reviewSearch.value.trim();
  if (q.length < 2) { reviewSeq++; closeReviewResults(); return; }
  reviewTimer = setTimeout(() => searchReviewFilms(q), 300);
});
reviewSearch.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeReviewResults();
  if (e.key === 'Enter') { e.preventDefault(); reviewResults.querySelector('.fav-option')?.click(); }
});

saveReviewBtn.addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user || !reviewFilm) return;
  if (!reviewRating) { showToast('Önce 1–5 arası puan ver.'); return; }
  const text = reviewText.value.trim().slice(0, 500);
  const mine = myPhoto(user);
  const photo = PHOTO_OK.test(mine) && mine.length <= 2048 ? mine : '';
  const fields = {
    movieTitle: reviewFilm.title || 'Film',
    movieYear: reviewFilm.year,
    moviePoster: reviewFilm.poster,
    authorName: String(currentProfile?.displayName || user.displayName || 'FIYOMO Üyesi').trim().slice(0, 80) || 'FIYOMO Üyesi',
    authorPhoto: photo,
    rating: reviewRating,
    text,
    updatedAt: serverTimestamp()
  };
  const ref = doc(db, 'reviews', `${reviewFilm.id}_${user.uid}`);
  saveReviewBtn.disabled = true;
  try {
    if (reviewExists) await updateDoc(ref, fields);
    else await setDoc(ref, { ...fields, movieId: reviewFilm.id, uid: user.uid, likeCount: 0, createdAt: serverTimestamp() });
    showToast(reviewExists ? 'Yorumun güncellendi.' : 'Yorumun paylaşıldı!');
    const film = reviewFilm;
    closeReview();
    if (filmModal.classList.contains('show') && openFilmData?.id === film.id) openFilm(film);
  } catch (error) {
    console.error('Review save failed:', error);
    showToast('Yorum kaydedilemedi. Lütfen tekrar dene.');
    saveReviewBtn.disabled = false;
  }
});
deleteReviewBtn.addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user || !reviewFilm || !reviewExists) return;
  if (!confirm('Bu yorumu silmek istediğine emin misin?')) return;
  try {
    const film = reviewFilm;
    await deleteDoc(doc(db, 'reviews', `${film.id}_${user.uid}`));
    showToast('Yorumun silindi.');
    closeReview();
    if (filmModal.classList.contains('show') && openFilmData?.id === film.id) openFilm(film);
  } catch (error) {
    console.error('Review delete failed:', error);
    showToast('Yorum silinemedi. Lütfen tekrar dene.');
  }
});
document.getElementById('openReview').addEventListener('click', () => openReview());
document.getElementById('closeReview').addEventListener('click', closeReview);
reviewModal.addEventListener('click', e => { if (e.target === reviewModal) closeReview(); });
document.addEventListener('click', e => { if (!reviewResults.hidden && !e.target.closest('#reviewSearchWrap')) closeReviewResults(); });

// ── Film sayfası ──
async function openFilm(film) {
  if (!auth.currentUser) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (!Number.isInteger(film?.id)) return;
  openFilmData = film;
  const posterBox = document.getElementById('filmPoster');
  const url = tmdbPoster(film.poster, 'w185');
  if (url) { const img = document.createElement('img'); img.src = url; img.alt = ''; posterBox.replaceChildren(img); }
  else posterBox.innerHTML = iconSvg('film');
  document.getElementById('filmTitle').textContent = film.title + (film.year ? ` (${film.year})` : '');
  const stats = document.getElementById('filmStats');
  stats.textContent = 'Yükleniyor…';
  const list = document.getElementById('filmReviews');
  list.replaceChildren();
  filmModal.classList.add('show');
  try {
    const snap = await getDocs(query(collection(db, 'reviews'), where('movieId', '==', film.id), limit(200)));
    if (openFilmData?.id !== film.id) return;
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0) || tsMillis(b.createdAt) - tsMillis(a.createdAt));
    const mine = items.some(r => r.uid === auth.currentUser?.uid);
    document.getElementById('filmReviewBtn').innerHTML = mine ? `${iconSvg('edit')} Yorumunu düzenle` : `${iconSvg('star')} Yorumla`;
    if (!items.length) {
      stats.textContent = 'Henüz yorum yok';
      list.append(emptyState('Bu filmi ilk yorumlayan sen ol!'));
      return;
    }
    const avg = items.reduce((s, r) => s + (r.rating || 0), 0) / items.length;
    stats.replaceChildren();
    const big = document.createElement('strong');
    big.textContent = `★ ${avg.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
    const small = document.createElement('span');
    small.textContent = ` / 5 · ${items.length} yorum`;
    stats.append(big, small);
    items.forEach(r => list.append(reviewCard(r, { compact: true })));
  } catch (error) {
    console.error('Film reviews failed:', error);
    stats.textContent = '';
    list.append(emptyState('Yorumlar yüklenemedi.'));
  }
}
function closeFilm() { filmModal.classList.remove('show'); openFilmData = null; }
document.getElementById('closeFilm').addEventListener('click', closeFilm);
filmModal.addEventListener('click', e => { if (e.target === filmModal) closeFilm(); });
document.getElementById('filmReviewBtn').addEventListener('click', () => { const f = openFilmData; closeFilm(); if (f) openReview(f); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (reviewModal.classList.contains('show')) closeReview();
  else if (filmModal.classList.contains('show')) closeFilm();
});

// ── Profil: yorumladığın filmler ──
async function loadMyReviews() {
  const box = document.getElementById('myReviews');
  const countEl = document.getElementById('myReviewCount');
  const uid = auth.currentUser?.uid;
  if (!box || !uid) return;
  try {
    const snap = await getDocs(query(collection(db, 'reviews'), where('uid', '==', uid), limit(100)));
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt));
    countEl.textContent = items.length ? `(${items.length})` : '';
    box.replaceChildren();
    if (!items.length) {
      box.append(Object.assign(document.createElement('span'), { className: 'fav-empty', textContent: 'Henüz film yorumlamadın.' }));
      return;
    }
    items.forEach(r => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'my-review';
      b.title = `${r.movieTitle} — düzenle`;
      const t = document.createElement('span');
      t.className = 'my-review-title';
      t.textContent = r.movieTitle;
      const s = document.createElement('span');
      s.className = 'my-review-stars';
      s.textContent = '★'.repeat(r.rating || 0);
      b.append(posterThumb(filmOf(r), 'my-review-poster'), t, s);
      b.onclick = () => { closeProfile(); openReview(filmOf(r)); };
      box.append(b);
    });
  } catch (error) {
    console.warn('My reviews failed:', error);
    countEl.textContent = '';
  }
}

// ───────── Faz 3: davet bağlantısı ─────────
// Bağlantı: https://www.fiyomo.com/?davet=<uid>. Açılış sayfası veya uygulama davet edeni
// 30 gün saklar; yeni üye ilk profilini oluşturunca referrals/<uid> kaydı bir kez yazılır.
const REF_KEY = 'fiyomoRef';
const REF_UID = /^[A-Za-z0-9]{20,40}$/;
const REF_TTL = 30 * 86400000;
(() => {
  const ref = new URLSearchParams(location.search).get('davet');
  if (ref && REF_UID.test(ref)) {
    try { localStorage.setItem(REF_KEY, JSON.stringify({ uid: ref, at: Date.now() })); } catch {}
  }
})();

async function recordReferral(user) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(REF_KEY) || 'null'); } catch {}
  try { localStorage.removeItem(REF_KEY); } catch {}
  if (!saved || !REF_UID.test(saved.uid || '') || saved.uid === user.uid || Date.now() - (saved.at || 0) > REF_TTL) return;
  try {
    await setDoc(doc(db, 'referrals', user.uid), { inviterUid: saved.uid, createdAt: serverTimestamp() });
  } catch (error) {
    console.warn('Referral not recorded:', error?.code || error);
  }
}

// ───────── Paylaşım kartı: "Yanımdaki koltuk boş" ─────────
// Plan sahibi planını Instagram hikâyesi / WhatsApp için 1080×1920 görsel ve bağlantı olarak paylaşır.
// Bağlantı planı açar, plan sahibini davet eden olarak sayar (?davet) ve kaynağı "paylasim" yapar.
const shareModal = document.getElementById('shareModal');
const shareImg = document.getElementById('shareImg');
let shareCurrent = null; // { item, blob, url }

function planShareUrl(item) {
  const p = new URLSearchParams({ plan: item.id, kaynak: 'paylasim' });
  if (REF_UID.test(item.ownerUid || '')) p.set('davet', item.ownerUid);
  return `${location.origin}/app/?${p}`;
}
function loadCanvasImage(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
// Metni genişliğe göre satırlara böler (en çok maxLines satır, fazlası "…").
function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last.trimEnd() + '…';
  }
  return lines;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
async function drawShareCard(item) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  try { await Promise.all(['800 90px Poppins', '600 40px Poppins', '500 36px Poppins'].map(f => document.fonts.load(f))); } catch {}
  const F = (w, s) => `${w} ${s}px Poppins, "Segoe UI", sans-serif`;

  // Zemin
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1A1A2E'); bg.addColorStop(.55, '#3a2350'); bg.addColorStop(1, '#5b2a4f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * .85, 260, 0, W * .85, 260, 520);
  glow.addColorStop(0, '#FF5C5C55'); glow.addColorStop(1, '#FF5C5C00');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  // Logo + marka
  const mark = await loadCanvasImage('/assets/fiyomo-mark.svg');
  if (mark) ctx.drawImage(mark, 90, 120, 96, 96);
  ctx.fillStyle = '#fff'; ctx.font = F(800, 58); ctx.textBaseline = 'middle';
  ctx.fillText('FIYOMO', mark ? 206 : 90, 170);

  // Başlık
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFC66D'; ctx.font = F(800, 40);
  ctx.fillText('İSTANBUL · FİLM PLANI', 90, 360);
  ctx.fillStyle = '#fff'; ctx.font = F(800, 104);
  ctx.fillText('Yanımdaki', 90, 480);
  ctx.fillText('koltuk boş 🍿', 90, 600);

  // Afiş kartı
  const poster = await loadCanvasImage(typeof item.moviePoster === 'string' && item.moviePoster.startsWith('https://image.tmdb.org/')
    ? item.moviePoster.replace(/\/w\d+\//, '/w500/') : '');
  const px = 90, py = 690, pw = 900, ph = 760;
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 48);
  ctx.clip();
  if (poster) {
    // "cover": afişi kartı dolduracak şekilde ortala
    const s = Math.max(pw / poster.width, ph / poster.height);
    const dw = poster.width * s, dh = poster.height * s;
    ctx.drawImage(poster, px + (pw - dw) / 2, py + (ph - dh) * .25, dw, dh);
  } else {
    const pg = ctx.createLinearGradient(px, py, px + pw, py + ph);
    pg.addColorStop(0, '#FF5C5C'); pg.addColorStop(1, '#1A1A2E');
    ctx.fillStyle = pg; ctx.fillRect(px, py, pw, ph);
    ctx.font = F(800, 220); ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff40';
    ctx.fillText('🎬', px + pw / 2, py + ph / 2 + 60); ctx.textAlign = 'left';
  }
  const shade = ctx.createLinearGradient(0, py + ph * .35, 0, py + ph);
  shade.addColorStop(0, '#14121f00'); shade.addColorStop(1, '#14121ff2');
  ctx.fillStyle = shade; ctx.fillRect(px, py, pw, ph);
  ctx.restore();

  // Film adı ve ayrıntılar (afişin altında)
  ctx.fillStyle = '#fff'; ctx.font = F(800, 64);
  const titleLines = wrapLines(ctx, item.movie || 'Film planı', pw - 80, 2);
  let ty = py + ph - 60 - (titleLines.length - 1) * 74 - 120;
  titleLines.forEach(l => { ctx.fillText(l, px + 40, ty); ty += 74; });
  ctx.font = F(600, 38); ctx.fillStyle = '#ffffffe0';
  ctx.fillText('📍 ' + wrapLines(ctx, item.cinema || 'Sinema belli değil', pw - 140, 1)[0], px + 40, ty + 10);
  ctx.fillStyle = '#FFC66D';
  ctx.fillText('🗓️ ' + whenLabel(item.when), px + 40, ty + 70);

  // Davet cümlesi
  ctx.font = F(500, 40); ctx.fillStyle = '#ffffffd9';
  wrapLines(ctx, `“${item.message || defaultInviteMessage(item.kind)}”`, 900, 2)
    .forEach((l, i) => ctx.fillText(l, 90, 1560 + i * 56));

  // Çağrı
  roundRect(ctx, 90, 1690, 900, 130, 65);
  ctx.fillStyle = '#FF5C5C'; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = F(800, 46); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('Benimle gel → fiyomo.com', W / 2, 1755);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  return new Promise(resolve => c.toBlob(b => resolve(b), 'image/png'));
}

async function openShare(item, justPublished = false) {
  if (!shareModal || !item?.id) return;
  const url = planShareUrl(item);
  shareCurrent = { item, blob: null, url };
  document.getElementById('shareHeading').textContent = justPublished ? 'Planın yayında! Paylaş, daha hızlı eşleş' : 'Planını paylaş';
  document.getElementById('shareLink').value = url;
  shareImg.removeAttribute('src');
  shareModal.classList.add('busy', 'show');
  const blob = await drawShareCard(item).catch(() => null);
  if (shareCurrent?.item !== item) return;
  shareCurrent.blob = blob;
  if (blob) shareImg.src = URL.createObjectURL(blob);
  shareModal.classList.remove('busy');
  const file = blob && new File([blob], 'fiyomo-plan.png', { type: 'image/png' });
  document.getElementById('shareNative').hidden = !(file && navigator.canShare?.({ files: [file] }));
}
function shareText(item) {
  return `Yanımdaki koltuk boş 🍿 ${item.movie} · ${item.cinema} · ${whenLabel(item.when)}. Benimle gelmek ister misin?`;
}
document.getElementById('shareNative')?.addEventListener('click', async () => {
  const s = shareCurrent;
  if (!s?.blob) return;
  try {
    await navigator.share({ files: [new File([s.blob], 'fiyomo-plan.png', { type: 'image/png' })], text: `${shareText(s.item)} ${s.url}` });
  } catch (error) { if (error?.name !== 'AbortError') showToast('Paylaşılamadı. Görseli indirip paylaşabilirsin.'); }
});
document.getElementById('shareDownload')?.addEventListener('click', () => {
  const s = shareCurrent;
  if (!s?.blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(s.blob);
  a.download = 'fiyomo-plan.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
document.getElementById('shareWhatsapp')?.addEventListener('click', () => {
  const s = shareCurrent;
  if (!s) return;
  window.open(`https://wa.me/?text=${encodeURIComponent(`${shareText(s.item)} ${s.url}`)}`, '_blank', 'noopener');
});
document.getElementById('shareCopy')?.addEventListener('click', async e => {
  const s = shareCurrent;
  const b = e.currentTarget;
  if (!s) return;
  try { await navigator.clipboard.writeText(s.url); b.textContent = 'Kopyalandı ✓'; }
  catch { document.getElementById('shareLink').select(); }
  setTimeout(() => { b.textContent = 'Bağlantıyı kopyala'; }, 1800);
});
// Yerel önizleme için (yalnızca tarayıcıda görsel çizer, hiçbir şey yazmaz): window.__fiyomoSharePreview(plan)
window.__fiyomoSharePreview = item => openShare(item);
document.getElementById('closeShare')?.addEventListener('click', () => shareModal.classList.remove('show'));
shareModal?.addEventListener('click', e => { if (e.target === shareModal) shareModal.classList.remove('show'); });

// Paylaşılan bağlantıyla gelen (?plan=<id>): akış yüklenince o planın kartına git ve vurgula.
// Planlar yalnızca üyelere açık: giriş yapmamış ziyaretçiye önce kayıt/giriş penceresi açılır,
// plan kimliği sekme boyunca saklanır (Google yönlendirmeli girişte adres değişse de kaybolmaz).
const PLAN_KEY = 'fiyomoPlan';
const PLAN_ID_RE = /^[A-Za-z0-9]{10,40}$/;
let pendingPlanId = (() => {
  const id = new URLSearchParams(location.search).get('plan');
  if (id && PLAN_ID_RE.test(id)) { try { sessionStorage.setItem(PLAN_KEY, id); } catch {} return id; }
  try { const saved = sessionStorage.getItem(PLAN_KEY); return saved && PLAN_ID_RE.test(saved) ? saved : null; } catch { return null; }
})();
let sharedPlanPrompted = false;
let highlightPlanId = null; // vurgulanan paylaşılan plan (yeniden çizimlerde korunur)
function clearSharedPlan() {
  pendingPlanId = null;
  try { sessionStorage.removeItem(PLAN_KEY); } catch {}
}
function focusSharedPlan() {
  if (!pendingPlanId) return;
  if (!auth.currentUser) {
    // Oturum durumu belli olduktan sonra (onAuthStateChanged) bir kez sor.
    if (!sharedPlanPrompted) {
      sharedPlanPrompted = true;
      setMode('signup');
      openAuth();
      authHeading.textContent = 'Sana bir film planı paylaşıldı';
      authDescription.textContent = 'Planı görmek ve "İlgileniyorum" demek için ücretsiz hesap oluştur ya da giriş yap.';
    }
    return;
  }
  if (!sharedFeedLoaded) return;
  const card = [...dateCards.querySelectorAll('.datecard')].find(c => c.dataset.id === pendingPlanId);
  if (!card) {
    clearSharedPlan();
    showToast('Bu plan artık açık değil. Diğer planlara göz at.');
    return;
  }
  const id = pendingPlanId;
  clearSharedPlan();
  // Liste hemen ardından yeniden çizilebilir (ilgi durumları, sayaç düzeltmesi); kart öğesi değişir.
  // Bu yüzden vurgu kimlikle tutulur (renderSharedInvites uygular) ve kaydırma anlık karta yapılır.
  highlightPlanId = id;
  card.classList.add('shared-focus');
  const liveCard = () => [...dateCards.querySelectorAll('.datecard')].find(c => c.dataset.id === id);
  const scrollToCard = () => {
    const c = liveCard();
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) c.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  setTimeout(scrollToCard, 400);
  setTimeout(scrollToCard, 1500);
  setTimeout(() => { highlightPlanId = null; liveCard()?.classList.remove('shared-focus'); }, 7000);
}

// ───────── Kaynak bağlantısı (?kaynak=afis-kanyon, ?kaynak=instagram) ─────────
// Afiş QR'ları ve paylaşımlar için: yeni üyenin hangi bağlantıdan geldiği 30 gün saklanır,
// ilk profil oluşunca signupSources/<uid> kaydı bir kez yazılır. Yönetici panelinde kaynağa göre sayılır.
const SRC_KEY = 'fiyomoSrc';
const SRC_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
function normalizeSource(raw) {
  const s = String(raw || '').trim().toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşü]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c])
    .replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return SRC_RE.test(s) ? s : '';
}
(() => {
  const src = normalizeSource(new URLSearchParams(location.search).get('kaynak'));
  if (src) { try { localStorage.setItem(SRC_KEY, JSON.stringify({ source: src, at: Date.now() })); } catch {} }
})();
async function recordSource(user) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SRC_KEY) || 'null'); } catch {}
  try { localStorage.removeItem(SRC_KEY); } catch {}
  const source = normalizeSource(saved?.source);
  if (!source || Date.now() - (saved.at || 0) > REF_TTL) return;
  try {
    await setDoc(doc(db, 'signupSources', user.uid), { source, createdAt: serverTimestamp() });
  } catch (error) {
    console.warn('Source not recorded:', error?.code || error);
  }
}

function inviteUrl(uid) { return `${location.origin}/?davet=${uid}`; }

async function loadInviteCard() {
  const uid = auth.currentUser?.uid;
  const input = document.getElementById('inviteLink');
  const status = document.getElementById('inviteStatus');
  if (!uid || !input) return;
  input.value = inviteUrl(uid);
  try {
    const snap = await getCountFromServer(query(collection(db, 'referrals'), where('inviterUid', '==', uid)));
    const n = snap.data().count;
    status.textContent = n
      ? `${n} arkadaşın senin bağlantınla katıldı. Teşekkürler!`
      : 'Bağlantını paylaş; arkadaşların katıldığında burada göreceksin.';
  } catch (error) {
    console.warn('Invite count failed:', error?.code || error);
  }
}

document.getElementById('inviteShare')?.addEventListener('click', async () => {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const url = inviteUrl(uid);
  const button = document.getElementById('inviteShare');
  if (navigator.share) {
    try {
      await navigator.share({ title: 'FIYOMO', text: 'Filme tek başına gitme! FIYOMO\'da birlikte film izleyecek birini bul:', url });
      return;
    } catch (error) { if (error?.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = 'Kopyalandı';
    setTimeout(() => { button.textContent = 'Paylaş'; }, 1800);
  } catch {
    const input = document.getElementById('inviteLink');
    input.select();
  }
});
document.getElementById('inviteLink')?.addEventListener('focus', e => e.target.select());
// ───────── Faz 3: profil fotoğrafı yükleme ─────────
// Fotoğraf tarayıcıda ortadan kare kırpılıp 512 px'e küçültülür (WebP, desteklenmezse JPEG)
// ve /api/upload-photo'ya gönderilir. Sunucu doğrular, depoya yükler ve profile kendisi yazar.
const PHOTO_SIZE = 512;
const photoInput = document.getElementById('photoInput');
const photoHelp = document.getElementById('photoHelp');
const PHOTO_HELP = photoHelp?.textContent || '';

async function shrinkPhoto(file) {
  let source;
  try { source = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  const w = source.width, h = source.height, side = Math.min(w, h);
  if (!side) throw new Error('empty');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(PHOTO_SIZE, side);
  canvas.getContext('2d').drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  source.close?.();
  const toBlob = (type, q) => new Promise(r => canvas.toBlob(r, type, q));
  let blob = await toBlob('image/webp', 0.85);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg', 0.85);
  if (!blob) throw new Error('encode');
  return blob;
}
const blobToBase64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = reject;
  r.readAsDataURL(blob);
});

async function sendPhoto(method, image) {
  const user = auth.currentUser;
  const idToken = await user.getIdToken();
  const res = await fetch('/api/upload-photo', {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: method === 'POST' ? JSON.stringify({ image }) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'upload'), { status: res.status });
  return data.url || '';
}

function applyMyPhoto(url) {
  const user = auth.currentUser;
  if (!user) return;
  currentProfile = { ...(currentProfile || {}), photoURL: url };
  profileCache.delete(user.uid);
  setProfilePreview(profileFields.name.value || user.displayName || user.email, url);
  showSignedInUser(user);
}
function photoBusy(text) {
  document.querySelector('.profile-photo-wrap')?.classList.toggle('busy', !!text);
  if (photoHelp) photoHelp.textContent = text || PHOTO_HELP;
}

photoInput?.addEventListener('change', async () => {
  const file = photoInput.files?.[0];
  photoInput.value = '';
  if (!file || !auth.currentUser) return;
  if (!file.type.startsWith('image/')) { showToast('Lütfen bir fotoğraf seç.'); return; }
  if (file.size > 25 * 1024 * 1024) { showToast('Fotoğraf çok büyük (en fazla 25 MB).'); return; }
  photoBusy('Fotoğrafın yükleniyor…');
  try {
    const small = await shrinkPhoto(file);
    const url = await sendPhoto('POST', await blobToBase64(small));
    applyMyPhoto(url);
    showToast('Profil fotoğrafın güncellendi.');
  } catch (error) {
    console.error('Photo upload failed:', error);
    showToast(error.status === 503 ? 'Fotoğraf yükleme henüz açılmadı.' : error.message === 'format' || error.message === 'encode' || error.message === 'empty'
      ? 'Bu fotoğraf okunamadı. JPEG veya PNG bir fotoğraf dene.' : 'Fotoğraf yüklenemedi. Lütfen tekrar dene.');
  } finally {
    photoBusy('');
  }
});

document.getElementById('photoRemove')?.addEventListener('click', async () => {
  if (!auth.currentUser || !confirm('Profil fotoğrafın kaldırılsın mı?')) return;
  photoBusy('Fotoğrafın kaldırılıyor…');
  try {
    await sendPhoto('DELETE');
    applyMyPhoto('');
    showToast('Profil fotoğrafın kaldırıldı.');
  } catch (error) {
    console.error('Photo remove failed:', error);
    showToast('Fotoğraf kaldırılamadı. Lütfen tekrar dene.');
  } finally {
    photoBusy('');
  }
});