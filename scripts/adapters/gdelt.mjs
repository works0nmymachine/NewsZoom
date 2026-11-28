// GDELT DOC 2.0 als brede ontdekstroom: welke artikelen zijn er verschenen (metadata, geen volledige tekst).
// Adaptercontract: haal(checkpoint, instellingen, { ophalen, nu }) → { artikelen, checkpoint, info }.
// Begrensd: één venster per ronde, maximaal `batch` artikelen, en een dagquotum. Hervat vanaf het checkpoint.
import { canoniekeUrl, domeinVan } from '../nieuws/normaliseer.mjs';

export const STANDAARD = {
  query: 'sourcelang:dutch',      // GDELT-zoekvraag; bv. 'sourcecountry:NL' of '(sourcelang:dutch OR sourcecountry:BE)'
  batch: 75,                       // maxrecords per verzoek (GDELT max 250)
  venster_minuten: 60,
  max_per_dag: 1500,
  talen: ['nl', 'en'],             // na normalisatie; andere talen worden overgeslagen
};

const TAAL = { dutch: 'nl', english: 'en', german: 'de', french: 'fr', spanish: 'es' };

const stempel = (d) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);

/** GDELT-tijd '20261128T101500Z' → ISO. */
export function gdeltTijd(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})Z?$/.exec(String(s ?? ''));
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
}

export function bouwUrl({ query, van, tot, batch }) {
  const p = new URLSearchParams({
    query, mode: 'ArtList', format: 'json', maxrecords: String(Math.min(250, batch)), sort: 'DateAsc',
    startdatetime: stempel(van), enddatetime: stempel(tot),
  });
  return `https://api.gdeltproject.org/api/v2/doc/doc?${p}`;
}

/** Zet een GDELT-antwoord om naar het gemeenschappelijke artikelformaat. Onbruikbare regels vallen weg. */
export function normaliseer(json, { talen = STANDAARD.talen } = {}) {
  const uit = [];
  for (const a of Array.isArray(json?.articles) ? json.articles : []) {
    const url = canoniekeUrl(a.url);
    const gepubliceerd = gdeltTijd(a.seendate);
    const titel = String(a.title ?? '').replace(/\s+/g, ' ').trim();
    const taal = TAAL[String(a.language ?? '').toLowerCase()] ?? null;
    if (!url || !gepubliceerd || titel.length < 8 || (taal && talen.length && !talen.includes(taal))) continue;
    uit.push({
      adapter: 'gdelt', extern_id: url, url: a.url, canonieke_url: url, domein: domeinVan(url), titel: titel.slice(0, 500), samenvatting: '',
      gepubliceerd, taal, land: a.sourcecountry || null, afbeelding: /^https:\/\//.test(a.socialimage ?? '') ? a.socialimage.slice(0, 1000) : null,
    });
  }
  return uit;
}

/**
 * Eén begrensde ronde. Checkpoint { tot, dag, aantal }: het volgende venster begint bij `tot`.
 * Is de batch vol, dan schuift het checkpoint alleen tot het laatst geziene artikel (niets overslaan).
 */
export async function haal(checkpoint, instellingen, { ophalen, nu = new Date() }) {
  const inst = { ...STANDAARD, ...instellingen };
  const dag = nu.toISOString().slice(0, 10);
  const vandaag = checkpoint?.dag === dag ? checkpoint.aantal ?? 0 : 0;
  if (vandaag >= inst.max_per_dag) return { artikelen: [], checkpoint: { ...checkpoint, dag, aantal: vandaag }, info: 'dagquotum bereikt' };
  const van = checkpoint?.tot ? new Date(checkpoint.tot) : new Date(nu.getTime() - inst.venster_minuten * 60_000);
  const tot = new Date(Math.min(nu.getTime() - 5 * 60_000, van.getTime() + inst.venster_minuten * 60_000));
  if (tot <= van) return { artikelen: [], checkpoint: { ...checkpoint, dag, aantal: vandaag }, info: 'venster nog niet verstreken' };
  const batch = Math.min(inst.batch, inst.max_per_dag - vandaag);
  const r = await ophalen(bouwUrl({ query: inst.query, van, tot, batch }));
  if (r.status !== 200) throw new Error(`GDELT HTTP ${r.status}`);
  let json;
  try { json = JSON.parse(r.body || '{}'); } catch { throw new Error(`GDELT gaf geen JSON: ${String(r.body).slice(0, 120)}`); }
  const ruw = Array.isArray(json.articles) ? json.articles : [];
  const artikelen = normaliseer(json, inst);
  const vol = ruw.length >= batch;
  const laatste = ruw.map((a) => gdeltTijd(a.seendate)).filter(Boolean).sort().at(-1);
  const nieuwTot = vol && laatste && new Date(laatste) > van ? laatste : tot.toISOString();
  return { artikelen, checkpoint: { tot: nieuwTot, dag, aantal: vandaag + artikelen.length }, info: `${ruw.length} gevonden${vol ? ' (batch vol)' : ''}` };
}
