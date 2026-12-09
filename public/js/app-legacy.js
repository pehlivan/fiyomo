
// İstanbul'daki 29 Paribu Cineverse salonu (Anadolu ve Avrupa yakası)
const PARIBU_ISTANBUL = [
  // Anadolu Yakası (12)
  { id:'pc-akasya', name:'Paribu Cineverse Akasya', district:'Acıbadem · Üsküdar', side:'anadolu', lat:41.0022, lon:29.0548 },
  { id:'pc-emaar', name:'Paribu Cineverse Emaar Square Mall', district:'Ünalan · Üsküdar', side:'anadolu', lat:41.0036, lon:29.0706 },
  { id:'pc-nautilus', name:'Paribu Cineverse Tepe Nautilus', district:'Acıbadem · Kadıköy', side:'anadolu', lat:40.9999, lon:29.0315 },
  { id:'pc-hilltown', name:'Paribu Cineverse Hilltown Küçükyalı', district:'Küçükyalı · Maltepe', side:'anadolu', lat:40.9467, lon:29.1187 },
  { id:'pc-piazza', name:'Paribu Cineverse Maltepe Piazza', district:'Cevizli · Maltepe', side:'anadolu', lat:40.9163, lon:29.1565 },
  { id:'pc-anatolium', name:'Paribu Cineverse Anatolium Marmara', district:'Soğanlık · Kartal', side:'anadolu', lat:40.9096, lon:29.1773 },
  { id:'pc-pendorya', name:'Paribu Cineverse Pendorya', district:'Çamçeşme · Pendik', side:'anadolu', lat:40.8832, lon:29.2571 },
  { id:'pc-viaport', name:'Paribu Cineverse Viaport', district:'Yenişehir · Pendik', side:'anadolu', lat:40.9355, lon:29.3264 },
  { id:'pc-brandium', name:'Paribu Cineverse Brandium', district:'Küçükbakkalköy · Ataşehir', side:'anadolu', lat:40.9854, lon:29.1268 },
  { id:'pc-akyaka', name:'Paribu Cineverse Akyaka Park', district:'Saray · Ümraniye', side:'anadolu', lat:41.0268, lon:29.1137 },
  { id:'pc-metrogarden', name:'Paribu Cineverse Metrogarden', district:'Çekmeköy / Ümraniye', side:'anadolu', lat:41.0156, lon:29.1864 },
  { id:'pc-acarkent', name:'Paribu Cineverse Acarkent Coliseum', district:'Acarlar · Beykoz', side:'anadolu', lat:41.1068, lon:29.1262 },
  // Avrupa Yakası (17)
  { id:'pc-kanyon', name:'Paribu Cineverse Kanyon', district:'Levent · Beşiktaş', side:'avrupa', lat:41.0785, lon:29.0110 },
  { id:'pc-zorlu', name:'Paribu Cineverse Zorlu Center', district:'Levazım · Beşiktaş', side:'avrupa', lat:41.0666, lon:29.0176 },
  { id:'pc-cevahir', name:'Paribu Cineverse Cevahir', district:'Mecidiyeköy · Şişli', side:'avrupa', lat:41.0631, lon:28.9926 },
  { id:'pc-trump', name:'Paribu Cineverse Trump Towers', district:'Mecidiyeköy · Şişli', side:'avrupa', lat:41.0680, lon:28.9922 },
  { id:'pc-istinyepark', name:'Paribu Cineverse İstinyePark', district:'İstinye · Sarıyer', side:'avrupa', lat:41.1105, lon:29.0332 },
  { id:'pc-vadistanbul', name:'Paribu Cineverse Vadistanbul', district:'Ayazağa · Sarıyer', side:'avrupa', lat:41.1066, lon:28.9873 },
  { id:'pc-axiskagithane', name:'Paribu Cineverse Axis Kağıthane', district:'Merkez · Kağıthane', side:'avrupa', lat:41.0846, lon:28.9722 },
  { id:'pc-axisistanbul', name:'Paribu Cineverse Axis İstanbul', district:'Topçular · Eyüpsultan', side:'avrupa', lat:41.0335, lon:28.9189 },
  { id:'pc-isfanbul', name:'Paribu Cineverse İsfanbul', district:'Yeşilpınar · Eyüpsultan', side:'avrupa', lat:41.0715, lon:28.9225 },
  { id:'pc-historia', name:'Paribu Cineverse Historia', district:'Aksaray · Fatih', side:'avrupa', lat:41.0138, lon:28.9437 },
  { id:'pc-kale', name:'Paribu Cineverse Kale Center', district:'Güven · Güngören', side:'avrupa', lat:41.0156, lon:28.8842 },
  { id:'pc-capacity', name:'Paribu Cineverse Capacity', district:'Zeytinlik · Bakırköy', side:'avrupa', lat:40.9774, lon:28.8719 },
  { id:'pc-aplus', name:'Paribu Cineverse Ataköy A Plus', district:'Ataköy · Bakırköy', side:'avrupa', lat:40.9838, lon:28.8552 },
  { id:'pc-aquaflorya', name:'Paribu Cineverse Aqua Florya', district:'Florya · Bakırköy', side:'avrupa', lat:40.9652, lon:28.7988 },
  { id:'pc-akbati', name:'Paribu Cineverse Akbatı', district:'Bahçeşehir · Esenyurt', side:'avrupa', lat:41.0574, lon:28.6716 },
  { id:'pc-marmarapark', name:'Paribu Cineverse Marmara Park', district:'Güzelyurt · Esenyurt', side:'avrupa', lat:41.0138, lon:28.6455 },
  { id:'pc-avlu34', name:'Paribu Cineverse Avlu 34', district:'Merkez · Arnavutköy', side:'avrupa', lat:41.1844, lon:28.7418 }
];

