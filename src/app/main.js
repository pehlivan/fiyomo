
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, collection, addDoc, onSnapshot, query, orderBy, getDocs, updateDoc, where } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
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
  authPassword.autocomplete = signup ? 'new-password' : 'current-password';
  authHeading.textContent = signup ? 'Create your FIYOMO account.' : 'Find your movie person.';
  authDescription.textContent = signup ? 'Create an account and start planning your movie dates.' : 'Sign in to create movie dates and meet your movie person.';
  authSubmit.textContent = signup ? 'Create account' : 'Sign in';
  setMessage('');
}
function friendlyError(error) {
  const messages = {
    'auth/email-already-in-use': 'This email is already registered. Please sign in instead.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Please choose a stronger password (at least 6 characters).',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account was found with this email.',
    'auth/wrong-password': 'The password is incorrect.',
    'auth/popup-closed-by-user': 'The Google sign-in window was closed before completion.',
    'auth/popup-blocked': 'Your browser blocked the pop-up. Allow pop-ups and try again.',
    'auth/unauthorized-domain': 'This website domain is not authorized in Firebase Authentication settings.'
  };
  return messages[error.code] || 'Something went wrong. Please try again.';
}
function showSignedInUser(user) {
  window.fiyomoUser = user ? {
    uid: user.uid,
    displayName: user.displayName || '',
    email: user.email || '',
    photoURL: user.photoURL || ''
  } : null;
  const label = user.displayName || user.email || 'My account';
  accountBtn.textContent = user.displayName ? user.displayName.trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toUpperCase() : (user.email || 'U').slice(0,1).toUpperCase();
  accountBtn.title = label + ' · Account settings';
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
  document.getElementById('profileNamePreview').textContent = name || 'FIYOMO Member';
  const preview = document.getElementById('profilePhotoPreview');
  if (photoURL && cssImageUrl(photoURL)) {
    const img = document.createElement('img');
    img.src = photoURL;
    img.alt = 'Profile photo';
    preview.replaceChildren(img);
  }
  else preview.textContent = (name || 'F').trim().slice(0, 1).toUpperCase();
}
function fillProfileForm(data, user) {
  profileFields.name.value = data.displayName || user.displayName || '';
  profileFields.age.value = data.age || '';
  profileFields.city.value = data.city || 'Istanbul';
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
    displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'FIYOMO Member'),
    email: user.email || '',
    photoURL: user.photoURL || '',
    age: null,
    gender: '',
    city: 'Istanbul',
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
    city: 'Istanbul',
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
  profileNotice('Welcome! Complete your profile to get started.', 'success');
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
  if (!user) { profileNotice('Please sign in again to save your profile.', 'error'); return; }
  const displayName = profileFields.name.value.trim();
  const ageRaw = profileFields.age.value.trim();
  const age = ageRaw ? Number(ageRaw) : null;
  if (!displayName) { profileNotice('Please enter a display name.', 'error'); return; }
  if (age !== null && (!Number.isInteger(age) || age < 18 || age > 99)) {
    profileNotice('FIYOMO is for adults. Please enter an age between 18 and 99.', 'error'); return;
  }
  const saveButton = document.getElementById('saveProfile');
  saveButton.disabled = true;
  profileNotice('Saving your profile…');
  const profileData = {
    uid: user.uid,
    displayName,
    email: user.email || '',
    photoURL: user.photoURL || '',
    age,
    gender: profileFields.gender.value,
    city: profileFields.city.value.trim() || 'Istanbul',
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
      city: profileFields.city.value.trim() || 'Istanbul',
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
    profileNotice('Your profile has been saved.', 'success');
    window.showFiyomoToast?.('Profile saved successfully.');
    setTimeout(closeProfile, 850);
  } catch (error) {
    console.error('FIYOMO profile save failed:', error);
    profileNotice('Could not save your profile. Check Firestore security rules and try again.', 'error');
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById('profileSignOut').addEventListener('click', async () => {
  try { await signOut(auth); closeProfile(); window.showFiyomoToast?.('You have signed out.'); }
  catch (error) { profileNotice(friendlyError(error), 'error'); }
});

window.addEventListener('fiyomoAuthRequired', () => { setMode('login'); openAuth(); });
document.getElementById('closeAuth').addEventListener('click', closeAuth);
authModal.addEventListener('click', event => { if (event.target === authModal) closeAuth(); });
document.getElementById('loginTab').addEventListener('click', () => setMode('login'));
document.getElementById('signupTab').addEventListener('click', () => setMode('signup'));

googleButton.addEventListener('click', async () => {
  googleButton.disabled = true;
  setMessage('Connecting to Google…');
  try {
    await signInWithPopup(auth, googleProvider);
    closeAuth();
    setMessage('');
    document.querySelector('.auth-tabs').classList.remove('auth-hidden');
    googleButton.classList.remove('auth-hidden');
    document.querySelector('.auth-divider').classList.remove('auth-hidden');
    authForm.classList.remove('auth-hidden');
    signOutButton.classList.add('auth-hidden');
    window.showFiyomoToast?.('Welcome to FIYOMO! You are signed in.');
  } catch (error) {
    // If the browser blocks the popup, retry Google sign-in with a full-page redirect.
    if (error.code === 'auth/popup-blocked') {
      setMessage('Opening Google sign-in…');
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
    window.showFiyomoToast?.('Welcome to FIYOMO! You are signed in.');
  }
}).catch(error => {
  console.error('FIYOMO Google redirect sign-in failed:', error);
  setMessage(friendlyError(error), 'error');
});

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  authSubmit.disabled = true;
  setMessage(authMode === 'signup' ? 'Creating your account…' : 'Signing you in…');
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
    window.showFiyomoToast?.(authMode === 'signup' ? 'Your FIYOMO account has been created.' : 'Welcome back to FIYOMO!');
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
    window.showFiyomoToast?.('You have signed out.');
  } catch (error) { setMessage(friendlyError(error), 'error'); }
});


