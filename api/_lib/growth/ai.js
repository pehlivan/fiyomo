// FIYOMO Growth Engine — yapay zekâ içerik üretimi, senaryo, kendini düzeltme, çeviri ve kalite puanı.
//
// Yalnızca sunucuda çalışır. ANTHROPIC_API_KEY Vercel ortam değişkenindedir, tarayıcıya gitmez.
// Yapay zekâ içerik yazar, puanlar ve kendi eleştirisine göre düzeltir; en iyi sürümü onaya
// GÖNDEREBİLİR ama hiçbir içeriği onaylamaz veya yayınlamaz. Onay her zaman yöneticidedir.
// Kullanıcı verisi (ad, e-posta, mesaj) modele gönderilmez.

import Anthropic from '@anthropic-ai/sdk';
import { GrowthError, LANGUAGES, KINDS, GOALS, PLATFORMS } from './content.js';

export const AI_MODEL = 'claude-opus-5-5';
const MAX_VARIANTS = 3;
const BRIEF_MAX = 1500;

let cachedClient = null;
function defaultClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  cachedClient ||= new Anthropic({ timeout: 120_000, maxRetries: 1 });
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
- The only slogan is exactly "Don't Watch Alone." (keep it in English in every language). Never invent other slogans or taglines such as "Find your movie friend".
- The meeting place is always the cinema (lobby, foyer, the seats, inside the venue right after the film). Never suggest moving the meetup elsewhere (cafe, bar, home, a walk).
- Links in Instagram, TikTok and YouTube Shorts captions are not clickable: the call to action is "link in bio" (Turkish: "profildeki linkten"), never a bare URL as the main CTA.
- End every caption with one short question that invites comments.
- Hashtags must be specific and relevant (for example istanbulsinema, sinemasever, filmgecesi, istanbul, the film title); avoid generic ones like newfriends, love, instagood.

Writing style:
- Hook first: the first line must stop the scroll on its own.
- Keep Reels/Shorts/TikTok captions short (about 2-5 short lines before the question and hashtags).
- Internal titles are plain and short (what the post is about), with no labels such as "Hook:" and no "|" separators.

Video posts (reel, short, video, story): also write a scene-by-scene script of 3-5 scenes, 2-5 seconds each (8-20 seconds in total). Each scene has on-screen text (very short, about 8 words at most, in the post language) and a visual description in English for an image generator: an original, photorealistic scene with fictional adult characters (no real or famous people, no film posters, stills, logos or trademarks), Istanbul cinema atmosphere, vertical 9:16 framing. The last scene carries the FIYOMO call to action and "Don't Watch Alone.". For other formats return an empty scene list.

Language:
- "en": natural, idiomatic English.
- "tr": natural, idiomatic Turkish (not a literal translation), informal "sen" form.

