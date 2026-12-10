// FIYOMO Growth stüdyosu: AI sahne görsellerinden yayınlanacak son medyayı TARAYICIDA hazırlar.
// - Gönderi / kaydırmalı: 1080×1350 (4:5) JPEG kareler, ekran yazısı ve FIYOMO imzasıyla.
// - Reel / Shorts / Hikâye / Video: 720×1280 (9:16) MP4; sahneler yavaş yakınlaşma ve geçişle oynar.
// Sunucuda video işleme yoktur (ücretsiz, hızlı). Kayıt gerçek zamanlıdır: sekme açık kalmalıdır.

export const VIDEO_KINDS = new Set(['reel', 'short', 'video', 'story']);
const BRAND = { coral: '#ff5a5f', night: '#14142b', cream: '#fff6ec' };
const FONT = () => getComputedStyle(document.body).fontFamily || 'sans-serif';

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image_load'));
    img.src = url;
  });
}

function wrap(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxWidth && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines.slice(0, 5);
}

// Tek kare: görseli kaplayacak şekilde ölçekler, alt kısma okunaklı yazı ve marka imzası ekler.
export function drawFrame(ctx, img, W, H, text, { zoom = 1, alpha = 1, last = false } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const s = Math.max(W / img.width, H / img.height) * zoom;
  const w = img.width * s, h = img.height * s;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  const g = ctx.createLinearGradient(0, H * 0.45, 0, H);
  g.addColorStop(0, 'rgba(20,20,43,0)');
  g.addColorStop(1, 'rgba(20,20,43,0.82)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H * 0.45, W, H * 0.55);

  const u = W / 1080;
  ctx.font = `800 ${Math.round(34 * u)}px ${FONT()}`;
  ctx.fillStyle = BRAND.cream;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8 * u;
  ctx.fillText('FIYOMO', 48 * u, 48 * u);

  if (text) {
    const size = Math.round((last ? 78 : 66) * u);
    ctx.font = `800 ${size}px ${FONT()}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const lines = wrap(ctx, text, W - 140 * u);
    const lh = size * 1.18;
    let y = H - 150 * u - (lines.length - 1) * lh;
    for (const l of lines) { ctx.fillStyle = '#fff'; ctx.fillText(l, W / 2, y); y += lh; }
    if (last) {
      ctx.font = `700 ${Math.round(34 * u)}px ${FONT()}`;
      ctx.fillStyle = BRAND.coral;
      ctx.fillText('fiyomo.com', W / 2, H - 80 * u);
    }
  }
  ctx.restore();
}

const toBlob = (canvas, type, q) => new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('encode'))), type, q));

// Gönderi: ilk sahne tek kare; kaydırmalı: her sahne bir kare (en fazla 10).
export async function renderStills(content, assets) {
  const scenes = content.scenes?.length ? content.scenes : [{ text: content.title }];
  const picks = content.kind === 'carousel' ? assets.slice(0, 10) : assets.slice(0, 1);
  const out = [];
  for (const a of picks) {
    const img = await loadImage(a.url);
    const canvas = document.createElement('canvas');
    canvas.width = 1080; canvas.height = 1350;
    const isLast = content.kind === 'carousel' && a === picks[picks.length - 1];
    drawFrame(canvas.getContext('2d'), img, 1080, 1350, scenes[a.scene]?.text || '', { last: isLast });
    out.push(await toBlob(canvas, 'image/jpeg', 0.86));
  }
  return out;
}

export function reelSupport() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  return ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4']
    .find(t => MediaRecorder.isTypeSupported(t)) || null;
}

// Reel: sahneler sırayla, yavaş yakınlaşma ve 0,4 sn geçişle. Instagram için sessiz ses izi eklenir.
export async function renderReel(content, assets, { onProgress = () => {}, bitrate = 1200000 } = {}) {
  const mime = reelSupport();
  if (!mime) throw new Error('reel_unsupported');
  const scenes = content.scenes?.length ? content.scenes : [{ seconds: 5, text: content.title }];
  const imgs = [];
  for (const a of assets) imgs[a.scene] = await loadImage(a.url);
  const seq = scenes.map((s, i) => ({ img: imgs[i], text: s.text, ms: Math.max(1500, s.seconds * 1000) })).filter(x => x.img);
  if (!seq.length) throw new Error('no_assets');
  const total = Math.max(3000, seq.reduce((t, x) => t + x.ms, 0));

  const W = 720, H = 1280, FADE = 400;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  const ac = new AudioContext();
  const osc = ac.createOscillator(); const gain = ac.createGain(); gain.gain.value = 0;
  const dest = ac.createMediaStreamDestination();
  osc.connect(gain).connect(dest); osc.start();
  dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));

  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 64000 });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise(r => { rec.onstop = r; });

  const frameAt = t => {
    let acc = 0;
    for (let i = 0; i < seq.length; i++) {
      const x = seq[i];
      if (t < acc + x.ms || i === seq.length - 1) {
        const local = Math.min(1, (t - acc) / x.ms);
        ctx.fillStyle = BRAND.night; ctx.fillRect(0, 0, W, H);
        drawFrame(ctx, x.img, W, H, x.text, { zoom: 1 + 0.08 * local, last: i === seq.length - 1 });
        const left = acc + x.ms - t;
        if (left < FADE && i < seq.length - 1) drawFrame(ctx, seq[i + 1].img, W, H, seq[i + 1].text, { zoom: 1, alpha: 1 - left / FADE });
        return;
      }
      acc += x.ms;
    }
  };

  frameAt(0);
  rec.start(500);
  const t0 = performance.now();
  await new Promise(resolve => {
    const tick = () => {
      const t = performance.now() - t0;
      frameAt(Math.min(t, total - 1));
      onProgress(Math.min(1, t / total));
      if (t >= total) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await done;
  osc.stop(); ac.close();
  return new Blob(chunks, { type: 'video/mp4' });
}

export const blobToBase64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(new Error('read'));
  r.readAsDataURL(blob);
});
