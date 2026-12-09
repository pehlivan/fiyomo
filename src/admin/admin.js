// FIYOMO yönetim paneli (Faz 3): /api/admin-stats'tan gelen toplamları gösterir.
// Yetki sunucuda denetlenir (ADMIN_UIDS); bu sayfa yalnızca görüntüler.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

const app = initializeApp({
  apiKey: 'AIzaSyDD3nq8hyaXKa5bHjm34oTfsAHjZjF-gaM',
  authDomain: 'www.fiyomo.com',
  projectId: 'fiyomo-a2c45',
  storageBucket: 'fiyomo-a2c45.firebasestorage.app',
  messagingSenderId: '451147034083',
  appId: '1:451147034083:web:51876602659731384904d6'
});
const auth = getAuth(app);

const $ = id => document.getElementById(id);
const stateEl = $('state');
const nf = new Intl.NumberFormat('tr-TR');
const fmt = n => (n == null ? '—' : nf.format(n));
const pct = r => `%${nf.format(Math.round((r || 0) * 100))}`;
const dec = r => (r || 0).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let lastStats = null;

function showState(text, extra) {
  $('dash').hidden = true;
  stateEl.hidden = false;
  stateEl.replaceChildren(el('p', null, text));
  if (extra) stateEl.append(extra);
}

async function load(user) {
  $('refreshBtn').disabled = true;
  try {
    const token = await user.getIdToken();
    const r = await fetch('/api/admin-stats', { headers: { Authorization: `Bearer ${token}` } });
    const data = await r.json().catch(() => ({}));
    if (r.status === 403) {
      const box = el('div', 'uid-box');
      box.append(el('span', null, 'Kullanıcı kimliğin:'), el('code', null, data.uid || ''));
      const copy = el('button', 'btn ghost', 'Kopyala');
      copy.type = 'button';
      copy.onclick = () => navigator.clipboard?.writeText(data.uid || '').then(() => { copy.textContent = 'Kopyalandı'; });
      box.append(copy);
      showState('Bu sayfayı görme yetkin yok. Yönetici olarak eklenmek için aşağıdaki kimliği Vercel\'deki ADMIN_UIDS ayarına ekle.', box);
      return;
    }
    if (r.status === 503) { showState('Sunucu yapılandırılmamış (FIREBASE_SERVICE_ACCOUNT eksik).'); return; }
    if (!r.ok) { showState('İstatistikler alınamadı. Biraz sonra tekrar dene.'); return; }
    lastStats = data;
    render(data);
  } catch (error) {
    console.error(error);
    showState('Bağlantı hatası. Sayfayı yenilemeyi dene.');
  } finally {
    $('refreshBtn').disabled = false;
  }
}

function sum(arr, from = 0) { return (arr || []).slice(from).reduce((a, b) => a + b, 0); }

function tile(label, value, sub, cls = '') {
  const t = el('div', 'kpi ' + cls);
  t.append(el('span', 'kpi-label', label), el('strong', 'kpi-value', value));
  if (sub) t.append(el('span', 'kpi-sub', sub));
  return t;
}

