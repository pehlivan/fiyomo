// FIYOMO Growth Engine — yapay zekâ içerik üretimi, çeviri ve kalite puanı (Faz 2).
//
// Yalnızca sunucuda çalışır. ANTHROPIC_API_KEY Vercel ortam değişkenindedir, tarayıcıya gitmez.
// Üretilen her şey TASLAK olarak kaydedilir; yapay zekâ hiçbir içeriği onaya göndermez,
// onaylamaz veya yayınlamaz. Kalite puanı yalnızca bilgidir, onayın yerine geçmez.
// Kullanıcı verisi (ad, e-posta, mesaj) modele gönderilmez.

import Anthropic from '@anthropic-ai/sdk';
import { GrowthError, LANGUAGES, KINDS, GOALS, PLATFORMS } from './content.js';

export const AI_MODEL = 'claude-opus-5-5';
const MAX_VARIANTS = 3;
const BRIEF_MAX = 1500;

let cachedClient = null;
function defaultClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  cachedClient ||= new Anthropic({ timeout: 90_000, maxRetries: 1 });
  return cachedClient;
}

// Sabit sistem istemi (önbelleğe alınabilir; içinde tarih veya değişken bilgi yok).
export const BRAND_SYSTEM = `You write social media marketing content for FIYOMO.

About FIYOMO:
- A web app (PWA) in Istanbul that helps people find someone to go to the cinema with. Users open a "plan" for a film, showtime and cinema; others send interest; matches chat and meet at the cinema.
- Tagline: "Don't Watch Alone." Promise: find your movie buddy / movie date.
- Audience: Istanbul cinema-goers in their 20s-30s, locals and internationals (expats, students) who want company for films.
- Current focus is films only (no concerts or other events).
- Tone: warm, playful, confident and safe. Friendly, never pushy, never sleazy. Friendship-first; romance only as a light, optional possibility.
- Safety angle: people meet in a public place (the cinema), can block and report, and accounts are email-verified.

Hard rules (never break them):
- Do not invent users, testimonials, numbers, statistics, venues, partnerships, prizes or events, and never present examples as real.
- Do not claim discounts, free tickets, promo codes or partnerships with any cinema chain (for example CGV, Paribu Cineverse) or film studio.
- Do not quote song lyrics or long film dialogue, and do not describe using film posters, stills or trailers (they are copyrighted). Film titles may be mentioned.
- Do not include personal data, phone numbers or links other than fiyomo.com.
- No discriminatory, sexual or unsafe content. Do not pressure people to meet strangers privately.
- Respect platform norms: Instagram caption at most 2200 characters, 3-8 relevant hashtags (never more than 30); TikTok and YouTube Shorts captions short and hook-first.

Language:
- "en": natural, idiomatic English.
- "tr": natural, idiomatic Turkish (not a literal translation), informal "sen" form.

Hashtags: return them without the "#" sign, letters, digits and underscores only.`;

const S = (props, required = Object.keys(props)) => ({ type: 'object', properties: props, required, additionalProperties: false });
const STR = { type: 'string' };
const STRS = { type: 'array', items: STR };
const POST = S({ title: STR, caption: STR, hashtags: STRS, rationale: STR });
const SCORE_ITEM = S({ score: { type: 'integer' }, reason: STR });
export const SCHEMAS = {
  generate: S({ variants: { type: 'array', items: POST } }),
  translate: S({ items: { type: 'array', items: S({ title: STR, caption: STR, hashtags: STRS }) } }),
  score: S({
    originality: SCORE_ITEM, brand_fit: SCORE_ITEM, engagement: SCORE_ITEM, goal_fit: SCORE_ITEM,
    summary: STR, suggestions: STRS, risks: STRS
  })
};

// SDK hatalarını panelin anlayacağı kodlara çevirir (mesaj metnine bakılmaz; durum ve tür kullanılır).
export function mapAiError(error) {
  if (error instanceof GrowthError) return error;
  if (error instanceof Anthropic.APIConnectionError) return new GrowthError('ai_unavailable', 503);
  if (error instanceof Anthropic.APIError) {
    if (error.status === 402 || error.type === 'billing_error') return new GrowthError('ai_credit', 402);
    if (error.status === 401 || error.status === 403) return new GrowthError('ai_key', 503);
    if (error.status === 429) return new GrowthError('ai_limit', 429);
    if (error.status === 529 || (error.status || 0) >= 500) return new GrowthError('ai_unavailable', 503);
  }
  return new GrowthError('ai_error', 502);
}

