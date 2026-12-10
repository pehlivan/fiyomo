// FIYOMO Growth Engine paneli: içerik yönetimi, onay sistemi, takvim (Faz 1),
// yapay zekâ ile taslak üretimi, çeviri ve kalite puanı (Faz 2).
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
  action: { create: 'Oluşturuldu', update: 'Düzenlendi', submit: 'Onaya gönderildi', approve: 'Onaylandı', reject: 'Reddedildi', schedule: 'Takvime alındı', unschedule: 'Takvimden çıkarıldı', cancel: 'İptal edildi', score: 'Kalite puanı alındı', improve: 'AI önerileri uygulandı' },
  field: { title: 'Başlık', kind: 'Tür', language: 'Dil', goal: 'Amaç', platforms: 'Platformlar', caption: 'Metin', hashtags: "Hashtag'ler", mediaUrls: 'Medya bağlantıları', notes: 'İç not', note: 'Not', scheduledAt: 'Tarih', translationOf: 'Çeviri', brief: 'Brif' },
  quality: [['originality', 'Özgünlük'], ['brandFit', 'Marka uyumu'], ['engagement', 'Etkileşim potansiyeli'], ['goalFit', 'Amaca uygunluk']]
};
const AI_ERRORS = {
  ai_credit: 'AI kredisi bitti. Claude Console\'dan kredi yükleyince tekrar çalışır.',
  ai_key: 'AI anahtarı geçersiz veya yetkisiz. Vercel\'deki ANTHROPIC_API_KEY ayarını kontrol et.',
  ai_not_configured: 'AI anahtarı tanımlı değil (Vercel\'de ANTHROPIC_API_KEY).',
  ai_limit: 'AI şu an çok yoğun istek aldı. Bir dakika sonra tekrar dene.',
  ai_daily_limit: 'Bugünkü AI istek sınırı doldu. Yarın tekrar kullanılabilir.',
  ai_unavailable: 'AI servisine şu an ulaşılamıyor. Biraz sonra tekrar dene.',
  ai_refused: 'AI bu brifi işlemedi. Brifi farklı ifade etmeyi dene.',
  ai_truncated: 'AI yanıtı yarım kaldı. Daha kısa bir brifle tekrar dene.',
  ai_error: 'AI beklenmedik bir yanıt verdi. Tekrar dene.'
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
  if (AI_ERRORS[e.code]) return AI_ERRORS[e.code];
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
  $('dash').hidden = true; $('tabs').hidden = true; $('newBtn').hidden = true; $('aiBtn').hidden = true;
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
  $('dash').hidden = false; $('tabs').hidden = false; $('newBtn').hidden = false; $('aiBtn').hidden = false;
  await refresh();
  refreshAiStatus();
}
let aiStatus = null;
async function refreshAiStatus() {
  try {
    aiStatus = await api('ai_status');
    const u = aiStatus.usage;
    $('aiUsage').textContent = aiStatus.configured ? `Bugün AI: ${u.calls} / ${u.limit} istek.` : 'AI anahtarı tanımlı değil.';
  } catch { $('aiUsage').textContent = ''; }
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
  const checks = () => meta.platforms.map(p => {
    const lab = el('label', 'chip-check');
    const cb = el('input'); cb.type = 'checkbox'; cb.name = 'platforms'; cb.value = p;
    lab.append(cb, el('span', null, L.platform[p] || p));
    return lab;
  });
  $('platformChecks').replaceChildren(...checks());
  const a = $('aiForm');
  a.language.replaceChildren(...Object.entries(meta.languages).map(([k, v]) => option(k, v)));
  a.kind.replaceChildren(...meta.kinds.map(k => option(k, L.kind[k] || k)));
  a.goal.replaceChildren(...meta.goals.map(g => option(g, L.goal[g] || g)));
  $('aiPlatformChecks').replaceChildren(...checks());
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
function qClass(n) { return n >= 80 ? 'good' : n >= 60 ? 'mid' : 'low'; }
function pill(status) { return el('span', 'pill s-' + status, L.status[status] || status); }
function card(c) {
  const b = el('button', 'card');
  b.type = 'button';
  const head = el('div', 'card-head');
  head.append(pill(c.status), el('span', 'lang', c.language.toUpperCase()));
  if (c.source === 'ai') head.append(el('span', 'ai-tag', '✨ AI'));
  if (c.quality) head.append(el('span', 'q-tag ' + qClass(c.quality.overall), `Puan ${c.quality.overall}`));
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
  fact('Kaynak', c.source === 'ai' ? `Yapay zekâ taslağı${c.aiMeta?.brief ? ' · brif: ' + c.aiMeta.brief : ''}` : 'Elle yazıldı');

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
  if (c.scenes?.length) parts.push(scenesBox(c.scenes));
  if (c.notes) parts.push(el('p', 'notes', 'İç not: ' + c.notes));
  if (c.aiMeta?.rounds?.length > 1) {
    const r = c.aiMeta.rounds;
    const box = el('section', 'rounds');
    box.append(el('h3', null, `AI kendini düzeltti: puan ${r.map(x => x.overall).join(' → ')}`));
    const ul = el('ul');
    r.slice(1).forEach((x, i) => x.changes.forEach(ch => ul.append(el('li', null, `Tur ${i + 1}: ${ch}`))));
    box.append(ul);
    parts.push(box);
  }
  parts.push(qualityBox(c));

  const acts = el('div', 'actions');
  const s = c.status;
  if (['draft', 'in_review', 'approved', 'scheduled', 'rejected', 'failed'].includes(s)) acts.append(actionBtn('Düzenle', 'light', () => openEditor(c)));
  if (s === 'draft' || s === 'rejected') acts.append(actionBtn('Onaya gönder', '', () => doTransition('submit')));
  if (s === 'in_review') { acts.append(actionBtn('Onayla', 'ok', openApprove), actionBtn('Reddet', 'bad', () => { $('rejectNote').value = ''; $('rejectMsg').textContent = ''; show('rejectModal'); })); }
  if (s === 'approved' || s === 'scheduled') acts.append(actionBtn(s === 'scheduled' ? 'Zamanı değiştir' : 'Takvime al', '', openSchedule));
  if (s === 'scheduled') acts.append(actionBtn('Takvimden çıkar', 'light', () => doTransition('unschedule')));
  if (['draft', 'in_review', 'approved', 'scheduled', 'rejected', 'failed'].includes(s)) acts.append(actionBtn('İptal et', 'ghost-bad', () => { if (confirm('Bu içerik iptal edilsin mi? İptal edilen içerik düzenlenemez.')) doTransition('cancel'); }));
  if (!['in_review'].includes(s)) {
    const target = Object.keys(meta.languages).find(l => l !== c.language);
    acts.append(actionBtn(`✨ AI ile ${meta.languages[target]} uyarla`, 'light', ev => aiTranslate(c, target, ev.currentTarget)));
    acts.append(actionBtn('Çeviriyi elle yaz', 'light', () => openEditor(null, c)));
  }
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

// ───── Senaryo, kalite puanı ve yapay zekâ ─────
function scenesBox(scenes) {
  const box = el('section', 'scenes');
  const total = scenes.reduce((s, x) => s + x.seconds, 0);
  box.append(el('h3', null, `Video senaryosu · ${scenes.length} sahne · ${total} sn`));
  const ol = el('ol', 'scene-list');
  scenes.forEach(s => {
    const li = el('li');
    const head = el('div', 'scene-head');
    head.append(el('span', 'scene-sec', `${s.seconds} sn`), el('strong', null, s.text || '—'));
    li.append(head);
    if (s.visual) li.append(el('p', 'scene-visual', s.visual));
    ol.append(li);
  });
  box.append(ol, el('p', 'muted small', 'Görsel ve video bu senaryodan otomatik üretilecek (sonraki adım).'));
  return box;
}
const scenesToText = scenes => (scenes || []).map(s => `${s.seconds} | ${s.text} | ${s.visual}`).join('\n');
function textToScenes(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const [sec, txt = '', ...vis] = l.split('|').map(x => x.trim());
    return { seconds: Math.min(15, Math.max(1, parseInt(sec, 10) || 3)), text: txt, visual: vis.join(' | ') };
  });
}
async function improveContent(c, btn) {
  const done = busy(btn, 'Öneriler uygulanıyor…');
  try {
    current = await api('improve', { id: c.id });
    const q = current.content.quality;
    toast(`Öneriler uygulandı. Yeni puan: ${q?.overall ?? '—'}.`);
    renderDetail();
    refresh(); refreshAiStatus();
  } catch (e) {
    done();
    toast(errorText(e));
    if (e.code === 'conflict') openDetail(c.id);
  }
}
function qualityBox(c) {
  const box = el('section', 'quality');
  const head = el('div', 'quality-head');
  head.append(el('h3', null, 'Kalite puanı'));
  const canScore = !['cancelled', 'published', 'publishing'].includes(c.status);
  const btns = el('div', 'quality-btns');
  if (canScore && c.quality && (c.quality.suggestions?.length || c.quality.risks?.length)) btns.append(actionBtn('✨ Önerileri uygula', 'ai small', ev => improveContent(c, ev.currentTarget)));
  if (canScore) btns.append(actionBtn(c.quality ? 'Yeniden puanla' : '✨ Kalite puanı al', 'light small', ev => scoreContent(c, ev.currentTarget)));
  head.append(btns);
  box.append(head);
  const q = c.quality;
  if (!q) {
    box.append(el('p', 'muted', 'Henüz puanlanmadı. Puan yalnızca öneridir; onayın yerine geçmez ve içeriği değiştirmez.'));
    return box;
  }
  const top = el('div', 'q-overall ' + qClass(q.overall));
  top.append(el('span', 'q-num', String(q.overall)), el('span', null, q.overall >= 80 ? 'Yayına hazır görünüyor' : q.overall >= 60 ? 'İyileştirilebilir' : 'Yeniden çalışılmalı'));
  box.append(top);
  L.quality.forEach(([k, label]) => {
    const item = q[k] || { score: 0, reason: '' };
    const row = el('div', 'q-row');
    const bar = el('div', 'q-bar');
    const fill = el('span', qClass(item.score));
    fill.style.width = item.score + '%';
    bar.append(fill);
    row.append(el('span', 'q-label', label), bar, el('span', 'q-val', String(item.score)));
    row.title = item.reason || '';
    box.append(row);
    if (item.reason) box.append(el('p', 'q-reason', item.reason));
  });
  if (q.summary) box.append(el('p', 'q-summary', q.summary));
  if (q.changes?.length) {
    box.append(el('h4', null, 'Son düzeltmede değişenler'));
    const ul = el('ul', 'q-sugg');
    q.changes.forEach(s => ul.append(el('li', null, s)));
    box.append(ul);
  }
  if (q.risks?.length) {
    const ul = el('ul', 'q-risks');
    q.risks.forEach(r => ul.append(el('li', null, '⚠ ' + r)));
    box.append(ul);
  }
  if (q.suggestions?.length) {
    box.append(el('h4', null, 'Öneriler'));
    const ul = el('ul', 'q-sugg');
    q.suggestions.forEach(s => ul.append(el('li', null, s)));
    box.append(ul);
  }
  box.append(el('p', 'muted small', `${fmtDate(q.at)} · v${c.version} için · ${q.model || ''}`));
  return box;
}
function busy(btn, text) {
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = text;
  return () => { btn.disabled = false; btn.textContent = old; };
}
async function scoreContent(c, btn) {
  const done = busy(btn, 'Puanlanıyor…');
  try {
    current = await api('score', { id: c.id });
    toast('Kalite puanı hazır.');
    renderDetail();
    refresh(); refreshAiStatus();
  } catch (e) {
    done();
    toast(errorText(e));
    if (e.code === 'conflict') openDetail(c.id);
  }
}
async function aiTranslate(c, target, btn) {
  const done = busy(btn, 'Uyarlanıyor…');
  try {
    current = await api('translate', { id: c.id, target });
    toast(`${meta.languages[target]} taslağı oluşturuldu.`);
    renderDetail();
    refresh(); refreshAiStatus();
  } catch (e) { done(); toast(errorText(e)); }
}
function openAi() {
  const f = $('aiForm');
  f.reset();
  f.language.value = meta.defaultLanguage;
  f.kind.value = 'reel'; f.goal.value = 'signup'; f.count.value = '2'; f.autoSubmit.checked = true;
  f.querySelectorAll('[name=platforms]').forEach(cb => { cb.checked = cb.value === 'instagram'; });
  $('briefCount').textContent = `0 / 1500`;
  $('aiMsg').textContent = aiStatus && !aiStatus.configured ? AI_ERRORS.ai_not_configured : '';
  show('aiModal');
  f.brief.focus();
}
$('aiForm').brief.addEventListener('input', e => { $('briefCount').textContent = `${e.target.value.length} / 1500`; });
$('aiForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const payload = {
    brief: f.brief.value.trim(), language: f.language.value, kind: f.kind.value, goal: f.goal.value,
    count: Number(f.count.value), tone: f.tone.value.trim(), alsoTranslate: f.alsoTranslate.checked, autoSubmit: f.autoSubmit.checked,
    platforms: [...f.querySelectorAll('[name=platforms]:checked')].map(cb => cb.value)
  };
  if (!payload.brief) { $('aiMsg').textContent = 'Brif yaz.'; return; }
  if (!payload.platforms.length) { $('aiMsg').textContent = 'En az bir platform seç.'; return; }
  $('aiMsg').textContent = 'Yapay zekâ yazıyor, puanlıyor ve gerekirse kendini düzeltiyor… (1-3 dakika sürebilir, pencereyi kapatma)';
  const done = busy($('aiSubmit'), 'Üretiliyor…');
  try {
    const res = await api('generate', payload);
    hide('aiModal');
    toast(`${res.created.length} içerik hazır${res.submitted ? ' ve onayına gönderildi' : ''}.`
      + (res.failed ? ` ${res.failed} varyant üretilemedi.` : '')
      + (res.translateError ? ' Çeviri yapılamadı: ' + (AI_ERRORS[res.translateError] || '') : ''));
    $('fStatus').value = res.submitted ? '' : 'draft';
    setView(res.submitted ? 'review' : 'list');
    await refresh(); refreshAiStatus();
  } catch (err) {
    $('aiMsg').textContent = errorText(err);
  } finally { done(); }
});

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
    f.scenes.value = scenesToText(src.scenes);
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
    mediaUrls: f.mediaUrls.value.split('\n').map(s => s.trim()).filter(Boolean), notes: f.notes.value,
    scenes: textToScenes(f.scenes.value)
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
$('aiBtn').addEventListener('click', openAi);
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
