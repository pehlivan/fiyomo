
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, collection, addDoc, onSnapshot, query, orderBy, getDocs, updateDoc, where, writeBatch, increment } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  updateProfile, onAuthStateChanged, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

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
  setMessage('');
}
function friendlyError(error) {
  const messages = {
    'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı. Lütfen giriş yap.',
    'auth/invalid-email': 'Lütfen geçerli bir e-posta adresi gir.',
    'auth/weak-password': 'Lütfen daha güçlü bir şifre seç (en az 6 karakter).',
    'auth/invalid-credential': 'E-posta veya şifre hatalı.',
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
function showSignedInUser(user) {
  window.fiyomoUser = user ? {
    uid: user.uid,
    displayName: user.displayName || '',
    email: user.email || '',
    photoURL: user.photoURL || ''
  } : null;
  const label = user.displayName || user.email || 'Hesabım';
  accountBtn.textContent = user.displayName ? user.displayName.trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toLocaleUpperCase('tr-TR') : (user.email || 'U').slice(0,1).toLocaleUpperCase('tr-TR');
  accountBtn.title = label + ' · Profil';
  const accountPhoto = cssImageUrl(user.photoURL || '');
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
  genres: document.getElementById('profileGenres'),
  movies: document.getElementById('profileMovies')
};
let currentProfile = null;

function profileNotice(message, type = '') {
  profileMessage.textContent = message;
  profileMessage.className = 'auth-message' + (type ? ' ' + type : '');
}
function openProfile() {
  if (!auth.currentUser) { setMode('login'); openAuth(); return; }
  profileModal.classList.add('show');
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
  profileFields.movies.value = (data.favoriteMovies || []).join(', ');
  setProfilePreview(profileFields.name.value || user.email, user.photoURL);
}
async function loadOrCreateProfile(user) {
  const profileRef = doc(db, 'users', user.uid);
  const publicProfileRef = doc(db, 'publicProfiles', user.uid);
  const [snap, publicSnap] = await Promise.all([getDoc(profileRef), getDoc(publicProfileRef)]);
  if (snap.exists() || publicSnap.exists()) {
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
    photoURL: user.photoURL || '',
    age,
    gender: profileFields.gender.value,
    city: profileFields.city.value.trim() || 'İstanbul',
    district: profileFields.district.value.trim(),
    languages: splitCsv(profileFields.languages.value),
    bio: profileFields.bio.value.trim(),
    favoriteGenres: splitCsv(profileFields.genres.value),
    favoriteMovies: splitCsv(profileFields.movies.value),
    updatedAt: serverTimestamp()
  };
  try {
    const privateData = { uid: user.uid, email: user.email || '', updatedAt: serverTimestamp() };
    const publicData = {
      uid: user.uid,
      displayName,
      photoURL: user.photoURL || '',
      age,
      gender: profileFields.gender.value,
      city: profileFields.city.value.trim() || 'İstanbul',
      district: profileFields.district.value.trim(),
      languages: splitCsv(profileFields.languages.value),
      bio: profileFields.bio.value.trim(),
      favoriteGenres: splitCsv(profileFields.genres.value),
      favoriteMovies: splitCsv(profileFields.movies.value),
      updatedAt: serverTimestamp()
    };
    await Promise.all([
      setDoc(doc(db, 'users', user.uid), privateData, { merge: true }),
      setDoc(doc(db, 'publicProfiles', user.uid), publicData, { merge: true })
    ]);
    if (user.displayName !== displayName) await updateProfile(user, { displayName });
    currentProfile = { ...privateData, ...publicData };
    showSignedInUser({ ...user, displayName });
    setProfilePreview(displayName, user.photoURL);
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
  try { await signOut(auth); closeProfile(); window.showFiyomoToast?.('Çıkış yaptın.'); }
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

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (authMode === 'signup' && !document.getElementById('authConsent').checked) {
    setMessage('Devam etmek için 18 yaşından büyük olduğunu ve koşulları kabul ettiğini onaylamalısın.', 'error');
    return;
  }
  authSubmit.disabled = true;
  setMessage(authMode === 'signup' ? 'Hesabın oluşturuluyor…' : 'Giriş yapılıyor…');
  try {
    if (authMode === 'signup') {
      const credential = await createUserWithEmailAndPassword(auth, authEmail.value.trim(), authPassword.value);
      const displayName = authName.value.trim();
      if (displayName) await updateProfile(credential.user, { displayName });
    } else {
      await signInWithEmailAndPassword(auth, authEmail.value.trim(), authPassword.value);
    }
    closeAuth();
    authForm.reset();
    window.showFiyomoToast?.(authMode === 'signup' ? 'FIYOMO hesabın oluşturuldu.' : 'Tekrar hoş geldin!');
  } catch (error) { setMessage(friendlyError(error), 'error'); }
  finally { authSubmit.disabled = false; }
});

signOutButton.addEventListener('click', async () => {
  try {
    await signOut(auth);
    closeAuth();
    document.querySelector('.auth-tabs').classList.remove('auth-hidden');
    googleButton.classList.remove('auth-hidden');
    document.querySelector('.auth-divider').classList.remove('auth-hidden');
    authForm.classList.remove('auth-hidden');
    signOutButton.classList.add('auth-hidden');
    window.showFiyomoToast?.('Çıkış yaptın.');
  } catch (error) { setMessage(friendlyError(error), 'error'); }
});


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
    card.className = 'datecard';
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
    card.append(poster, details);
    dateCards.append(card);
  });
  document.getElementById('inviteCount').textContent = `${visible.length} açık plan`;
  if (!visible.length) {
    dateCards.append(emptyState(user ? 'Henüz açık plan yok. İlk planı sen oluştur!' : 'Topluluğun film planlarını görmek için giriş yap.'));
  }
  window.fiyomoApplyDateFilter?.();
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

