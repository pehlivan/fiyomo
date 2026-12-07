// Türkiye'de vizyondaki filmler (TMDB). Vercel sunucusuz fonksiyonu.
// TMDB anahtarı tarayıcıya gönderilmez: Vercel ortam değişkeni TMDB_TOKEN
// (TMDB "API Read Access Token") içinde durur.
// Yanıt Vercel CDN'inde 6 saat önbelleğe alınır; TMDB'ye günde birkaç istek gider.

const TMDB = 'https://api.themoviedb.org/3';

async function tmdb(path, token) {
  const r = await fetch(`${TMDB}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
  });
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  return r.json();
}

export default async function handler(req, res) {
  const token = process.env.TMDB_TOKEN;
  if (!token) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'not_configured', movies: [] });
  }
  try {
    // 1. sayfa zorunlu (hatalı anahtar boş listeyi önbelleğe almasın); 2-3 isteğe bağlı.
    const pages = await Promise.all([1, 2, 3].map(p => {
      const req = tmdb(`/movie/now_playing?region=TR&language=tr-TR&page=${p}`, token);
      return p === 1 ? req : req.catch(() => ({ results: [] }));
    }));
    const seen = new Set();
    const movies = pages.flatMap(p => p.results || [])
      .filter(m => m && m.id && m.title && !seen.has(m.id) && seen.add(m.id))
      .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
      .map(m => ({
        id: m.id,
        title: m.title,
        originalTitle: m.original_title && m.original_title !== m.title ? m.original_title : '',
        year: (m.release_date || '').slice(0, 4),
        poster: m.poster_path ? `https://image.tmdb.org/t/p/w342${m.poster_path}` : ''
      }));
    res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
    return res.status(200).json({ source: 'TMDB', region: 'TR', movies });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'upstream', movies: [] });
  }
}
