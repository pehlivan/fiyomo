// FIYOMO Growth Engine Faz 3 — Instagram yayını (Instagram API, Unified Login / sistem kullanıcısı anahtarı).
//
// Belgeler (Aralık 2026): graph.facebook.com, v27.0. Akış: medya kapsayıcısı oluştur → durumu FINISHED
// olana kadar bekle → media_publish. Görseller JPEG ve 4:5 – 1.91:1; Reel MP4/H.264, 3 sn – 15 dk.
// AI ile üretilen içerikte `is_ai_generated=true` gönderilir (kaydırmalıda yalnızca ana kapsayıcıda).
// Bu modül KENDİ BAŞINA YAYIN YAPMAZ: çağıran taraf önce store.beginPublish (onay kapısı) çağırır.

import { GrowthError } from './content.js';

export const GRAPH = 'https://graph.facebook.com/v27.0';
export const IG_USER_ID = process.env.INSTAGRAM_USER_ID || '17841461716311913'; // fiyomoapp
const CAPTION_MAX = 2200;
const HASHTAG_MAX = 30;

export function buildCaption(c) {
  const tags = (c.hashtags || []).slice(0, HASHTAG_MAX).map(t => '#' + t).join(' ');
  const text = [c.caption || '', tags].filter(Boolean).join('\n\n');
  if (text.length > CAPTION_MAX) throw new GrowthError('invalid', 400, 'caption');
  return text;
}

const isVideoUrl = u => /\.mp4(\?|$)/i.test(u);

// Hangi Instagram biçimiyle yayınlanacağını medya ve içerik türünden belirler.
export function planPost(c) {
  const media = c.mediaUrls || [];
  if (!media.length) throw new GrowthError('no_media', 409);
  const videos = media.filter(isVideoUrl);
  if (c.kind === 'story') {
    if (media.length !== 1) throw new GrowthError('invalid', 400, 'mediaUrls');
    return { type: 'STORIES', url: media[0], video: videos.length === 1 };
  }
  if (videos.length) {
    if (media.length !== 1) throw new GrowthError('invalid', 400, 'mediaUrls');
    return { type: 'REELS', url: media[0], video: true };
  }
  if (media.length === 1) return { type: 'IMAGE', url: media[0] };
  return { type: 'CAROUSEL', urls: media.slice(0, 10) };
}

function mapIgError(status, err) {
  const code = err?.code;
  if (status === 401 || code === 190) return new GrowthError('ig_token', 502);
  if (code === 10 || code === 200 || /permission/i.test(err?.message || '')) return new GrowthError('ig_permission', 502);
  if (code === 4 || code === 9 || code === 32 || code === 613 || status === 429) return new GrowthError('ig_limit', 503);
  if (status >= 500) return new GrowthError('ig_unavailable', 503);
  return new GrowthError('ig_error', 502);
}

export function createInstagram({ token = process.env.INSTAGRAM_ACCESS_TOKEN, userId = IG_USER_ID, fetchImpl = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), pollMs = 5000, maxPolls = 48 } = {}) {
  async function call(method, path, params = {}) {
    const url = new URL(GRAPH + path);
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v != null) (method === 'GET' ? url.searchParams : body).set(k, String(v));
    let res;
    try {
      res = await fetchImpl(url, { method, headers: { Authorization: `Bearer ${token}`, ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: method === 'POST' ? body : undefined });
    } catch { throw new GrowthError('ig_unavailable', 503); }
    let json = {};
    try { json = await res.json(); } catch { /* boş yanıt */ }
    if (!res.ok || json.error) {
      const e = mapIgError(res.status, json.error);
      e.detail = (json.error?.message || '').slice(0, 300);
      throw e;
    }
    return json;
  }

  async function waitReady(containerId) {
    for (let i = 0; i < maxPolls; i++) {
      const { status_code: s } = await call('GET', `/${containerId}`, { fields: 'status_code' });
      if (s === 'FINISHED' || s === 'PUBLISHED') return;
      if (s === 'ERROR' || s === 'EXPIRED') { const e = new GrowthError('ig_media', 422); e.detail = `container ${s}`; throw e; }
      await sleep(pollMs);
    }
    const e = new GrowthError('ig_timeout', 504); e.detail = 'container not ready'; throw e;
  }

  // Onaylı içeriği yayınlar ve { mediaId, permalink, type, aiLabel } döner.
  async function publish(c, { aiLabel = true } = {}) {
    if (!token) throw new GrowthError('ig_not_configured', 503);
    const plan = planPost(c);
    const caption = buildCaption(c);
    const ai = aiLabel ? 'true' : undefined;
    let creationId;
    if (plan.type === 'IMAGE') {
      ({ id: creationId } = await call('POST', `/${userId}/media`, { image_url: plan.url, caption, is_ai_generated: ai }));
    } else if (plan.type === 'REELS') {
      ({ id: creationId } = await call('POST', `/${userId}/media`, { media_type: 'REELS', video_url: plan.url, caption, share_to_feed: 'true', is_ai_generated: ai }));
    } else if (plan.type === 'STORIES') {
      ({ id: creationId } = await call('POST', `/${userId}/media`, { media_type: 'STORIES', [plan.video ? 'video_url' : 'image_url']: plan.url, is_ai_generated: ai }));
    } else {
      const children = [];
      for (const u of plan.urls) children.push((await call('POST', `/${userId}/media`, { image_url: u, is_carousel_item: 'true' })).id);
      for (const id of children) await waitReady(id);
      ({ id: creationId } = await call('POST', `/${userId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption, is_ai_generated: ai }));
    }
    await waitReady(creationId);
    const { id: mediaId } = await call('POST', `/${userId}/media_publish`, { creation_id: creationId });
    let permalink = null;
    try { ({ permalink = null } = await call('GET', `/${mediaId}`, { fields: 'permalink' })); } catch { /* bağlantı alınamadıysa yayın yine de başarılıdır */ }
    return { mediaId, permalink, type: plan.type, aiLabel: !!ai };
  }

  async function account() {
    if (!token) return { configured: false };
    try {
      const a = await call('GET', `/${userId}`, { fields: 'username' });
      return { configured: true, ok: true, username: a.username };
    } catch (e) {
      return { configured: true, ok: false, error: e.code };
    }
  }

  return { publish, account, configured: !!token };
}