// Bildirim (toast) ve plan oluşturma penceresi
const modal = document.getElementById('modal');
const toast = document.getElementById('toast');
let toastTimer = null;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2900);
}
window.showFiyomoToast = showToast;

function setDefaultDateTime() {
  const dt = new Date(Date.now() + 2 * 3600 * 1000);
  dt.setMinutes(0, 0, 0);
  const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  if (!document.getElementById('dateWhen').value) {
    document.getElementById('dateWhen').value = localIso;
  }
}

function openModal() {
  setDefaultDateTime();
  modal.classList.add('show');
}
function closeModal() {
  modal.classList.remove('show');
}

document.getElementById('openModal').onclick = openModal;
document.getElementById('mobileCreate').onclick = e => { e.preventDefault(); openModal(); };
document.getElementById('closeModal').onclick = closeModal;
modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

// Hesap butonu ve Eşleşmeler aşağıdaki Firebase modülünde yönetilir.

// Sinema seçimi: elle yazılmaz, listeden seçilir.
const dateMovie = document.getElementById('dateMovie');
const dateCinema = document.getElementById('dateCinema');
const dateWhen = document.getElementById('dateWhen');
const dateCards = document.getElementById('dateCards');
const kindSelect = document.getElementById('kind');

const paribuGroup = document.createElement('optgroup');
paribuGroup.label = 'Paribu Cineverse';
PARIBU_ISTANBUL.forEach(c => paribuGroup.append(new Option(`${c.name.replace('Paribu Cineverse ', '')} · ${c.district}`, c.name)));
const otherGroup = document.createElement('optgroup');
otherGroup.label = 'Diğer sinemalar';
dateCinema.append(paribuGroup, otherGroup);

function ensureCinemaOption(name) {
  if (![...dateCinema.options].some(o => o.value === name)) otherGroup.append(new Option(name, name));
}

document.getElementById('inviteCount').textContent = '0 açık plan';

// Film seçimi: Türkiye'de vizyondaki filmler (TMDB, /api/now-playing üzerinden).
// Liste yüklenemezse veya film listede yoksa elle yazılabilir.
const moviePick = document.getElementById('moviePick');
const moviePickPoster = document.getElementById('moviePickPoster');
const MOVIE_OTHER = '__other__';
let nowPlaying = [];

