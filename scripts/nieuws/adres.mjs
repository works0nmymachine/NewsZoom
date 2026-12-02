// Straat en plaats bij coördinaten via OpenStreetMap Nominatim (reverse geocoding). Volgt het gebruiksbeleid:
// herkenbare user-agent, hooguit één verzoek per seconde, resultaat blijvend bewaard (nooit twee keer vragen).
import { wegNummers } from '../../src/lib/verkeer-groepen.mjs';
const UA = 'NewsZoom/0.5 (https://newszoom.craftstudio.work; hobbyproject)';

/** "Hoofdstraat, Zwijndrecht" of "A10, Amsterdam"; leeg als er niets bruikbaars is. */
export function adresUit(j) {
  const a = j?.address ?? {};
  const weg = a.road ?? a.pedestrian ?? a.cycleway ?? a.footway ?? a.path ?? a.bridge ?? a.tunnel ?? null;
  const plaats = a.city ?? a.town ?? a.village ?? a.municipality ?? a.suburb ?? null;
  return [weg, plaats].filter(Boolean).join(', ').slice(0, 200);
}

/** Wegnummers uit het OSM-veld ref ("A27", "N200;N201", "A 9"). */
export function wegenUitRef(j) {
  const ref = String(j?.namedetails?.ref ?? j?.extratags?.ref ?? '');
  return [...new Set(ref.split(/[;,/]/).map((x) => x.replace(/\s+/g, '').toUpperCase()).filter((x) => /^[ANS]\d{1,3}$/.test(x)))];
}

/** Straat en plaats, plus het wegnummer als OpenStreetMap dat kent (snelwegen, N-wegen). */
export async function zoekAdresEnWeg(lat, lon, ophalen = fetch) {
  const r = await ophalen(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&namedetails=1&accept-language=nl&lat=${Number(lat).toFixed(6)}&lon=${Number(lon).toFixed(6)}`, {
    headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
  const j = await r.json();
  const adres = adresUit(j);
  return { adres, wegen: [...new Set([...wegenUitRef(j), ...wegNummers(adres)])] };
}

export async function zoekAdres(lat, lon, ophalen = fetch) {
  return (await zoekAdresEnWeg(lat, lon, ophalen)).adres;
}

const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Vult adressen aan voor lopende meldingen zonder adres, dichtstbij het gebied eerst, met een pauze van ruim
 * een seconde per verzoek. Begrensd per ronde, zodat het rustig bijloopt.
 */
export async function adressenAanvullen(db, { max = 20, midden = { lat: 52.3676, lon: 4.9041 }, ophalen = fetch } = {}) {
  const { rows } = await db.query(
    `SELECT id, lat, lon FROM nz_verkeer
     WHERE adres_at IS NULL AND lat IS NOT NULL AND lon IS NOT NULL AND opgeheven_at IS NULL AND (eind_at IS NULL OR eind_at > now())
     ORDER BY (koers IS NULL), (lat - $1) ^ 2 + ((lon - $2) * 0.6) ^ 2 LIMIT $3`, // met rijrichting eerst: dan wordt ook de weg bekend
    [midden.lat, midden.lon, max],
  );
  let n = 0;
  for (const r of rows) {
    try {
      const { adres, wegen } = await zoekAdresEnWeg(r.lat, r.lon, ophalen);
      // osm_wegen blijft bewaard; bij elke synchronisatie worden ze weer bij de wegen van de bron gevoegd.
      await db.query(`UPDATE nz_verkeer SET adres = $2, osm_wegen = $3, adres_at = now(), wegen=ARRAY(SELECT DISTINCT w FROM unnest(wegen || $3::text[]) AS w ORDER BY w) WHERE id = $1`, [r.id, adres, wegen]);
      n++;
    } catch {
      break; // bij een fout (of begrenzing) deze ronde stoppen
    }
    await wacht(1100);
  }
  return n;
}