function render(s) {
  stateEl.hidden = true;
  $('dash').hidden = false;
  $('refreshBtn').hidden = false;
  $('csvBtn').hidden = false;
  renderCinemas(s);
  $('updated').textContent = 'Güncellendi: ' + new Date(s.generatedAt).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const T = s.totals, S = s.series;
  const last7 = arr => arr ? `Son 7 gün: +${fmt(sum(arr, -7))}` : '';

  $('heroKpis').replaceChildren(
    tile('Üye', fmt(T.users), last7(S.users), 'hero'),
    tile('Aktif · son 7 gün', fmt(s.active?.week), s.active ? `Bugün ${fmt(s.active.day)} · 30 gün ${fmt(s.active.month)}` : 'Auth verisi yok', 'hero'),
    tile('Eşleşme', fmt(T.matches), last7(S.matches), 'hero'),
    tile('Mesaj', fmt(T.messages), `${fmt(T.chattedMatches)} sohbette`, 'hero')
  );
  $('kpis').replaceChildren(
    tile('Film planı', fmt(T.plans), last7(S.plans)),
    tile('Yaklaşan plan', fmt(T.upcomingPlans), 'Tarihi gelmemiş'),
    tile('İlgi', fmt(T.interests), 'Planlara gösterilen'),
    tile('Profil', fmt(T.profiles), 'Profili oluşan üye'),
    tile('Film yorumu', fmt(T.reviews), last7(S.reviews)),
    tile('Yorum beğenisi', fmt(T.likes)),
    tile('Bildirim açık cihaz', fmt(T.pushDevices)),    tile('Şikâyet', fmt(T.reports), T.reports ? 'İncelenmeli' : 'Yok', T.reports ? 'warn' : '')
  );
  const R = s.ratios;
  $('ratios').replaceChildren(
    tile('Plan başına ilgi', dec(R.interestsPerPlan)),
    tile('Plan başına eşleşme', dec(R.matchesPerPlan)),
    tile('Sohbete dönen eşleşme', pct(R.chattedMatchShare), `${fmt(T.chattedMatches)} / ${fmt(T.matches)}`),
    tile('Sohbet başına mesaj', dec(R.messagesPerChat)),
    tile('Sinemada buluşan eşleşme', pct(R.metShare), `${fmt(T.metMatches ?? 0)} / ${fmt(T.pastMatches ?? 0)} tarihi geçmiş eşleşme`),
    tile('Davetle gelen üye payı', pct(R.referralShare), `${fmt(T.referrals ?? 0)} / ${fmt(T.users)}`)
  );

  $('impact').replaceChildren(
    tile('FIYOMO sayesinde gelen', T.surveys ? pct(R.wouldNotComeShare) : '—',
      T.surveys ? `"Gelmezdim" diyen: ${fmt(T.surveyNo)} / ${fmt(T.surveys)} cevap` : 'Henüz cevap yok'),
    tile('Tekrar buluşan kişi', fmt(T.repeatMeeters ?? 0), 'En az iki kez sinemada buluşan'),
    tile('Kaynak bağlantısıyla gelen', fmt(T.sourceSignups ?? 0), 'Afiş, paylaşım kartı, sosyal medya')
  );
  const src = s.sources || [];
  const box = $('sources');
  box.replaceChildren();
  if (!src.length) box.append(el('p', 'sources-empty', 'Henüz kaynak bağlantısıyla gelen üye yok. Örnek bağlantı: fiyomo.com/?kaynak=afis-kanyon'));
  else {
    const max = Math.max(...src.map(x => x.count));
    src.slice(0, 15).forEach(({ source, count }) => {
      const row = el('div', 'src-row');
      const bar = el('span', 'src-bar');
      bar.style.width = `${Math.max(4, (count / max) * 100)}%`;
      const label = source === 'paylasim' ? 'paylasim (paylaşım kartı)' : source;
      row.append(el('span', 'src-name', label), el('span', 'src-track'), el('span', 'src-count', fmt(count)));
      row.children[1].append(bar);
      box.append(row);
    });
  }

  const charts = $('charts');
  charts.replaceChildren();
  const defs = [['users', 'Yeni üye'], ['plans', 'Yeni film planı'], ['matches', 'Yeni eşleşme'], ['reviews', 'Yeni film yorumu'], ['referrals', 'Davetle gelen üye']];
  defs.forEach(([key, title]) => { if (S[key]) charts.append(barChart(title, S.days, S[key])); });
  renderTable(S, defs.filter(([k]) => S[k]));
}

