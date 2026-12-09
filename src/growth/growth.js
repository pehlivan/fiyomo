// FIYOMO Growth Engine paneli (Faz 1): içerik yönetimi, onay sistemi ve takvim.
// Tüm veri /api/growth üzerinden gelir; yetki ve onay kuralları sunucuda denetlenir.
// Bu sayfa Firestore'a doğrudan erişmez ve hiçbir API anahtarı içermez.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

const auth = getAuth(initializeApp({
  apiKey: 'AIzaSyDD3nq8hyaXKa5bHjm34oTfsAHjZjF-gaM',
  authDomain: 'www.fiyomo.com',
  projectId: 'fiyomo-a2c45',
  storageBucket: 'fiyomo-a2c45.firebasestorage.app',
  messagingSenderId: '451147034083',
  appId: '1:451147034083:web:51876602659731384904d6'
}));

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const TZ = 'Europe/Istanbul';
const fmtDate = ms => ms ? new Date(ms).toLocaleString('tr-TR', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const L = {
  status: { draft: 'Taslak', in_review: 'Onay bekliyor', approved: 'Onaylandı', scheduled: 'Takvimde', publishing: 'Yayınlanıyor', published: 'Yayınlandı', rejected: 'Reddedildi', failed: 'Hata', cancelled: 'İptal' },
  platform: { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', meta_ads: 'Meta Reklam' },
  kind: { post: 'Gönderi', carousel: 'Kaydırmalı', reel: 'Reels', story: 'Hikâye', short: 'Shorts', video: 'Video', ad: 'Reklam' },
  goal: { awareness: 'Bilinirlik', signup: 'Kayıt', engagement: 'Etkileşim', retention: 'Elde tutma' },
  action: { create: 'Oluşturuldu', update: 'Düzenlendi', submit: 'Onaya gönderildi', approve: 'Onaylandı', reject: 'Reddedildi', schedule: 'Takvime alındı', unschedule: 'Takvimden çıkarıldı', cancel: 'İptal edildi' },
  field: { title: 'Başlık', kind: 'Tür', language: 'Dil', goal: 'Amaç', platforms: 'Platformlar', caption: 'Metin', hashtags: "Hashtag'ler", mediaUrls: 'Medya bağlantıları', notes: 'İç not', note: 'Not', scheduledAt: 'Tarih', translationOf: 'Çeviri' }
};

let meta = null;
let items = [];
let counts = {};
let view = 'list';
let current = null; // açık içeriğin ayrıntısı
let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();

// ───── Sunucu ─────
// Yerel önizleme: window.__growthPreviewApi(action, payload) tanımlıysa sunucu yerine o kullanılır.
async function api(action, payload = {}) {
  if (window.__growthPreviewApi) return window.__growthPreviewApi(action, payload);
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('auth'), { code: 'auth' });
  const token = await user.getIdToken();
  const r = await fetch('/api/growth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...payload })
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'server'), { code: data.error || 'server', field: data.field, uid: data.uid, status: r.status });
  return data;
}
function errorText(e) {
  if (e.code === 'invalid') return `Hatalı alan: ${L.field[e.field] || e.field || 'bilinmiyor'}.`;
  if (e.code === 'conflict') return 'İçerik bu arada değişti. En güncel hali yüklendi; lütfen tekrar kontrol et.';
  if (e.code === 'state') return 'Bu işlem içeriğin şu anki durumunda yapılamaz.';
  if (e.code === 'not_found') return 'İçerik bulunamadı.';
  return 'Bir hata oluştu. Tekrar dene.';
}
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3200);
}

// ───── Başlangıç ─────
function showState(text, extra) {
  $('dash').hidden = true; $('tabs').hidden = true; $('newBtn').hidden = true;
  const s = $('state');
  s.hidden = false;
  s.replaceChildren(el('p', null, text));
  if (extra) s.append(extra);
}
async function start() {
  try {
    ({ meta } = await api('meta'));
  } catch (e) {
    if (e.code === 'forbidden') {
      const box = el('div', 'uid-box');
      box.append(el('span', null, 'Kullanıcı kimliğin:'), el('code', null, e.uid || ''));
      showState("Bu sayfayı görme yetkin yok. Yönetici olmak için kimliğini Vercel'deki ADMIN_UIDS ayarına ekle.", box);
    } else if (e.code === 'unverified') showState('Önce uygulamada e-posta adresini doğrula.');
    else if (e.code === 'not_configured') showState('Sunucu yapılandırılmamış (FIREBASE_SERVICE_ACCOUNT eksik).');
    else showState('Bağlantı hatası. Sayfayı yenilemeyi dene.');
    return;
  }
  fillSelects();
  $('state').hidden = true;
  $('dash').hidden = false; $('tabs').hidden = false; $('newBtn').hidden = false;
  await refresh();
}
async function refresh() {
  try {
    ({ items, counts } = await api('list'));
    render();
  } catch (e) { toast(errorText(e)); }
}

