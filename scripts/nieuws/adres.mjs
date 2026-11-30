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

export async function zoekAdres(lat, lon, ophalen = fetch) {
  const r = await ophalen(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=nl&lat=${Number(lat).toFixed(6)}&lon=${Number(lon).toFixed(6)}`, {
    headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
  return adresUit(await r.json());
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
     ORDER BY (lat - $1) ^ 2 + ((lon - $2) * 0.6) ^ 2 LIMIT $3`,
    [midden.lat, midden.lon, max],
  );
  let n = 0;
  for (const r of rows) {
    try {
      const adres = await zoekAdres(r.lat, r.lon, ophalen);
      await db.query(`UPDATE nz_verkeer SET adres = $2, adres_at = now(), wegen=ARRAY(SELECT DISTINCT w FROM unnest(wegen || $3::text[]) AS w ORDER BY w) WHERE id = $1`, [r.id, adres, wegNummers(adres)]);
      n++;
    } catch {
      break; // bij een fout (of begrenzing) deze ronde stoppen
    }
    await wacht(1100);
  }
  return n;
}