Hashtags: return them without the "#" sign, letters, digits and underscores only.`;

const S = (props, required = Object.keys(props)) => ({ type: 'object', properties: props, required, additionalProperties: false });
const STR = { type: 'string' };
const STRS = { type: 'array', items: STR };
const SCENES = { type: 'array', items: S({ seconds: { type: 'integer' }, text: STR, visual: STR }) };
const POST = S({ title: STR, caption: STR, hashtags: STRS, scenes: SCENES, rationale: STR });
const SCORE_ITEM = S({ score: { type: 'integer' }, reason: STR });
export const SCHEMAS = {
  generate: S({ variants: { type: 'array', items: POST } }),
  improve: S({ title: STR, caption: STR, hashtags: STRS, scenes: SCENES, changes: STRS }),
  translate: S({ items: { type: 'array', items: S({ title: STR, caption: STR, hashtags: STRS, scenes: SCENES }) } }),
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
const VIDEO_KINDS = new Set(['reel', 'short', 'video', 'story']);
export const isVideo = kind => VIDEO_KINDS.has(kind);
const CRITERIA = ['originality', 'brandFit', 'engagement', 'goalFit'];

// Model çıktısındaki sahneleri sanitizeFields sınırlarına uydurur.
export function cleanScenes(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, 8).map(s => ({
    seconds: Math.min(15, Math.max(1, Math.round(Number(s?.seconds) || 3))),
    text: cut(s?.text, 150), visual: cut(s?.visual, 400)
  })).filter(s => s.text || s.visual);
}

export function createAi({ client = defaultClient(), model = AI_MODEL } = {}) {
  async function callJson({ task, user, schema, effort = 'medium', maxTokens = 8000 }) {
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
      `Format: ${kind}${isVideo(kind) ? ' (video: include the scene-by-scene script)' : ' (not a video: return an empty scene list)'}`,
      `Platforms: ${platforms.join(', ')}`,
      `Marketing goal: ${goal}`,
      tone ? `Tone notes: ${tone}` : '',
      '',
      'Brief from the FIYOMO team:',
      '<brief>', brief, '</brief>',
      '',
      'For each variant return: title (plain short internal name, max 80 chars), caption (hook first, ends with a comment question),',
      'hashtags (3-8, specific, no "#"), scenes, rationale (one sentence in Turkish explaining the angle, for the team).',
      'Make the variants genuinely different angles, not rewordings.'
    ].filter(l => l !== '').join('\n');

    const { data, usage, model: used } = await callJson({ task: 'generate', user, schema: SCHEMAS.generate, maxTokens: 12000 });
    const variants = (Array.isArray(data.variants) ? data.variants : []).slice(0, count).map(v => ({
      fields: {
        title: cut(v.title, 120) || 'AI taslağı', caption: cut(v.caption, 2200), hashtags: cleanTags(v.hashtags),
        scenes: isVideo(kind) ? cleanScenes(v.scenes) : [],
        language, kind, goal, platforms, mediaUrls: [], notes: cut(v.rationale ? `AI gerekçesi: ${v.rationale}` : '', 1000)
      },
      rationale: cut(v.rationale, 500)
    }));
    if (!variants.length) throw new GrowthError('ai_error', 502);
    return { variants, usage, model: used, brief: cut(brief, 500) };
  }

  // Kalite puanının önerilerini ve risklerini uygulayarak taslağı yeniden yazar.
  async function improve(c, quality) {
    const weakest = CRITERIA.map(k => ({ criterion: k, ...(quality[k] || {}) })).sort((a, b) => (a.score || 0) - (b.score || 0)).slice(0, 2);
    const user = [
      'Rewrite this draft so that it fixes every risk and applies every suggestion from the review below, while keeping its core angle.',
      'Follow all hard rules and the writing style. Keep the same language, format, platforms and goal.',
      isVideo(c.kind) ? 'Images/video will be generated automatically from the scene script, so do not add notes about missing media; improve the script instead.' : '',
      'Return the full improved post plus "changes": 2-5 short points in Turkish describing what you changed.',
      `Language: ${c.language}; format: ${c.kind}; platforms: ${(c.platforms || []).join(', ')}; goal: ${c.goal}`,
      '<draft>', JSON.stringify({ title: c.title, caption: c.caption, hashtags: c.hashtags, scenes: c.scenes || [] }), '</draft>',
      '<review>', JSON.stringify({ overall: quality.overall, summary: quality.summary, suggestions: quality.suggestions, risks: quality.risks, weakest }), '</review>'
    ].filter(Boolean).join('\n');
    const { data, usage, model: used } = await callJson({ task: 'improve', user, schema: SCHEMAS.improve, maxTokens: 10000 });
    return {
      fields: {
        title: cut(data.title, 120) || c.title, caption: cut(data.caption, 2200), hashtags: cleanTags(data.hashtags),
        scenes: isVideo(c.kind) ? cleanScenes(data.scenes) : []
      },
      changes: (Array.isArray(data.changes) ? data.changes : []).slice(0, 5).map(s => cut(s, 200)).filter(Boolean),
      usage, model: used
    };
  }

  // İçerikleri hedef dile uyarlar (birebir çeviri değil). items: [{title, caption, hashtags, scenes, kind}]
  async function translate(items, target) {
    if (!Object.hasOwn(LANGUAGES, target)) throw new GrowthError('invalid', 400, 'language');
    const user = [
      `Adapt these social media posts into ${LANGUAGES[target]} (${target}). Keep the meaning, angle and length; make it sound native, not translated.`,
      'Return the same number of items in the same order. Hashtags: adapt or keep brand tags like fiyomo.',
      'Scenes: translate the on-screen text only; keep seconds and the English visual descriptions unchanged.',
      '<posts>', JSON.stringify(items.map(i => ({ title: i.title, caption: i.caption, hashtags: i.hashtags, scenes: i.scenes || [] }))), '</posts>'
    ].join('\n');
    const { data, usage, model: used } = await callJson({ task: 'translate', user, schema: SCHEMAS.translate, effort: 'low', maxTokens: 12000 });
    const out = (Array.isArray(data.items) ? data.items : []).slice(0, items.length)
      .map((i, n) => ({
        title: cut(i.title, 120), caption: cut(i.caption, 2200), hashtags: cleanTags(i.hashtags),
        scenes: isVideo(items[n].kind) ? cleanScenes(i.scenes) : []
      }));
    if (out.length !== items.length) throw new GrowthError('ai_error', 502);
    return { items: out, usage, model: used };
  }

  // Yayın öncesi kalite puanı: özgünlük, marka uyumu, etkileşim potansiyeli, pazarlama amacına uygunluk.
  async function score(c) {
    const user = [
      'Score this draft before publication. Be a strict, honest reviewer; 80+ means ready to publish, below 50 means rework.',
      'Criteria (0-100 each): originality (fresh, not generic), brand_fit (FIYOMO tone, hard rules and writing style),',
      'engagement (hook, clarity, comment question, shareability on the given platforms), goal_fit (serves the marketing goal).',
      isVideo(c.kind) ? 'Images/video are generated automatically later from the scene script: judge the script and on-screen texts, do not penalize missing media.' : '',
      'Write reason, summary, suggestions (max 4, concrete) and risks (rule or safety problems; empty if none) in Turkish.',
      `Language: ${c.language}; format: ${c.kind}; platforms: ${(c.platforms || []).join(', ')}; goal: ${c.goal}`,
      '<draft>', JSON.stringify({ title: c.title, caption: c.caption, hashtags: c.hashtags, scenes: c.scenes || [], media_count: (c.mediaUrls || []).length }), '</draft>'
    ].filter(Boolean).join('\n');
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

  return { generate, improve, translate, score, configured: !!client };
}

// Kendini düzelten döngü ayarları: hedef puan ve en fazla düzeltme turu.
export const TARGET_SCORE = 80;
export const MAX_IMPROVE_ROUNDS = 2;

// Günlük yapay zekâ isteği sınırı (krediyi korumak için). Varsayılan 150, GROWTH_AI_DAILY_LIMIT ile değişir.
export function dailyLimit() {
  const n = Number(process.env.GROWTH_AI_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 150;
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