async function toggleInviteInterest(item, button) {
  const user = auth.currentUser;
  if (!user) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (item.ownerUid === user.uid) { showToast('Bu senin kendi planın.'); return; }
  const interestRef = doc(db,'movieDates',item.id,'interests',user.uid);
  if (button) button.disabled = true;
  try {
    const existing = await getDoc(interestRef);
    const status = existing.exists() ? existing.data().status : null;
    if (status === 'accepted') {
      item.myInterest = existing.data();
      showToast('Bu planla zaten eşleştiniz.');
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
        photoURL:user.photoURL || '',
        status:'pending',
        createdAt:serverTimestamp(),
        updatedAt:serverTimestamp()
      };
      await writeInterestWithCounter(interestRef, item.id, +1, b => b.set(interestRef, data), () => setDoc(interestRef, data));
      item.myInterest = { status: 'pending' };
      item.interestCount = (item.interestCount || 0) + 1;
      showToast('İlgin plan sahibine iletildi!');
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

async function openInviteInterests(invite) {
  matchesContent.replaceChildren(emptyState('İlgilenenler yükleniyor…'));
  matchesModal.classList.add('show');
  try {
    const snap = await getDocs(collection(db,'movieDates',invite.id,'interests'));
    matchesContent.replaceChildren();
    const pending = snap.docs.filter(d => d.data().status === 'pending');
    if (!pending.length) {
      matchesContent.append(emptyState('Henüz bekleyen ilgi yok. Yeni ilgilenenler burada görünecek.'));
      return;
    }
    pending.forEach(d => {
      const person = d.data();
      const row = document.createElement('div');
      row.className = 'match-row';
      const who = document.createElement('div');
      who.className = 'match-person';
      const avatar = document.createElement('i');
      avatar.className = 'miniavatar';
      avatar.textContent = initials(person.displayName);
      const label = document.createElement('strong');
      label.textContent = person.displayName || 'FIYOMO Üyesi';
      who.append(avatar,label);
      const buttons = document.createElement('div');
      buttons.className = 'match-actions';
      const accept = document.createElement('button');
      accept.className = 'match-accept';
      accept.textContent = 'Kabul et';
      accept.onclick = async () => {
        accept.disabled = true;
        try {
          await updateDoc(doc(db,'movieDates',invite.id,'interests',d.id),{status:'accepted',updatedAt:serverTimestamp()});
          const matchId = `${invite.id}_${d.id}`;
          await setDoc(doc(db,'matches',matchId),{
            inviteId:invite.id,
            hostUid:invite.ownerUid,
            participantUids:[invite.ownerUid,d.id],
            participantNames:[invite.authorName || 'FIYOMO Üyesi',person.displayName],
            movie:invite.movie,
            cinema:invite.cinema,
            when:invite.when,
            status:'matched',
            createdAt:serverTimestamp()
          });
          showToast(`${person.displayName || 'Bir FIYOMO üyesi'} ile eşleştin!`);
          syncOwnInterestCount(invite);
          openMatches();
        } catch(error) {
          console.error('Accept interest failed:',error);
          showToast('Kabul edilemedi. Lütfen tekrar dene.');
          accept.disabled = false;
        }
      };
      buttons.append(accept);
      row.append(who,buttons);
      matchesContent.append(row);
    });
  } catch(error) {
    console.error('Loading invite interests failed:',error);
    matchesContent.replaceChildren(emptyState('İlgilenenler yüklenemedi. Lütfen tekrar dene.'));
  }
}

async function openMatches() {
  matchesModal.classList.add('show');
  matchesContent.replaceChildren(emptyState('Eşleşmelerin yükleniyor…'));
  const user = auth.currentUser;
  if (!user) { matchesContent.replaceChildren(emptyState('Eşleşmelerini görmek için giriş yap.')); return; }
  try {
    const snap = await getDocs(query(collection(db,'matches'),where('participantUids','array-contains',user.uid)));
    matchesContent.replaceChildren();
    if (snap.empty) {
      matchesContent.append(emptyState('Henüz eşleşmen yok. Bir plana ilgi gönder ya da planına ilgi gösteren birini kabul et.'));
      return;
    }
    snap.forEach(d => {
      const m = d.data();
      const row = document.createElement('div');
      row.className = 'match-row';
      const info = document.createElement('div');
      info.className = 'match-person';
      const avatar = document.createElement('i');
      avatar.className = 'miniavatar';
      avatar.textContent = '🍿';
      const label = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = m.movie || 'Film eşleşmesi';
      const sub = document.createElement('div');
      sub.className = 'profile-help';
      sub.style.margin = '3px 0 0';
      const other = (m.participantNames || []).filter((n,i)=>m.participantUids[i] !== user.uid);
      const whenText = m.when ? new Date(m.when).toLocaleString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      sub.textContent = [other.join(', ') || 'FIYOMO üyesi', m.cinema || 'Sinema belli değil', whenText].filter(Boolean).join(' · ');
      label.append(title,sub);
      info.append(avatar,label);
      row.append(info);
      matchesContent.append(row);
    });
  } catch(error) {
    console.error('Matches load failed:',error);
    matchesContent.replaceChildren(emptyState('Eşleşmeler yüklenemedi. Lütfen tekrar dene.'));
  }
}
document.getElementById('navMatches').onclick = e => { e.preventDefault(); openMatches(); };
document.getElementById('mobileMatches').onclick = e => { e.preventDefault(); openMatches(); };
document.getElementById('mobileProfile').onclick = e => { e.preventDefault(); accountBtn.click(); };
document.getElementById('closeMatches').onclick = () => matchesModal.classList.remove('show');
matchesModal.addEventListener('click',e=>{if(e.target===matchesModal)matchesModal.classList.remove('show');});

async function publishSharedInvite() {
  if (!auth.currentUser) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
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
    await addDoc(collection(db,'movieDates'),{
      ownerUid:user.uid,
      authorName:profile.displayName || user.displayName || user.email?.split('@')[0] || 'FIYOMO Üyesi',
      authorPhoto:profile.photoURL || user.photoURL || '',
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
    });
    closeModal();
    window.fiyomoResetMovie?.();
    dateCinema.value='';
    dateWhen.value='';
    showToast('Film planın FIYOMO topluluğuyla paylaşıldı!');
  } catch(error) {
    console.error('Publishing movie date failed:',error);
    showToast('Plan yayınlanamadı. Lütfen tekrar dene.');
  } finally {
    publishBtn.disabled = false;
  }
}
document.getElementById('publish').onclick = publishSharedInvite;

function startSharedFeed() {
  if (stopInvitesListener) stopInvitesListener();
  liveInvites = [];
  if (!auth.currentUser) { renderSharedInvites(); return; }
  const q = query(collection(db,'movieDates'),orderBy('createdAt','desc'));
  stopInvitesListener = onSnapshot(q, async snap => {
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
  if (user) {
    showSignedInUser(user);
    startSharedFeed();
    window.dispatchEvent(new Event('fiyomoUserChanged'));
    try {
      await loadOrCreateProfile(user);
    } catch (error) {
      console.error('FIYOMO profile load failed:', error);
      window.showFiyomoToast?.('Giriş yapıldı ama profil bilgileri yüklenemedi.');
    }
  } else {
    currentProfile = null;
    if (stopInvitesListener) { stopInvitesListener(); stopInvitesListener = null; }
    liveInvites = [];
    renderSharedInvites();
    window.fiyomoUser = null;
    window.dispatchEvent(new Event('fiyomoUserChanged'));
    accountBtn.textContent = '👤';
    accountBtn.title = 'Giriş yap veya hesap oluştur';
    accountBtn.style.backgroundImage = '';
    accountBtn.style.color = 'white';
  }
});