function option(value, text) { const o = el('option', null, text); o.value = value; return o; }
function fillSelects() {
  $('fStatus').replaceChildren(option('', 'Tüm durumlar'), ...meta.statuses.map(s => option(s, L.status[s] || s)));
  $('fLang').replaceChildren(option('', 'Tüm diller'), ...Object.entries(meta.languages).map(([k, v]) => option(k, v)));
  $('fPlatform').replaceChildren(option('', 'Tüm platformlar'), ...meta.platforms.map(p => option(p, L.platform[p] || p)));
  const f = $('editForm');
  f.language.replaceChildren(...Object.entries(meta.languages).map(([k, v]) => option(k, v)));
  f.kind.replaceChildren(...meta.kinds.map(k => option(k, L.kind[k] || k)));
  f.goal.replaceChildren(...meta.goals.map(g => option(g, L.goal[g] || g)));
  $('platformChecks').replaceChildren(...meta.platforms.map(p => {
    const lab = el('label', 'chip-check');
    const cb = el('input'); cb.type = 'checkbox'; cb.name = 'platforms'; cb.value = p;
    lab.append(cb, el('span', null, L.platform[p] || p));
    return lab;
  }));
}

// ───── Liste ─────
function render() {
  const kpiDefs = [['in_review', 'Onay bekliyor', 'warn'], ['draft', 'Taslak'], ['approved', 'Onaylandı', 'ok'], ['scheduled', 'Takvimde', 'ok'], ['rejected', 'Reddedildi']];
  $('kpis').replaceChildren(...kpiDefs.map(([s, label, cls]) => {
    const k = el('button', 'kpi ' + (cls || ''));
    k.type = 'button';
    k.append(el('span', 'kpi-label', label), el('span', 'kpi-value', String(counts[s] || 0)));
    k.onclick = () => { $('fStatus').value = s; setView('list'); };
    return k;
  }));
  $('reviewCount').textContent = String(counts.in_review || 0);
  if (view === 'calendar') renderCalendar(); else renderCards();
}
function filtered() {
  const q = $('fSearch').value.trim().toLocaleLowerCase('tr');
  const st = view === 'review' ? 'in_review' : $('fStatus').value;
  const lang = $('fLang').value, plat = $('fPlatform').value;
  return items.filter(c => (!st || c.status === st) && (!lang || c.language === lang) && (!plat || c.platforms.includes(plat))
    && (!q || (c.title + ' ' + c.caption).toLocaleLowerCase('tr').includes(q)));
}
function pill(status) { return el('span', 'pill s-' + status, L.status[status] || status); }
function card(c) {
  const b = el('button', 'card');
  b.type = 'button';
  const head = el('div', 'card-head');
  head.append(pill(c.status), el('span', 'lang', c.language.toUpperCase()));
  const plats = el('div', 'plats');
  c.platforms.forEach(p => plats.append(el('span', 'plat', L.platform[p] || p)));
  const foot = el('div', 'card-foot');
  foot.append(el('span', null, `${L.kind[c.kind] || c.kind} · ${L.goal[c.goal] || c.goal} · v${c.version}`),
    el('span', null, c.scheduledAt ? '📅 ' + fmtDate(c.scheduledAt) : 'Güncellendi ' + fmtDate(c.updatedAt)));
  b.append(head, el('h3', null, c.title), el('p', 'cap', c.caption || '—'), plats, foot);
  b.onclick = () => openDetail(c.id);
  return b;
}
function renderCards() {
  const list = filtered();
  const box = $('cards');
  if (!list.length) {
    box.replaceChildren(el('div', 'empty', items.length ? 'Bu filtrelere uyan içerik yok.' : 'Henüz içerik yok. "+ Yeni içerik" ile ilkini oluştur.'));
    return;
  }
  box.replaceChildren(...list.map(card));
}