// Shared Movie Dates: every signed-in user reads the same Firestore feed.
let stopInvitesListener = null;
let stopMatchesListener = null;
let liveInvites = [];
const matchesModal = document.getElementById('matchesModal');
const matchesContent = document.getElementById('matchesContent');

function inviteTypeLabel(kind) {
  return ({ tickets: 'Two tickets', popcorn: 'Popcorn date', looking: 'Movie date', spontaneous: 'Spontaneous' })[kind] || 'Movie date';
}
function initials(name) {
  return String(name || 'F').trim().split(/\s+/).slice(0,2).map(x => x[0]).join('').toUpperCase();
}
function renderSharedInvites() {
  dateCards.replaceChildren();
  const user = auth.currentUser;
  const visible = liveInvites.filter(item => item.status === 'open' && item.when && new Date(item.when).getTime() > Date.now() - 60 * 60 * 1000);
  visible.sort((a,b) => new Date(a.when) - new Date(b.when));
  visible.forEach(item => {
    const own = !!user && item.ownerUid === user.uid;
    const card = document.createElement('article');
    card.className = 'datecard';
    card.dataset.type = item.kind === 'looking' ? 'spontaneous' : item.kind;
    const poster = document.createElement('div');
    poster.className = 'poster';
    poster.style.backgroundImage = 'linear-gradient(0deg,#171525aa,#17152522),linear-gradient(135deg,#FF5C5C,#1A1A2E)';
    const when = new Date(item.when);
    const today = when.toDateString() === new Date().toDateString();
    const time = document.createElement('span');
    time.className = 'posterlabel';
    time.textContent = (today ? 'TONIGHT · ' : when.toLocaleDateString([], {weekday:'short'}).toUpperCase()+' · ') + when.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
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
    cinemaMeta.textContent = item.city || 'Istanbul';
    meta.append(tag, cinemaMeta);

    const title = document.createElement('h3');
    title.textContent = item.movie || 'Movie date';
    const sub = document.createElement('p');
    sub.className = 'sub';
    sub.textContent = item.cinema || 'Cinema to be decided';
    const inviteText = document.createElement('p');
    inviteText.className = 'invite';
    inviteText.textContent = item.message || (item.kind === 'popcorn' ? 'I have popcorn to share. Want to join?' : item.kind === 'tickets' ? 'I have two tickets. Want to come with me?' : 'Looking for someone to enjoy a great movie together.');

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
    hostName.textContent = item.authorName || 'FIYOMO Member';
    host.append(avatar, hostName);

    const actions = document.createElement('div');
    actions.className = 'shared-date-actions';
    const interestCount = document.createElement('span');
    interestCount.className = 'interest-count';
    interestCount.textContent = `${item.interestCount || 0} interested`;
    actions.append(interestCount);
    const action = document.createElement('button');
    action.className = 'join';
    action.type = 'button';
    if (own) {
      action.textContent = 'View interests';
      action.onclick = () => openInviteInterests(item);
    } else {
      action.textContent = item.myInterest ? (item.myInterest.status === 'accepted' ? 'Matched ✓' : 'Interested ✓') : "I'm interested";
      action.disabled = item.myInterest?.status === 'accepted';
      if (item.myInterest?.status === 'pending') action.classList.add('is-interested');
      action.onclick = () => toggleInviteInterest(item);
    }
    actions.append(action);
    bottom.append(host, actions);
    details.append(meta, title, sub, inviteText, bottom);
    card.append(poster, details);
    dateCards.append(card);
  });
  document.getElementById('inviteCount').textContent = `${visible.length} open invites`;
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = user ? 'No open movie dates yet. Be the first to create one!' : 'Sign in to explore movie invites from the FIYOMO community.';
    dateCards.append(empty);
  }
}

