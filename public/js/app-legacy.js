
// All 29 real Paribu Cineverse venues in Istanbul (Anadolu & Avrupa)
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

// Toast & Modal Controls
const modal = document.getElementById('modal');
const toast = document.getElementById('toast');
let toastTimer = null;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2900);
}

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

// Account button is managed by Firebase Authentication below.
document.getElementById('navMatches').onclick = e => { e.preventDefault(); showToast('Matches inbox opens when someone accepts your movie invite.'); };
document.getElementById('mobileMatches').onclick = e => { e.preventDefault(); showToast('Matches inbox opens when someone accepts your movie invite.'); };

// Populate Datalist with all 29 Paribu Cineverse cinemas
const datalist = document.getElementById('istanbulCinemasList');
PARIBU_ISTANBUL.forEach(c => {
  const opt = document.createElement('option');
  opt.value = c.name;
  datalist.append(opt);
});

// Shared Movie Dates are managed through Firestore in the Firebase module below.
// Remove old hard-coded pilot cards: only live Firestore invites are shown.
const dateMovie = document.getElementById('dateMovie');
const dateCinema = document.getElementById('dateCinema');
const dateWhen = document.getElementById('dateWhen');
const dateCards = document.getElementById('dateCards');
const kindSelect = document.getElementById('kind');
dateCards.querySelectorAll('.datecard').forEach(card => card.remove());
document.getElementById('inviteCount').textContent = '0 open invites';

// Interactive Leaflet Map for Istanbul + Paribu Cineverse + OSM Overpass Merge
const statusEl = document.getElementById('mapStatus');
const countEl = document.getElementById('cinemaCount');
const ISTANBUL_CENTER = [41.015, 28.995];