// ───── Takvim ─────
function istanbulDay(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ }); }
function renderCalendar() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  $('calTitle').textContent = calMonth.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const byDay = new Map();
  items.filter(c => c.status === 'scheduled' && c.scheduledAt).forEach(c => {
    const k = istanbulDay(c.scheduledAt);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(c);
  });
  const grid = $('calGrid');
  const cells = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(d => el('div', 'cal-dow', d));
  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const today = istanbulDay(Date.now());
  for (let i = 0; i < lead; i++) cells.push(el('div', 'cal-cell out'));
  for (let d = 1; d <= days; d++) {
    const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const cell = el('div', 'cal-cell' + (key === today ? ' today' : ''));
    cell.append(el('span', 'cal-num', String(d)));
    (byDay.get(key) || []).sort((a, b) => a.scheduledAt - b.scheduledAt).forEach(c => {
      const ev = el('button', 'cal-ev', `${new Date(c.scheduledAt).toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })} ${c.title}`);
      ev.type = 'button';
      ev.title = c.platforms.map(p => L.platform[p]).join(', ');
      ev.onclick = () => openDetail(c.id);
      cell.append(ev);
    });
    cells.push(cell);
  }
  grid.replaceChildren(...cells);
  const waiting = items.filter(c => c.status === 'approved');
  $('calUnscheduled').replaceChildren(...(waiting.length ? waiting.map(c => {
    const b = el('button', 'side-item', c.title);
    b.type = 'button';
    b.onclick = () => openDetail(c.id);
    return b;
  }) : [el('p', 'muted', 'Yok.')]));
}

function setView(v) {
  view = v;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  $('listView').hidden = v === 'calendar';
  $('calendarView').hidden = v !== 'calendar';
  $('fStatus').disabled = v === 'review';
  render();
}

