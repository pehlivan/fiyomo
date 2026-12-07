// TMDB film arama (profil favorileri için). Vercel sunucusuz fonksiyonu.
// Anahtar tarayıcıya gönderilmez: Vercel ortam değişkeni TMDB_TOKEN.
// Aynı arama Vercel CDN'inde 1 gün önbelleğe alınır.

const TMDB = 'https://api.themoviedb.org/3';

export default async function handler(req, res) {
  const token = process.env.TMDB_TOKEN;
  const q = String(req.query?.q || '').trim().slice(0, 60);
  if (!token) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'not_configured', movies: [] });
  }
  if (q.length < 2) {
    res.setHeader('Cache-Control', 'public, s-maxage=86400');
    return res.status(200).json({ movies: [] });
  }
  try {
    const url = `${TMDB}/search/movie?query=${encodeURIComponent(q)}&language=tr-TR&region=TR&include_adult=false&page=1`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`TMDB ${r.status}`);
    const data = await r.json();
    const movies = (data.results || [])
      .filter(m => m && m.id && m.title)
      .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
      .slice(0, 8)
      .map(m => ({
        id: m.id,
        title: m.title,
        year: (m.release_date || '').slice(0, 4),
        // Yalnızca yol saklanır; adres istemcide image.tmdb.org ile kurulur.
        poster: m.poster_path || ''
      }));
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json({ source: 'TMDB', movies });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'upstream', movies: [] });
  }
}