function updateMoviePickUi() {
  const other = moviePick.value === MOVIE_OTHER;
  dateMovie.hidden = !other;
  dateMovie.required = other;
  const m = nowPlaying.find(x => String(x.id) === moviePick.value);
  if (m && m.poster) { moviePickPoster.src = m.poster; moviePickPoster.hidden = false; }
  else { moviePickPoster.hidden = true; moviePickPoster.removeAttribute('src'); }
}
moviePick.addEventListener('change', () => {
  updateMoviePickUi();
  if (moviePick.value === MOVIE_OTHER) dateMovie.focus();
});

async function loadNowPlaying() {
  try {
    const r = await fetch('/api/now-playing');
    const data = await r.json();
    nowPlaying = Array.isArray(data.movies) ? data.movies : [];
  } catch (e) { nowPlaying = []; }
  const placeholder = new Option(nowPlaying.length ? 'Vizyondaki bir film seç' : 'Bir film seç', '');
  placeholder.disabled = true;
  placeholder.selected = true;
  const options = [placeholder];
  if (nowPlaying.length) {
    const group = document.createElement('optgroup');
    group.label = 'Vizyonda · Türkiye';
    nowPlaying.forEach(m => group.append(new Option(m.year ? `${m.title} (${m.year})` : m.title, String(m.id))));
    options.push(group);
  }
  options.push(new Option('Listede yok, kendim yazacağım', MOVIE_OTHER));
  moviePick.replaceChildren(...options);
  if (!nowPlaying.length) moviePick.value = MOVIE_OTHER;
  updateMoviePickUi();
}
loadNowPlaying();

// Seçilen film: { title, id, poster } ya da seçim yoksa null.
window.fiyomoSelectedMovie = () => {
  if (moviePick.value === MOVIE_OTHER) {
    const title = dateMovie.value.trim();
    return title ? { title, id: null, poster: '' } : null;
  }
  const m = nowPlaying.find(x => String(x.id) === moviePick.value);
  return m ? { title: m.title, id: m.id, poster: m.poster || '' } : null;
};
window.fiyomoResetMovie = () => {
  dateMovie.value = '';
  moviePick.value = nowPlaying.length ? '' : MOVIE_OTHER;
  updateMoviePickUi();
};

// İstanbul haritası: Paribu Cineverse + OpenStreetMap sinemaları
const statusEl = document.getElementById('mapStatus');
const countEl = document.getElementById('cinemaCount');
const ISTANBUL_CENTER = [41.015, 28.995];

const map = L.map('liveMap', { scrollWheelZoom: false }).setView(ISTANBUL_CENTER, 11);
const tileAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> katkıcıları';
const transparentTile = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  errorTileUrl: transparentTile,
  attribution: tileAttribution
}).addTo(map);

map.whenReady(() => setTimeout(() => map.invalidateSize(), 250));

const cinemaLayer = L.layerGroup().addTo(map);
let userMarker = null;
let osmCinemas = [];
let activeMapFilter = 'all';

const paribuIcon = L.divIcon({
  className: '',
  html: '<div class="cinema-pin paribu"><span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="18" height="11" rx="2"/><path d="m3.5 9 1.6-4.2 15.4 1.3L20 9M8.4 5.1 10 9M14 5.6 15.3 9"/></svg></span></div>',
  iconSize: [40, 40],
  iconAnchor: [20, 38],
  popupAnchor: [0, -34]
});
const cinemaIcon = L.divIcon({
  className: '',
  html: '<div class="cinema-pin"><span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="18" height="11" rx="2"/><path d="m3.5 9 1.6-4.2 15.4 1.3L20 9M8.4 5.1 10 9M14 5.6 15.3 9"/></svg></span></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 32],
  popupAnchor: [0, -28]
});
const userIcon = L.divIcon({
  className: '',
  html: '<div class="user-pin"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9]
});