const clamp = n => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
const cleanTag = t => String(t || '').replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 60);
const cleanTags = arr => [...new Set((Array.isArray(arr) ? arr : []).map(cleanTag).filter(Boolean))].slice(0, 30);
const cut = (s, n) => String(s || '').trim().slice(0, n);

export function createAi({ client = defaultClient(), model = AI_MODEL } = {}) {
  async function callJson({ task, user, schema, effort = 'medium', maxTokens = 6000 }) {
    if (!client) throw new GrowthError('ai_not_configured', 503);
    let response;
    try {
      response = await client.beta.messages.create({
        model,
        max_tokens: maxTokens,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default', // güvenlik sınıflandırıcısı reddederse uygun modelle tekrar dener
        cache_control: { type: 'ephemeral' },
        system: BRAND_SYSTEM,
        output_config: { effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: user }]
      });
    } catch (error) {
      console.error('growth ai failed', task, error?.status, error?.type);
      throw mapAiError(error);
    }
    if (response.stop_reason === 'refusal') throw new GrowthError('ai_refused', 422);
    if (response.stop_reason === 'max_tokens') throw new GrowthError('ai_truncated', 502);
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
    let data;
    try { data = JSON.parse(text); } catch { throw new GrowthError('ai_error', 502); }
    const usage = { input: response.usage?.input_tokens || 0, output: response.usage?.output_tokens || 0 };
    return { data, usage, model: response.model || model };
  }

  // Bir brif için 1-3 taslak varyant üretir. Dönen alanlar sanitizeFields'e uygun hale getirilir.
  async function generate(input = {}) {
    const brief = typeof input.brief === 'string' ? input.brief.trim() : '';
    if (!brief || brief.length > BRIEF_MAX) throw new GrowthError('invalid', 400, 'brief');
    const language = Object.hasOwn(LANGUAGES, input.language) ? input.language : null;
    if (!language) throw new GrowthError('invalid', 400, 'language');
    const kind = KINDS.includes(input.kind) ? input.kind : null;
    if (!kind) throw new GrowthError('invalid', 400, 'kind');
    const goal = GOALS.includes(input.goal) ? input.goal : null;
    if (!goal) throw new GrowthError('invalid', 400, 'goal');
    const platforms = Array.isArray(input.platforms) ? [...new Set(input.platforms)].filter(p => PLATFORMS.includes(p)) : [];
    if (!platforms.length) throw new GrowthError('invalid', 400, 'platforms');
    const count = Math.min(MAX_VARIANTS, Math.max(1, Math.round(Number(input.count) || 1)));
    const tone = cut(input.tone, 200);

    const user = [
      `Write ${count} distinct variant(s) of one social media post.`,
      `Language: ${language} (${LANGUAGES[language]})`,
      `Format: ${kind}`,
      `Platforms: ${platforms.join(', ')}`,
      `Marketing goal: ${goal}`,
      tone ? `Tone notes: ${tone}` : '',
      '',
      'Brief from the FIYOMO team:',
      '<brief>', brief, '</brief>',
      '',
      'For each variant return: title (short internal name, max 80 chars), caption (the post text, hook first),',
      'hashtags (3-8, no "#"), rationale (one sentence in Turkish explaining the angle, for the team).',
      'Make the variants genuinely different angles, not rewordings.'
    ].filter(l => l !== '').join('\n');

    const { data, usage, model: used } = await callJson({ task: 'generate', user, schema: SCHEMAS.generate });
    const variants = (Array.isArray(data.variants) ? data.variants : []).slice(0, count).map(v => ({
      fields: {
        title: cut(v.title, 120) || 'AI taslağı', caption: cut(v.caption, 2200), hashtags: cleanTags(v.hashtags),
        language, kind, goal, platforms, mediaUrls: [], notes: cut(v.rationale ? `AI gerekçesi: ${v.rationale}` : '', 1000)
      },
      rationale: cut(v.rationale, 500)
    }));
    if (!variants.length) throw new GrowthError('ai_error', 502);
    return { variants, usage, model: used, brief: cut(brief, 500) };
  }

  // İçerikleri hedef dile uyarlar (birebir çeviri değil). items: [{title, caption, hashtags}]
  async function translate(items, target) {
    if (!Object.hasOwn(LANGUAGES, target)) throw new GrowthError('invalid', 400, 'language');
    const user = [
      `Adapt these social media posts into ${LANGUAGES[target]} (${target}). Keep the meaning, angle and length; make it sound native, not translated.`,
      'Return the same number of items in the same order. Hashtags: adapt or keep brand tags like fiyomo.',
      '<posts>', JSON.stringify(items.map(i => ({ title: i.title, caption: i.caption, hashtags: i.hashtags }))), '</posts>'
    ].join('\n');
    const { data, usage, model: used } = await callJson({ task: 'translate', user, schema: SCHEMAS.translate, effort: 'low' });
    const out = (Array.isArray(data.items) ? data.items : []).slice(0, items.length)
      .map(i => ({ title: cut(i.title, 120), caption: cut(i.caption, 2200), hashtags: cleanTags(i.hashtags) }));
    if (out.length !== items.length) throw new GrowthError('ai_error', 502);
    return { items: out, usage, model: used };
  }

  // Yayın öncesi kalite puanı: özgünlük, marka uyumu, etkileşim potansiyeli, pazarlama amacına uygunluk.
  async function score(c) {
    const user = [
      'Score this draft before publication. Be a strict, honest reviewer; 70+ means ready, below 50 means rework.',
      'Criteria (0-100 each): originality (fresh, not generic), brand_fit (FIYOMO tone and hard rules),',
      'engagement (hook, clarity, shareability on the given platforms), goal_fit (serves the marketing goal).',
      'Write reason, summary, suggestions (max 4, concrete) and risks (rule or safety problems; empty if none) in Turkish.',
      `Language: ${c.language}; format: ${c.kind}; platforms: ${(c.platforms || []).join(', ')}; goal: ${c.goal}`,
      '<draft>', JSON.stringify({ title: c.title, caption: c.caption, hashtags: c.hashtags, media_count: (c.mediaUrls || []).length }), '</draft>'
    ].join('\n');
    const { data, usage, model: used } = await callJson({ task: 'score', user, schema: SCHEMAS.score });
    const part = k => ({ score: clamp(data[k]?.score), reason: cut(data[k]?.reason, 400) });
    const q = { originality: part('originality'), brandFit: part('brand_fit'), engagement: part('engagement'), goalFit: part('goal_fit') };
    // Genel puanı modele bırakmayız; dört ölçütün ortalaması.
    const overall = Math.round((q.originality.score + q.brandFit.score + q.engagement.score + q.goalFit.score) / 4);
    return {
      quality: {
        ...q, overall, summary: cut(data.summary, 600),
        suggestions: (Array.isArray(data.suggestions) ? data.suggestions : []).slice(0, 4).map(s => cut(s, 300)).filter(Boolean),
        risks: (Array.isArray(data.risks) ? data.risks : []).slice(0, 4).map(s => cut(s, 300)).filter(Boolean),
        model: used
      },
      usage
    };
  }

  return { generate, translate, score, configured: !!client };
}