async function loadMyInterest(invite) {
  const user = auth.currentUser;
  if (!user || invite.ownerUid === user.uid) return null;
  try {
    const snap = await getDoc(doc(db,'movieDates',invite.id,'interests',user.uid));
    return snap.exists() ? snap.data() : null;
  } catch (e) { console.warn('Could not load invite interest', e); return null; }
}
async function refreshInviteInterestStates() {
  const user = auth.currentUser;
  if (!user) return;
  const enriched = await Promise.all(liveInvites.map(async item => ({...item, myInterest: await loadMyInterest(item)})));
  // Do not overwrite a newer snapshot with a stale async result.
  if (auth.currentUser?.uid === user.uid) {
    liveInvites = enriched;
    renderSharedInvites();
  }
}
async function toggleInviteInterest(item) {
  const user = auth.currentUser;
  if (!user) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (item.ownerUid === user.uid) { showToast('This is your own invite.'); return; }
  const interestRef = doc(db,'movieDates',item.id,'interests',user.uid);
  try {
    const existing = await getDoc(interestRef);
    if (existing.exists() && existing.data().status !== 'withdrawn') {
      await updateDoc(interestRef,{status:'withdrawn',updatedAt:serverTimestamp()});
      
      showToast('Your interest was withdrawn.');
    } else {
      await setDoc(interestRef,{
        userUid:user.uid,
        displayName:user.displayName || user.email?.split('@')[0] || 'FIYOMO Member',
        photoURL:user.photoURL || '',
        status:'pending',
        createdAt:serverTimestamp(),
        updatedAt:serverTimestamp()
      });
      
      showToast('Interest sent to the invite owner!');
    }
  } catch(error) {
    console.error('Invite interest error:',error);
    showToast('Could not send interest. Please check Firestore Rules.');
  }
}
async function openInviteInterests(invite) {
  matchesContent.replaceChildren();
  matchesContent.innerHTML = '<div class="empty-state">Loading interests…</div>';
  matchesModal.classList.add('show');
  try {
    const snap = await getDocs(collection(db,'movieDates',invite.id,'interests'));
    matchesContent.replaceChildren();
    const pending = snap.docs.filter(d => d.data().status === 'pending');
    if (!pending.length) {
      matchesContent.innerHTML = '<div class="empty-state">No pending interests yet. We will show new people here.</div>';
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
      label.textContent = person.displayName || 'FIYOMO Member';
      who.append(avatar,label);
      const buttons = document.createElement('div');
      buttons.className = 'match-actions';
      const accept = document.createElement('button');
      accept.className = 'match-accept';
      accept.textContent = 'Accept';
      accept.onclick = async () => {
        accept.disabled = true;
        try {
          await updateDoc(doc(db,'movieDates',invite.id,'interests',d.id),{status:'accepted',updatedAt:serverTimestamp()});
          const matchId = `${invite.id}_${d.id}`;
          await setDoc(doc(db,'matches',matchId),{
            inviteId:invite.id,
            hostUid:invite.ownerUid,
            participantUids:[invite.ownerUid,d.id],
            participantNames:[invite.authorName || 'FIYOMO Member',person.displayName || 'FIYOMO Member'],
            movie:invite.movie,
            cinema:invite.cinema,
            when:invite.when,
            status:'matched',
            createdAt:serverTimestamp()
          });
          showToast(`You matched with ${person.displayName || 'a FIYOMO member'}!`);
          openMatches();
        } catch(error) {
          console.error('Accept interest failed:',error);
          showToast('Could not accept. Please check Firestore Rules.');
          accept.disabled = false;
        }
      };
      buttons.append(accept);
      row.append(who,buttons);
      matchesContent.append(row);
    });
  } catch(error) {
    console.error('Loading invite interests failed:',error);
    matchesContent.innerHTML = '<div class="empty-state">Could not load interests. Check Firestore Rules.</div>';
  }
}
async function openMatches() {
  matchesModal.classList.add('show');
  matchesContent.innerHTML = '<div class="empty-state">Loading your matches…</div>';
  const user = auth.currentUser;
  if (!user) { matchesContent.innerHTML = '<div class="empty-state">Sign in to see your matches.</div>'; return; }
  try {
    const snap = await getDocs(query(collection(db,'matches'),where('participantUids','array-contains',user.uid)));
    matchesContent.replaceChildren();
    if (snap.empty) {
      matchesContent.innerHTML = '<div class="empty-state">No matches yet. Send interest to a movie invite or accept someone who is interested in yours.</div>';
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
      title.textContent = m.movie || 'Movie date match';
      const sub = document.createElement('div');
      sub.className = 'profile-help';
      sub.style.margin = '3px 0 0';
      const other = (m.participantNames || []).filter((n,i)=>m.participantUids[i] !== user.uid);
      sub.textContent = `${other.join(', ') || 'FIYOMO member'} · ${m.cinema || 'Cinema to be decided'}`;
      label.append(title,sub);
      info.append(avatar,label);
      row.append(info);
      matchesContent.append(row);
    });
  } catch(error) {
    console.error('Matches load failed:',error);
    matchesContent.innerHTML = '<div class="empty-state">Could not load matches. Check Firestore Rules.</div>';
  }
}
document.getElementById('navMatches').onclick = e => { e.preventDefault(); openMatches(); };
document.getElementById('mobileMatches').onclick = e => { e.preventDefault(); openMatches(); };
document.getElementById('closeMatches').onclick = () => matchesModal.classList.remove('show');
matchesModal.addEventListener('click',e=>{if(e.target===matchesModal)matchesModal.classList.remove('show');});