// ── Sinemalar: varsayılan tarafsız liste; "Paribu Cineverse" düğmesiyle zincire özel görünüm ──
const shortCinema = n => String(n).replace(/^Paribu Cineverse\s+/i, '');
let chain = 'all';
document.querySelectorAll('[data-chain]').forEach(b => b.addEventListener('click', () => {
  chain = b.dataset.chain;
  document.querySelectorAll('[data-chain]').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  if (lastStats) renderCinemas(lastStats);
}));
function renderCinemas(s) {
  const P = s.paribu || { venues: 0, plans: 0, matches: 0, met: 0 }, T = s.totals;
  const share = (a, b) => (b ? pct(a / b) : '—');
  const paribuView = chain === 'paribu';
  $('paribuKpis').hidden = !paribuView;
  $('cgvBtn').hidden = !paribuView;
  if (paribuView) $('paribuKpis').replaceChildren(
    tile('Paribu Cineverse salonlarında plan', fmt(P.plans), `Tüm planların ${share(P.plans, T.plans)} · ${fmt(P.venues)} salon`),
    tile('Paribu Cineverse salonlarında eşleşme', fmt(P.matches), `Tüm eşleşmelerin ${share(P.matches, T.matches)}`),
    tile('Paribu Cineverse salonunda buluşan kişi', fmt(P.met * 2), `${fmt(P.met)} buluşma × 2 kişi`)
  );
  const list = (s.cinemas || []).filter(c => (c.plans || c.matches) && (!paribuView || c.paribu));
  const box = $('cinemas');
  box.replaceChildren();
  if (!list.length) { box.append(el('p', 'sources-empty', paribuView ? 'Henüz Paribu Cineverse salonunda plan yok.' : 'Henüz sinema verisi yok.')); return; }
  const max = Math.max(...list.map(c => c.plans || c.matches));
  list.slice(0, 15).forEach(c => {
    const row = el('div', 'src-row cin-row');
    const bar = el('span', 'src-bar');
    bar.style.width = `${Math.max(4, ((c.plans || c.matches) / max) * 100)}%`;
    row.append(el('span', 'src-name', c.name), el('span', 'src-track'), el('span', 'src-count', `${fmt(c.plans)} · ${fmt(c.matches)} · ${fmt(c.met)}`));
    row.children[1].append(bar);
    box.append(row);
  });
}