const map = L.map('liveMap', { scrollWheelZoom: false }).setView(ISTANBUL_CENTER, 11);
const tileAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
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
  html: '<div class="cinema-pin paribu"><span>P</span></div>',
  iconSize: [40, 40],
  iconAnchor: [20, 38],
  popupAnchor: [0, -34]
});
const cinemaIcon = L.divIcon({
  className: '',
  html: '<div class="cinema-pin"><span>▶</span></div>',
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
// Returns a CSS url() value for an https image address, or '' for anything else.
function cssImageUrl(v) {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' ? `url(${JSON.stringify(u.href)})` : '';
  } catch { return ''; }
}

const betaCheckinKey = 'fiyomo_istanbul_checkins_v1';
function getBetaCheckins() {
  try { return JSON.parse(localStorage.getItem(betaCheckinKey) || '[]'); } catch { return []; }
}
function isCheckedIn(id) {
  return getBetaCheckins().includes(id);
}

window.fiyomoToggleCheckin = id => {
  if (!window.fiyomoSignedIn) { window.dispatchEvent(new Event('fiyomoAuthRequired')); return; }
  const items = getBetaCheckins();
  const next = items.includes(id) ? items.filter(x => x !== id) : [...items, id];
  try { localStorage.setItem(betaCheckinKey, JSON.stringify(next)); } catch (e) {}
  const count = document.getElementById(`popupCheckin-${id}`);
  if (count) count.textContent = next.includes(id) ? '1' : '0';
  const btn = document.querySelector('.leaflet-popup .popup-checkin');
  if (btn) {
    const active = next.includes(id);
    btn.classList.toggle('active', active);
    btn.textContent = active ? '✓ I’m here · Check out' : 'I’m here · Check in';
  }
  showToast(next.includes(id) ? 'You checked in at this cinema!' : 'Your check-in was removed.');
};

window.fiyomoPlanHere = cinemaName => {
  map.closePopup();
  dateCinema.value = cinemaName;
  openModal();
};

function renderCinemas() {
  cinemaLayer.clearLayers();
  let list = PARIBU_ISTANBUL.map(c => ({ ...c, isParibu: true }));

  if (activeMapFilter === 'all') {
    osmCinemas.forEach(o => {
      // Deduplicate OSM cinemas within ~400m of permanent Paribu pins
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
        ${c.isParibu ? '<span class="paribu-tag">★ PARİBU CİNEVERSE</span>' : ''}
        <strong>${escapeHtml(c.name)}</strong>
        <div class="popup-sub">${escapeHtml(c.district || 'Istanbul')}</div>
        <div class="popup-stats">
          <div class="popup-stat"><b>${c.isParibu ? '3' : '1'}</b><span>Online now · beta</span></div>
          <div class="popup-stat"><b id="popupCheckin-${escapeHtml(c.id)}">${isCheckedIn(c.id) ? 1 : 0}</b><span>Checked in</span></div>
        </div>
        <div class="popup-actions">
          <button class="popup-checkin ${isCheckedIn(c.id) ? 'active' : ''}" type="button">${isCheckedIn(c.id) ? '✓ I’m here · Check out' : 'I’m here · Check in'}</button>
          <button class="popup-plan" type="button">＋ Create movie date here</button>
        </div>
      </div>`, { minWidth: 245 });
    // Wire the buttons in code, not inline onclick: cinema names come from OpenStreetMap
    // (editable by anyone) and must never be parsed as JavaScript.
    marker.on('popupopen', ev => {
      const el = ev.popup.getElement();
      if (!el) return;
      const checkinBtn = el.querySelector('.popup-checkin');
      const planBtn = el.querySelector('.popup-plan');
      if (checkinBtn) checkinBtn.onclick = () => window.fiyomoToggleCheckin(c.id);
      if (planBtn) planBtn.onclick = () => window.fiyomoPlanHere(c.name);
    });
    marker.addTo(cinemaLayer);
  });

  const paribuShown = list.filter(x => x.isParibu).length;
  countEl.textContent = `${paribuShown} Paribu Cineverse · ${list.length} total venues shown`;
  setStatus(`Istanbul Pilot active: ${paribuShown} Paribu Cineverse venues ready on map.`);
}

async function fetchIstanbulOsmCinemas() {
  const q = `[out:json][timeout:20];(node["amenity"="cinema"](40.82,28.55,41.22,29.40);way["amenity"="cinema"](40.82,28.55,41.22,29.40););out center tags;`;
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: 'data=' + encodeURIComponent(q)
    });
    if (!r.ok) return;
    const data = await r.json();
    osmCinemas = (data.elements || []).map(el => {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!lat || !lon) return null;
      const name = el.tags?.name || el.tags?.['name:en'] || 'Cinema';
      return {
        id: `osm-${el.type}-${el.id}`,
        name,
        district: el.tags?.['addr:suburb'] || 'Istanbul · OpenStreetMap',
        side: lon > 29.015 ? 'anadolu' : 'avrupa',
        lat,
        lon,
        isParibu: /paribu|cineverse|cinemaximum/i.test(name)
      };
    }).filter(Boolean);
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
fetchIstanbulOsmCinemas();

function locate() {
  if (!navigator.geolocation) {
    showToast('Location is not supported by this browser.');
    return;
  }
  setStatus('Waiting for your location permission…');
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude, longitude } = pos.coords;
    map.setView([latitude, longitude], 13);
    if (userMarker) map.removeLayer(userMarker);
    userMarker = L.marker([latitude, longitude], { icon: userIcon }).addTo(map).bindPopup('Your approximate location');
    userMarker.openPopup();
    document.getElementById('locationBtn').textContent = '◎ Your location · Istanbul';
    showToast('Map centered near you.');
  }, () => {
    setStatus('Showing all Istanbul Paribu Cineverse venues.');
    showToast('Location unavailable — showing all Istanbul venues.');
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
}

document.getElementById('locateMe').onclick = locate;
document.getElementById('locationBtn').onclick = locate;

// Category Filter Chips for Right Panel Cards
document.querySelectorAll('.chip').forEach(c => {
  c.onclick = () => {
    document.querySelectorAll('.chip').forEach(x => x.classList.remove('active'));
    c.classList.add('active');
    const f = c.dataset.filter;
    document.querySelectorAll('.datecard').forEach(card => {
      const show = f === 'all' || card.dataset.type === f || (f === 'tonight' && card.textContent.includes('TONIGHT'));
      card.style.display = show ? 'grid' : 'none';
    });
  };
});