async function publishSharedInvite() {
  if (!auth.currentUser) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  if (!dateMovie.value.trim() || !dateCinema.value.trim() || !dateWhen.value) {
    showToast('Please complete the movie, cinema and date fields.');
    return;
  }
  const when = new Date(dateWhen.value);
  if (when.getTime() < Date.now() - 60000) { showToast('Please choose an upcoming date and time.'); return; }
  const user = auth.currentUser;
  const profileSnap = await getDoc(doc(db,'users',user.uid)).catch(()=>null);
  const profile = profileSnap?.exists() ? profileSnap.data() : {};
  try {
    await addDoc(collection(db,'movieDates'),{
      ownerUid:user.uid,
      authorName:profile.displayName || user.displayName || user.email?.split('@')[0] || 'FIYOMO Member',
      authorPhoto:profile.photoURL || user.photoURL || '',
      city:profile.city || 'Istanbul',
      kind:kindSelect.value,
      movie:dateMovie.value.trim(),
      cinema:dateCinema.value.trim(),
      when:when.toISOString(),
      message:kindSelect.value === 'popcorn' ? 'I have popcorn to share. Want to join?' : kindSelect.value === 'tickets' ? 'I have two tickets. Want to come with me?' : 'Looking for someone to enjoy a great movie together.',
      interestCount:0,
      status:'open',
      createdAt:serverTimestamp()
    });
    closeModal();
    dateMovie.value='';
    dateCinema.value='';
    dateWhen.value='';
    showToast('Your movie invite is now shared with the FIYOMO community!');
  } catch(error) {
    console.error('Publishing movie date failed:',error);
    showToast('Could not publish. Check Firestore Rules and try again.');
  }
}
document.getElementById('publish').onclick = publishSharedInvite;

function startSharedFeed() {
  if (stopInvitesListener) stopInvitesListener();
  if (stopMatchesListener) stopMatchesListener();
  liveInvites = [];
  if (!auth.currentUser) { renderSharedInvites(); return; }
  const q = query(collection(db,'movieDates'),orderBy('createdAt','desc'));
  stopInvitesListener = onSnapshot(q, async snap => {
    liveInvites = snap.docs.map(d=>({id:d.id,...d.data()}));
    await refreshInviteInterestStates();
    renderSharedInvites();
  }, error => {
    console.error('Movie date feed error:',error);
    showToast('Could not load shared invites. Check Firestore Rules.');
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
      window.showFiyomoToast?.('Signed in, but profile data could not load. Check Firestore rules.');
    }
  } else {
    currentProfile = null;
    if (stopInvitesListener) { stopInvitesListener(); stopInvitesListener = null; }
    liveInvites = [];
    renderSharedInvites();
    window.fiyomoUser = null;
    window.dispatchEvent(new Event('fiyomoUserChanged'));
    accountBtn.textContent = 'MC';
    accountBtn.title = 'Sign in or create an account';
    accountBtn.style.backgroundImage = '';
    accountBtn.style.color = 'white';
  }
});