// ───── Ayrıntı ─────
async function openDetail(id) {
  try {
    current = await api('get', { id });
    renderDetail();
    show('detailModal');
  } catch (e) { toast(errorText(e)); }
}
function actionBtn(text, cls, fn) { const b = el('button', 'btn ' + (cls || ''), text); b.type = 'button'; b.onclick = fn; return b; }
function renderDetail() {
  const c = current.content;
  const box = $('detail');
  const close = el('button', 'close', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Kapat'); close.onclick = () => hide('detailModal');
  const head = el('div', 'detail-head');
  head.append(pill(c.status), el('span', 'lang', (meta.languages[c.language] || c.language)), el('span', 'muted', `Sürüm ${c.version} · özet ${c.contentHash.slice(0, 8)}`));
  const facts = el('dl', 'facts');
  const fact = (k, v) => { facts.append(el('dt', null, k), el('dd', null, v)); };
  fact('Tür', L.kind[c.kind] || c.kind);
  fact('Amaç', L.goal[c.goal] || c.goal);
  fact('Platformlar', c.platforms.map(p => L.platform[p] || p).join(', '));
  if (c.scheduledAt) fact('Yayın zamanı', fmtDate(c.scheduledAt));
  if (c.translationOf) fact('Çevirisi', items.find(x => x.id === c.translationOf)?.title || c.translationOf);
  fact('Kalite puanı', c.quality ? String(c.quality.overall) : 'Faz 2\'de (yapay zekâ puanlaması)');

  const preview = el('div', 'post-preview');
  preview.append(el('p', 'post-cap', c.caption || '(metin yok)'));
  if (c.hashtags.length) preview.append(el('p', 'post-tags', c.hashtags.map(h => '#' + h).join(' ')));
  if (c.mediaUrls.length) {
    const ul = el('ul', 'media');
    c.mediaUrls.forEach(u => { const li = el('li'); const a = el('a', null, u); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append(a); ul.append(li); });
    preview.append(ul);
  }
  const parts = [close, el('div', 'eyebrow', 'İÇERİK'), el('h2', null, c.title), head];
  if (c.status === 'rejected' && c.rejection) parts.push(el('p', 'warn-line bad', `Reddedildi: ${c.rejection.note}`));
  if (c.approval && (c.status === 'approved' || c.status === 'scheduled')) parts.push(el('p', 'warn-line ok', `Onaylandı · ${fmtDate(c.approval.at)}${c.approval.note ? ' · ' + c.approval.note : ''}`));
  parts.push(facts, preview);
  if (c.notes) parts.push(el('p', 'notes', 'İç not: ' + c.notes));

  const acts = el('div', 'actions');
  const s = c.status;
  if (['draft', 'in_review', 'approved', 'scheduled', 'rejected', 'failed'].includes(s)) acts.append(actionBtn('Düzenle', 'light', () => openEditor(c)));
  if (s === 'draft' || s === 'rejected') acts.append(actionBtn('Onaya gönder', '', () => doTransition('submit')));
  if (s === 'in_review') { acts.append(actionBtn('Onayla', 'ok', openApprove), actionBtn('Reddet', 'bad', () => { $('rejectNote').value = ''; $('rejectMsg').textContent = ''; show('rejectModal'); })); }
  if (s === 'approved' || s === 'scheduled') acts.append(actionBtn(s === 'scheduled' ? 'Zamanı değiştir' : 'Takvime al', '', openSchedule));
  if (s === 'scheduled') acts.append(actionBtn('Takvimden çıkar', 'light', () => doTransition('unschedule')));
  if (['draft', 'in_review', 'approved', 'scheduled', 'rejected', 'failed'].includes(s)) acts.append(actionBtn('İptal et', 'ghost-bad', () => { if (confirm('Bu içerik iptal edilsin mi? İptal edilen içerik düzenlenemez.')) doTransition('cancel'); }));
  if (!['in_review'].includes(s)) acts.append(actionBtn('Türkçe/İngilizce çeviri oluştur', 'light', () => openEditor(null, c)));
  parts.push(acts);

  const hist = el('div', 'history');
  const h1 = el('div');
  h1.append(el('h3', null, 'Onay geçmişi'));
  if (!current.approvals.length) h1.append(el('p', 'muted', 'Henüz karar yok.'));
  current.approvals.forEach(a => h1.append(el('p', 'hist ' + a.decision, `${a.decision === 'approved' ? '✓ Onay' : '✕ Ret'} · v${a.version} · ${fmtDate(a.at)}${a.note ? ' · ' + a.note : ''}`)));
  const h2 = el('div');
  h2.append(el('h3', null, 'İşlem kaydı'));
  current.audit.slice(0, 20).forEach(a => h2.append(el('p', 'hist', `${L.action[a.action] || a.action}${a.to && a.from !== a.to ? ' → ' + (L.status[a.to] || a.to) : ''} · v${a.version} · ${fmtDate(a.at)}${a.approvalReset ? ' · onay düştü' : ''}`)));
  const h3 = el('div');
  h3.append(el('h3', null, 'Sürümler'));
  current.versions.forEach(v => h3.append(el('p', 'hist', `v${v.version} · ${fmtDate(v.at)} · özet ${String(v.contentHash).slice(0, 8)}`)));
  hist.append(h1, h2, h3);
  parts.push(hist);
  box.replaceChildren(...parts);
}

async function doTransition(action, extra = {}) {
  const c = current.content;
  try {
    current = await api(action, { id: c.id, version: c.version, ...extra });
    toast(`${L.action[action] || action}.`);
    renderDetail();
    refresh();
    return true;
  } catch (e) {
    toast(errorText(e));
    if (e.code === 'conflict' || e.code === 'state') { await openDetail(c.id); }
    return false;
  }
}

// ───── Onay / ret / takvim ─────
function openApprove() {
  const c = current.content;
  const p = $('approvePreview');
  p.replaceChildren(el('strong', null, c.title), el('p', null, c.caption || '(metin yok)'),
    el('p', 'post-tags', c.hashtags.map(h => '#' + h).join(' ')),
    el('p', 'muted', `${c.platforms.map(x => L.platform[x]).join(', ')} · ${meta.languages[c.language]} · ${c.mediaUrls.length} medya`));
  $('approveCheck').checked = false;
  $('approveSubmit').disabled = true;
  $('approveNote').value = '';
  $('approveMsg').textContent = '';
  $('approveCheckText').textContent = `Sürüm ${c.version} (özet ${c.contentHash.slice(0, 8)}) içeriğini okudum ve onaylıyorum.`;
  show('approveModal');
}
$('approveCheck').addEventListener('change', e => { $('approveSubmit').disabled = !e.target.checked; });
$('approveSubmit').addEventListener('click', async () => {
  $('approveSubmit').disabled = true;
  const ok = await doTransition('approve', { contentHash: current.content.contentHash, note: $('approveNote').value });
  if (ok) hide('approveModal'); else $('approveMsg').textContent = 'Onaylanamadı; içerik yeniden yüklendi.';
});
$('rejectSubmit').addEventListener('click', async () => {
  const note = $('rejectNote').value.trim();
  if (!note) { $('rejectMsg').textContent = 'Gerekçe yaz.'; return; }
  if (await doTransition('reject', { note })) hide('rejectModal');
});
function toLocalInput(ms) {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}
function openSchedule() {
  const c = current.content;
  $('scheduleAt').value = toLocalInput(c.scheduledAt || Date.now() + 86400000);
  $('scheduleAt').min = toLocalInput(Date.now() + 120000);
  $('scheduleMsg').textContent = '';
  show('scheduleModal');
}
$('scheduleSubmit').addEventListener('click', async () => {
  const ms = new Date($('scheduleAt').value).getTime();
  if (!Number.isFinite(ms) || ms < Date.now() + 60000) { $('scheduleMsg').textContent = 'Gelecekte bir zaman seç.'; return; }
  if (await doTransition('schedule', { scheduledAt: ms })) hide('scheduleModal');
});

// ───── Düzenleyici ─────
let editing = null; // { id, version } ya da yeni içerik için null
function openEditor(c, translateFrom) {
  const f = $('editForm');
  f.reset();
  editing = c ? { id: c.id, version: c.version } : null;
  const src = c || translateFrom;
  $('editEyebrow').textContent = c ? `DÜZENLE · v${c.version}` : translateFrom ? 'ÇEVİRİ' : 'YENİ İÇERİK';
  $('editTitle').textContent = c ? 'İçeriği düzenle' : translateFrom ? 'Çeviri oluştur' : 'İçerik oluştur';
  $('editWarn').hidden = !(c && (c.status === 'approved' || c.status === 'scheduled'));
  const others = items.filter(x => x.id !== c?.id && !x.translationOf);
  f.translationOf.replaceChildren(option('', '— (asıl içerik)'), ...others.map(x => option(x.id, `${x.language.toUpperCase()} · ${x.title}`)));
  if (src) {
    f.title.value = src.title;
    f.kind.value = src.kind;
    f.goal.value = src.goal;
    f.caption.value = src.caption;
    f.hashtags.value = src.hashtags.map(h => '#' + h).join(' ');
    f.mediaUrls.value = src.mediaUrls.join('\n');
    f.notes.value = c ? src.notes : '';
    f.querySelectorAll('[name=platforms]').forEach(cb => { cb.checked = src.platforms.includes(cb.value); });
  } else {
    f.kind.value = 'reel'; f.goal.value = 'signup';
  }
  if (c) { f.language.value = c.language; f.translationOf.value = c.translationOf || ''; }
  else if (translateFrom) {
    f.language.value = Object.keys(meta.languages).find(l => l !== translateFrom.language) || meta.defaultLanguage;
    f.translationOf.value = translateFrom.translationOf || translateFrom.id;
  } else f.language.value = meta.defaultLanguage;
  $('captionCount').textContent = `${f.caption.value.length} / ${meta.limits.caption}`;
  $('editMsg').textContent = '';
  hide('detailModal');
  show('editModal');
  f.title.focus();
}
$('editForm').caption.addEventListener('input', e => { $('captionCount').textContent = `${e.target.value.length} / ${meta.limits.caption}`; });
$('editForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const fields = {
    title: f.title.value, language: f.language.value, kind: f.kind.value, goal: f.goal.value,
    translationOf: f.translationOf.value || null,
    platforms: [...f.querySelectorAll('[name=platforms]:checked')].map(cb => cb.value),
    caption: f.caption.value, hashtags: f.hashtags.value,
    mediaUrls: f.mediaUrls.value.split('\n').map(s => s.trim()).filter(Boolean), notes: f.notes.value
  };
  if (!fields.title.trim()) { $('editMsg').textContent = 'Başlık gerekli.'; return; }
  if (!fields.platforms.length) { $('editMsg').textContent = 'En az bir platform seç.'; return; }
  $('editSave').disabled = true;
  try {
    const wasApproved = !$('editWarn').hidden;
    current = editing ? await api('update', { id: editing.id, version: editing.version, fields }) : await api('create', { fields });
    hide('editModal');
    toast(!editing ? 'Taslak oluşturuldu.'
      : wasApproved && current.content.status === 'draft' ? 'Kaydedildi. Onay düştü, içerik taslağa döndü.' : 'Kaydedildi.');
    await refresh();
    renderDetail();
    show('detailModal');
  } catch (err) {
    $('editMsg').textContent = errorText(err);
  } finally { $('editSave').disabled = false; }
});

// ───── Pencereler ve olaylar ─────
function show(id) { $(id).classList.add('show'); }
function hide(id) { $(id).classList.remove('show'); }
document.querySelectorAll('.modalback').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.classList.remove('show'); });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modalback.show').forEach(m => m.classList.remove('show')); });
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
['fSearch', 'fStatus', 'fLang', 'fPlatform'].forEach(id => $(id).addEventListener('input', renderCards));
$('newBtn').addEventListener('click', () => openEditor(null));
$('calPrev').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCalendar(); });
$('calNext').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCalendar(); });

if (window.__growthPreviewApi) start();
else onAuthStateChanged(auth, user => {
  if (!user) {
    const a = el('a', 'btn', 'Uygulamada giriş yap');
    a.href = '/app/';
    showState('Bu sayfa yalnızca FIYOMO yöneticileri içindir. Önce uygulamada giriş yap, sonra bu sayfaya geri dön.', a);
    return;
  }
  start();
});