// ── CGV Mars için tek sayfalık özet ──
function buildReport(s) {
  const T = s.totals, R = s.ratios, S = s.series, P = s.paribu || { venues: 0, plans: 0, matches: 0, met: 0 };
  const share = (a, b) => (b ? pct(a / b) : '—');
  const date = new Date(s.generatedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const rep = $('report');
  rep.replaceChildren();

  const head = el('header', 'rep-head');
  const brand = el('div', 'rep-brand');
  const logo = el('img'); logo.src = '/assets/fiyomo-mark.svg'; logo.alt = ''; logo.width = 40; logo.height = 40;
  brand.append(logo, el('div', null));
  brand.lastChild.append(el('strong', null, 'FIYOMO'), el('span', null, 'İstanbul pilotu · CGV Mars için özet'));
  head.append(brand, el('span', 'rep-date', `${date} itibarıyla`));
  rep.append(head);
  rep.append(el('p', 'rep-lead', 'FIYOMO, İstanbul\'da film arkadaşı bulma uygulaması. Kullanıcılar bir film ve salon için plan açar, eşleşir, sohbet eder ve sinemada buluşur. Sinemaya tek başına gitmeyecek kişileri salona getirir.'));

  const kpiRow = (cls, items) => { const d = el('div', 'rep-kpis ' + cls); items.forEach(([l, v, sub]) => d.append(tile(l, v, sub, cls === 'big' ? 'hero' : ''))); return d; };
  rep.append(kpiRow('big', [
    ['Üye', fmt(T.users), S.users ? `Son 30 günde +${fmt(sum(S.users))}` : ''],
    ['Aktif üye · 30 gün', fmt(s.active?.month), s.active ? `Son 7 gün ${fmt(s.active.week)}` : ''],
    ['CGV Mars salonlarında plan', fmt(P.plans), `Tüm planların ${share(P.plans, T.plans)}`],
    ['CGV Mars salonunda buluşan kişi', fmt(P.met * 2), `${fmt(P.met)} onaylı buluşma`]
  ]));

  rep.append(el('h3', null, 'Plandan salona'));
  const funnel = el('div', 'rep-funnel');
  [['Film planı', T.plans], ['İlgi', T.interests], ['Eşleşme', T.matches], ['Sohbet eden eşleşme', T.chattedMatches], ['Sinemada buluşma', T.metMatches]].forEach(([l, v], i) => {
    const step = el('div', 'rep-step');
    step.append(el('strong', null, fmt(v)), el('span', null, l));
    if (i) funnel.append(el('span', 'rep-arrow', '→'));
    funnel.append(step);
  });
  rep.append(funnel);

  rep.append(kpiRow('', [
    ['"FIYOMO olmasa gelmezdim"', T.surveys ? pct(R.wouldNotComeShare) : '—', T.surveys ? `${fmt(T.surveyNo)} / ${fmt(T.surveys)} buluşma sonrası cevap` : 'Henüz cevap yok'],
    ['Tarihi geçen eşleşmeden buluşan', pct(R.metShare), `${fmt(T.metMatches)} / ${fmt(T.pastMatches)}`],
    ['Tekrar buluşan kişi', fmt(T.repeatMeeters), 'En az iki kez sinemada buluşan']
  ]));

  const venues = (s.cinemas || []).filter(c => c.paribu && (c.plans || c.matches)).slice(0, 8);
  const grid = el('div', 'rep-grid');
  const left = el('div');
  left.append(el('h3', null, 'En çok plan açılan CGV Mars salonları'));
  if (venues.length) {
    const t = el('table', 'rep-table');
    const hr = el('tr'); ['Salon', 'Plan', 'Eşleşme', 'Buluşma'].forEach(h => hr.append(el('th', null, h))); t.append(hr);
    venues.forEach(c => { const tr = el('tr'); tr.append(el('td', null, shortCinema(c.name)), el('td', null, fmt(c.plans)), el('td', null, fmt(c.matches)), el('td', null, fmt(c.met))); t.append(tr); });
    left.append(t);
  } else left.append(el('p', 'rep-note', 'Henüz CGV Mars salonunda plan yok.'));
  const right = el('div');
  right.append(el('h3', null, 'Son 30 gün'));
  if (S.plans) right.append(barChart('Yeni film planı', S.days, S.plans));
  grid.append(left, right);
  rep.append(grid);

  rep.append(el('p', 'rep-foot', 'Yöntem: Sayılar FIYOMO veritabanından otomatik alınır, kişisel veri içermez. "Sinemada buluşma": iki kullanıcının da uygulamada "Sinemaya geldim" dediği eşleşme. "Gelmezdim" oranı buluşma sonrası isteğe bağlı soruya verilen cevaplardır. CGV Mars salonları: Paribu Cineverse. · Mentorise Ltd · fiyomo.com · hello@mentorise.net'));
}
function openReport() {
  if (!lastStats) return;
  buildReport(lastStats);
  document.body.classList.add('report-mode');
  $('report').hidden = false;
  $('reportBar').hidden = false;
  window.scrollTo(0, 0);
}
function closeReport() {
  document.body.classList.remove('report-mode');
  $('report').hidden = true;
  $('reportBar').hidden = true;
}
$('cgvBtn').addEventListener('click', openReport);
$('reportBack').addEventListener('click', closeReport);
$('reportPrint').addEventListener('click', () => window.print());

// ── Sütun grafiği (tek seri, tek renk; üzerine gelince değer) ──
const tip = $('tip');
function dayText(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' }); }
function barChart(title, days, values) {
  const card = el('figure', 'chart');
  const total = sum(values);
  const head = el('figcaption');
  head.append(el('span', 'chart-title', title), el('span', 'chart-total', `${fmt(total)} · 30 gün`));
  card.append(head);

  const W = 520, H = 170, padL = 28, padB = 22, padT = 8;
  const max = Math.max(1, ...values);
  const niceMax = max <= 4 ? max : Math.ceil(max / 4) * 4;
  const plotW = W - padL, plotH = H - padB - padT;
  const step = plotW / values.length, gap = 2, bw = Math.max(2, step - gap);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${title}: son 30 günde ${total}`);
  const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); return n; };

  // Izgara ve y ekseni etiketleri (sönük)
  const ticks = niceMax <= 4 ? [...Array(niceMax + 1).keys()] : [0, niceMax / 2, niceMax];
  ticks.forEach(v => {
    const y = padT + plotH - (v / niceMax) * plotH;
    svg.append(mk('line', { x1: padL, x2: W, y1: y, y2: y, class: v ? 'grid' : 'base' }));
    const t = mk('text', { x: padL - 6, y: y + 3, class: 'axis', 'text-anchor': 'end' });
    t.textContent = nf.format(v);
    svg.append(t);
  });
  // x etiketleri: ilk, orta, son
  [0, Math.floor(values.length / 2), values.length - 1].forEach(i => {
    const t = mk('text', { x: padL + i * step + bw / 2, y: H - 6, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === values.length - 1 ? 'end' : 'middle' });
    t.textContent = new Date(days[i] + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
    svg.append(t);
  });

  values.forEach((v, i) => {
    const x = padL + i * step;
    const h = (v / niceMax) * plotH;
    const y = padT + plotH - h;
    if (v > 0) {
      const r = Math.min(4, bw / 2, h);
      const d = `M${x},${padT + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${padT + plotH} Z`;
      svg.append(mk('path', { d, class: 'bar' + (i === values.length - 1 ? ' today' : '') }));
    }
    // Geniş görünmez dokunma alanı
    const hit = mk('rect', { x, y: padT, width: step, height: plotH, class: 'hit' });
    hit.addEventListener('pointerenter', e => showTip(e, `${dayText(days[i])}`, `${title}: ${fmt(v)}`, card, i));
    hit.addEventListener('pointermove', moveTip);
    hit.addEventListener('pointerleave', hideTip);
    svg.append(hit);
  });
  card.append(svg);
  return card;
}
function showTip(e, a, b) {
  tip.replaceChildren(el('strong', null, a), el('span', null, b));
  tip.hidden = false;
  moveTip(e);
}
function moveTip(e) {
  const x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 12);
  tip.style.left = `${x}px`;
  tip.style.top = `${e.clientY - tip.offsetHeight - 10}px`;
}
function hideTip() { tip.hidden = true; }

function renderTable(S, defs) {
  const table = el('table');
  const head = el('tr');
  head.append(el('th', null, 'Gün'), ...defs.map(([, t]) => el('th', null, t)));
  table.append(head);
  S.days.slice().reverse().forEach((d, ri) => {
    const i = S.days.length - 1 - ri;
    const tr = el('tr');
    tr.append(el('td', null, dayText(d)), ...defs.map(([k]) => el('td', null, fmt(S[k][i]))));
    table.append(tr);
  });
  $('table').replaceChildren(table);
}

function downloadCsv() {
  if (!lastStats) return;
  const S = lastStats.series, T = lastStats.totals;
  const keys = ['users', 'plans', 'matches', 'reviews', 'referrals'].filter(k => S[k]);
  const rows = [['gun', ...keys].join(',')];
  S.days.forEach((d, i) => rows.push([d, ...keys.map(k => S[k][i])].join(',')));
  rows.push('', 'toplamlar', ...Object.entries(T).map(([k, v]) => `${k},${v}`));
  if (lastStats.sources?.length) rows.push('', 'kaynak,yeni_uye', ...lastStats.sources.map(x => `${x.source},${x.count}`));
  if (lastStats.cinemas?.length) rows.push('', 'sinema,cgv_mars,plan,eslesme,bulusma', ...lastStats.cinemas.map(c => `"${c.name.replace(/"/g, '""')}",${c.paribu ? 1 : 0},${c.plans},${c.matches},${c.met}`));
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fiyomo-istatistik-${lastStats.generatedAt.slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('csvBtn').addEventListener('click', downloadCsv);
$('refreshBtn').addEventListener('click', () => auth.currentUser && load(auth.currentUser));

// Yerel önizleme için: window.__fiyomoAdminPreview(stats)
window.__fiyomoAdminPreview = data => { lastStats = data; render(data); };

onAuthStateChanged(auth, user => {
  if (window.__fiyomoAdminPreviewMode) return;
  if (!user) {
    const a = el('a', 'btn', 'Uygulamada giriş yap');
    a.href = '/app/';
    showState('Bu sayfa yalnızca FIYOMO yöneticileri içindir. Önce uygulamada giriş yap, sonra bu sayfaya geri dön.', a);
    return;
  }
  load(user);
});
