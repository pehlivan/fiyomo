// Istanbul'daki sinemaları OpenStreetMap'ten (Overpass API) çekip
// public/data/istanbul-cinemas.json dosyasına yazar.
// Uygulama artık her açılışta Overpass'a istek atmaz; bu dosyayı okur.
// Güncellemek için: node scripts/fetch-osm-cinemas.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];
const BBOX = '40.82,28.55,41.22,29.40';
const QUERY = `[out:json][timeout:60];(node["amenity"="cinema"](${BBOX});way["amenity"="cinema"](${BBOX});relation["amenity"="cinema"](${BBOX}););out center tags;`;

async function fetchFrom(url) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': 'fiyomo-build-script' },
    body: 'data=' + encodeURIComponent(QUERY)
  });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.json();
}

let data = null;
for (const url of ENDPOINTS) {
  try { data = await fetchFrom(url); console.log('OK', url); break; }
  catch (e) { console.warn('Başarısız:', e.message); }
}
if (!data) { console.error('Hiçbir Overpass sunucusuna ulaşılamadı.'); process.exit(1); }

const cinemas = (data.elements || []).map(el => {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  const name = (el.tags?.name || el.tags?.['name:tr'] || el.tags?.['name:en'] || '').trim();
  if (!lat || !lon || !name) return null;
  // Paribu Cineverse salonları uygulamada elle doğrulanmış listeden gelir.
  if (/paribu|cineverse/i.test(name)) return null;
  // OSM'de sinema diye işaretlenmiş ama sinema olmayan / adı bozuk kayıtlar.
  if (/helikopter|simülasyon|fly ?ride|[“”"\/]/i.test(name)) return null;
  return {
    id: `osm-${el.type}-${el.id}`,
    name,
    district: el.tags?.['addr:district'] || el.tags?.['addr:suburb'] || '',
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5
  };
}).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'tr'));

const out = resolve(import.meta.dirname, '..', 'public', 'data', 'istanbul-cinemas.json');
await mkdir(resolve(out, '..'), { recursive: true });
await writeFile(out, JSON.stringify({
  source: 'OpenStreetMap contributors (ODbL)',
  fetchedAt: new Date().toISOString().slice(0, 10),
  cinemas
}, null, 1) + '\n');
console.log(`${cinemas.length} sinema yazıldı -> ${out}`);