function setStatus(text) {
  statusEl.textContent = text;
}
function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Yalnızca https görsel adresleri için CSS url() değeri döndürür; diğerleri için ''.
function cssImageUrl(v) {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' ? `url(${JSON.stringify(u.href)})` : '';
  } catch { return ''; }
}

// Check-in şimdilik yalnızca bu tarayıcıda tutulur (beta).
const betaCheckinKey = 'fiyomo_istanbul_checkins_v1';
function getBetaCheckins() {
  try { return JSON.parse(localStorage.getItem(betaCheckinKey) || '[]'); } catch { return []; }
}
function isCheckedIn(id) {
  return getBetaCheckins().includes(id);
}
function checkinLabel(active) {
  return active ? '✓ Buradayım · Çıkış yap' : 'Buradayım · Check-in';
}

window.fiyomoToggleCheckin = id => {
  if (!window.fiyomoSignedIn) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  const items = getBetaCheckins();
  const next = items.includes(id) ? items.filter(x => x !== id) : [...items, id];
  try { localStorage.setItem(betaCheckinKey, JSON.stringify(next)); } catch (e) {}
  const btn = document.querySelector('.leaflet-popup .popup-checkin');
  if (btn) {
    const active = next.includes(id);
    btn.classList.toggle('active', active);
    btn.textContent = checkinLabel(active);
  }
  showToast(next.includes(id) ? 'Bu sinemada check-in yaptın!' : 'Check-in kaldırıldı.');
};

window.fiyomoPlanHere = cinemaName => {
  map.closePopup();
  ensureCinemaOption(cinemaName);
  dateCinema.value = cinemaName;
  openModal();
};

function renderCinemas() {
  cinemaLayer.clearLayers();
  let list = PARIBU_ISTANBUL.map(c => ({ ...c, isParibu: true }));

  if (activeMapFilter === 'all') {
    osmCinemas.forEach(o => {
      // Paribu noktalarına ~400 m yakın OSM kayıtları tekrar gösterilmez
      const dup = list.some(p => Math.abs(p.lat - o.lat) < 0.004 && Math.abs(p.lon - o.lon) < 0.004);
      if (!dup) list.push(o);
    });
  } else if (activeMapFilter === 'paribu') {
    list = list.filter(c => c.isParibu);
  } else if (activeMapFilter === 'anadolu') {
    list = list.filter(c => c.side === 'anadolu');
  } else if (activeMapFilter === 'avrupa') {
    list = list.filter(c => c.side === 'avrupa');
  }

  list.forEach(c => {
    const marker = L.marker([c.lat, c.lon], {
      icon: c.isParibu ? paribuIcon : cinemaIcon,
      zIndexOffset: c.isParibu ? 500 : 0
    }).bindPopup(`
      <div class="cinema-popup">
        ${c.isParibu ? '<span class="paribu-tag">Paribu Cineverse</span>' : ''}
        <strong>${escapeHtml(c.name)}</strong>
        <div class="popup-sub">${escapeHtml(c.district || 'İstanbul')}</div>
        <div class="popup-stats">
          <div class="popup-stat"><b class="popup-open-count">0</b><span>Açık plan</span></div>
        </div>
        <div class="popup-actions">
          <button class="popup-checkin ${isCheckedIn(c.id) ? 'active' : ''}" type="button">${checkinLabel(isCheckedIn(c.id))}</button>
          <button class="popup-plan" type="button">＋ Burada plan oluştur</button>
        </div>
      </div>`, { minWidth: 245 });
    // Butonlar kodla bağlanır, satır içi onclick ile değil: sinema adları OpenStreetMap'ten
    // gelir (herkes düzenleyebilir) ve asla JavaScript olarak yorumlanmamalıdır.
    marker.on('popupopen', ev => {
      const el = ev.popup.getElement();
      if (!el) return;
      const checkinBtn = el.querySelector('.popup-checkin');
      const planBtn = el.querySelector('.popup-plan');
      const openCount = el.querySelector('.popup-open-count');
      if (checkinBtn) checkinBtn.onclick = () => window.fiyomoToggleCheckin(c.id);
      if (planBtn) planBtn.onclick = () => window.fiyomoPlanHere(c.name);
      if (openCount) openCount.textContent = String(window.fiyomoOpenInvitesAt?.(c.name) ?? 0);
    });
    marker.addTo(cinemaLayer);
  });

  countEl.textContent = `${list.length} sinema salonu`;
  setStatus(`${list.length} sinema salonu haritada.`);
  const heroCount = document.getElementById('heroCinemaCount');
  if (heroCount && activeMapFilter === 'all') heroCount.textContent = String(list.length);
}