// Günlük yapay zekâ isteği sınırı (krediyi korumak için). Varsayılan 60, GROWTH_AI_DAILY_LIMIT ile değişir.
export function dailyLimit() {
  const n = Number(process.env.GROWTH_AI_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 60;
}
export function istanbulDay(ms = Date.now()) {
  return new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
}
// İstek öncesi sayaç artırılır; sınır aşılırsa istek hiç yapılmaz.
export async function reserveAiCall(db, FieldValue, { limit = dailyLimit(), now = Date.now() } = {}) {
  const ref = db.doc(`growthSettings/aiUsage_${istanbulDay(now)}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const calls = snap.exists ? snap.get('calls') || 0 : 0;
    if (calls >= limit) throw new GrowthError('ai_daily_limit', 429);
    tx.set(ref, { calls: calls + 1, day: istanbulDay(now), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  return ref;
}
export async function recordAiUsage(ref, FieldValue, usage) {
  await ref.set({ inputTokens: FieldValue.increment(usage.input || 0), outputTokens: FieldValue.increment(usage.output || 0) }, { merge: true }).catch(() => {});
}
export async function aiUsageToday(db, now = Date.now()) {
  const snap = await db.doc(`growthSettings/aiUsage_${istanbulDay(now)}`).get();
  const d = snap.exists ? snap.data() : {};
  return { calls: d.calls || 0, limit: dailyLimit(), inputTokens: d.inputTokens || 0, outputTokens: d.outputTokens || 0 };
}