// OSM sinemaları build sırasında üretilen sabit dosyadan okunur
// (scripts/fetch-osm-cinemas.mjs). Her açılışta Overpass'a istek atılmaz.
async function loadIstanbulOsmCinemas() {
  try {
    const r = await fetch('/data/istanbul-cinemas.json');
    if (!r.ok) return;
    const data = await r.json();
    osmCinemas = (data.cinemas || []).map(c => ({
      ...c,
      district: c.district ? `${c.district} · İstanbul` : 'İstanbul',
      side: c.lon > 29.015 ? 'anadolu' : 'avrupa',
      isParibu: false
    }));
    osmCinemas.forEach(c => ensureCinemaOption(c.name));
    renderCinemas();
  } catch (e) {}
}

document.querySelectorAll('.mchip').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.mchip').forEach(x => x.classList.remove('active'));
    btn.classList.add('active');
    activeMapFilter = btn.dataset.mapfilter;
    if (activeMapFilter === 'anadolu') map.setView([40.975, 29.135], 11);
    else if (activeMapFilter === 'avrupa') map.setView([41.045, 28.905], 11);
    else map.setView(ISTANBUL_CENTER, 11);
    renderCinemas();
  };
});

document.getElementById('resetIstanbul').onclick = () => {
  activeMapFilter = 'all';
  document.querySelectorAll('.mchip').forEach(x => x.classList.toggle('active', x.dataset.mapfilter === 'all'));
  map.setView(ISTANBUL_CENTER, 11);
  renderCinemas();
};

renderCinemas();
loadIstanbulOsmCinemas();

function locate() {
  if (!navigator.geolocation) {
    showToast('Tarayıcın konum özelliğini desteklemiyor.');
    return;
  }
  setStatus('Konum izni bekleniyor…');
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude, longitude } = pos.coords;
    map.setView([latitude, longitude], 13);
    if (userMarker) map.removeLayer(userMarker);
    userMarker = L.marker([latitude, longitude], { icon: userIcon }).addTo(map).bindPopup('Yaklaşık konumun');
    userMarker.openPopup();
    document.getElementById('locationBtn').lastChild.textContent = ' Konumun · İstanbul';
    showToast('Harita konumuna göre ortalandı.');
  }, () => {
    setStatus('İstanbul\'daki tüm sinemalar gösteriliyor.');
    showToast('Konum alınamadı, tüm İstanbul gösteriliyor.');
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
}

document.getElementById('locateMe').onclick = locate;
document.getElementById('locationBtn').onclick = locate;

// Plan kartı filtreleri
let activeDateFilter = 'all';
function applyDateFilter() {
  document.querySelectorAll('.datecard').forEach(card => {
    const f = activeDateFilter;
    const show = f === 'all' || card.dataset.type === f || (f === 'tonight' && card.dataset.tonight === '1');
    card.style.display = show ? 'grid' : 'none';
  });
}
window.fiyomoApplyDateFilter = applyDateFilter;
document.querySelectorAll('.chip').forEach(c => {
  c.onclick = () => {
    document.querySelectorAll('.chip').forEach(x => x.classList.remove('active'));
    c.classList.add('active');
    activeDateFilter = c.dataset.filter;
    applyDateFilter();
  };
});
