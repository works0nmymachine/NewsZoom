// Haalt dagelijkse slotkoersen op en schrijft data/mvp/koersen.json (of naar de database via de worker).
// Bronnen zonder API-sleutel: Nasdaq (Amerikaanse aandelen, indices), Yahoo Finance (onofficieel: indices wereldwijd,
// Europese noteringen) en CoinGecko (crypto).
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; NewsZoom/0.1)', accept: 'application/json' };
const iso = (d) => d.toISOString().slice(0, 10);

export async function nasdaq(symbool, assetclass, dagen = 200) {
  const tot = new Date();
  const van = new Date(tot.getTime() - dagen * 86400000);
  const url = `https://api.nasdaq.com/api/quote/${symbool}/historical?assetclass=${assetclass}&fromdate=${iso(van)}&todate=${iso(tot)}&limit=9999`;
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Nasdaq ${symbool}: HTTP ${r.status}`);
  const rows = (await r.json())?.data?.tradesTable?.rows ?? [];
  return rows.map((x) => {
    const [m, d, j] = x.date.split('/');
    return { datum: `${j}-${m}-${d}`, slot: Number(String(x.close).replace(/[$,]/g, '')) };
  }).filter((k) => Number.isFinite(k.slot)).sort((a, b) => a.datum.localeCompare(b.datum));
}

export async function coingecko(id, dagen = 200) {
  const url = `https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=${dagen}&interval=daily`;
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`CoinGecko ${id}: HTTP ${r.status}`);
  const per = new Map();
  for (const [ms, prijs] of (await r.json()).prices ?? []) per.set(iso(new Date(ms)), Math.round(prijs * 100) / 100);
  // CoinGecko geeft per dag de koers om 00:00 UTC; dat is de "slot" van de vorige dag. Laatste punt = nu.
  return [...per].map(([datum, slot]) => ({ datum, slot })).sort((a, b) => a.datum.localeCompare(b.datum));
}

/**
 * Yahoo Finance (onofficieel, zonder sleutel): indices wereldwijd en Europese noteringen in eigen valuta.
 * De datum is de handelsdag in de tijdzone van de beurs.
 */
export async function yahoo(symbool, dagen = 200) {
  const bereik = dagen > 370 ? '2y' : dagen > 190 ? '1y' : dagen > 95 ? '6mo' : '3mo';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbool)}?range=${bereik}&interval=1d`;
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsZoom/0.5)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Yahoo ${symbool}: HTTP ${r.status}`);
  const res = (await r.json())?.chart?.result?.[0];
  if (!res) throw new Error(`Yahoo ${symbool}: geen gegevens`);
  const tz = res.meta?.exchangeTimezoneName ?? 'UTC';
  const dagFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
  const slot = res.indicators?.quote?.[0]?.close ?? [];
  const per = new Map();
  (res.timestamp ?? []).forEach((t, n) => { if (Number.isFinite(slot[n])) per.set(dagFmt.format(new Date(t * 1000)), Math.round(slot[n] * 100) / 100); });
  return [...per].map(([datum, s]) => ({ datum, slot: s })).sort((a, b) => a.datum.localeCompare(b.datum));
}

/** Valuta en beurs van een Yahoo-symbool (voor het toevoegen van een instrument). */
export async function yahooInfo(symbool) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbool)}?range=5d&interval=1d`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsZoom/0.5)' }, signal: AbortSignal.timeout(15000) });
  const m = (await r.json())?.chart?.result?.[0]?.meta ?? {};
  return { valuta: m.currency ?? null, beurs: m.fullExchangeName ?? null, tijdzone: m.exchangeTimezoneName ?? null };
}

export const REEKSEN = [
  { id: 'nvda', bron: 'Nasdaq', haal: () => nasdaq('NVDA', 'stocks') },
  { id: 'ndx', bron: 'Nasdaq', haal: () => nasdaq('NDX', 'index') },
  { id: 'btc', bron: 'CoinGecko', haal: () => coingecko('bitcoin') },
  // Marktbeeld: Verenigde Staten en Europa.
  { id: 'spx', bron: 'Yahoo Finance', haal: () => yahoo('^GSPC') },
  { id: 'comp', bron: 'Nasdaq', haal: () => nasdaq('COMP', 'index') },
  { id: 'sox', bron: 'Nasdaq', haal: () => nasdaq('SOX', 'index') },
  { id: 'aex', bron: 'Yahoo Finance', haal: () => yahoo('^AEX') },
  { id: 'dax', bron: 'Yahoo Finance', haal: () => yahoo('^GDAXI') },
  { id: 'cac', bron: 'Yahoo Finance', haal: () => yahoo('^FCHI') },
  { id: 'sx5e', bron: 'Yahoo Finance', haal: () => yahoo('^STOXX50E') },
  { id: 'ftse', bron: 'Yahoo Finance', haal: () => yahoo('^FTSE') },
];

const ASSET = { aandeel: 'stocks', etf: 'etf', index: 'index' };

/** Koersen van een zelf toegevoegd instrument (rij uit nz_instrumenten). */
export function haalInstrument(i, dagen = 200) {
  if (i.bron === 'coingecko') return coingecko(i.bron_id, dagen);
  if (i.bron === 'yahoo') return yahoo(i.bron_id, dagen);
  return nasdaq(i.bron_id, ASSET[i.soort] ?? 'stocks', dagen);
}

/** Zoek aandelen, ETF's en indices (Nasdaq) en crypto (CoinGecko). Zonder sleutel; alleen namen en symbolen. */
export async function zoekInstrumenten(q) {
  const term = String(q ?? '').trim().slice(0, 40);
  if (term.length < 2) return [];
  const uit = [];
  const SOORT = { EQUITY: 'aandeel', ETF: 'etf', INDEX: 'index' };
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(term)}&quotesCount=12&newsCount=0`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsZoom/0.5)' }, signal: AbortSignal.timeout(10000) });
    for (const d of (await r.json())?.quotes ?? []) {
      const soort = SOORT[d.quoteType];
      if (soort && d.symbol) uit.push({ bron: 'yahoo', bron_id: d.symbol, ticker: d.symbol, naam: d.longname || d.shortname || d.symbol, soort, beurs: d.exchDisp || null });
    }
  } catch { /* bron tijdelijk weg */ }
  if (!uit.length) {
    // Terugval: Nasdaq (alleen Amerikaanse noteringen).
    try {
      const r = await fetch(`https://api.nasdaq.com/api/autocomplete/slookup/10?search=${encodeURIComponent(term)}`, { headers: UA, signal: AbortSignal.timeout(10000) });
      for (const d of (await r.json())?.data ?? []) {
        const soort = d.asset === 'STOCKS' ? 'aandeel' : d.asset === 'ETF' ? 'etf' : d.asset === 'INDEX' ? 'index' : null;
        if (soort) uit.push({ bron: 'nasdaq', bron_id: d.symbol, ticker: d.symbol, naam: d.name, soort, beurs: d.exchange || null });
      }
    } catch { /* bron tijdelijk weg */ }
  }
  try {
    const r = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(term)}`, { headers: UA, signal: AbortSignal.timeout(10000) });
    // Alleen munten met een marktwaarde-rang: geen tokens die aandelen nabootsen ("Apple xStock").
    for (const c of ((await r.json())?.coins ?? []).filter((c) => c.market_cap_rank != null && c.market_cap_rank <= 500).slice(0, 4)) {
      uit.push({ bron: 'coingecko', bron_id: c.id, ticker: String(c.symbol).toUpperCase(), naam: c.name, soort: 'crypto', beurs: null });
    }
  } catch { /* bron tijdelijk weg */ }
  return uit.slice(0, 16);
}

/** Korte naam voor koppen en zoeken: zonder rechtsvorm en aandelensoort ("ASML Holding N.V. New York Registry Shares" → "ASML"). */
export function korteNaam(naam) {
  const n = String(naam).replace(/\s+(Holding|Holdings|Inc\.?|Corp(oration)?\.?|N\.V\.|plc|Ltd\.?|S\.A\.|SE|AG|Co\.|Company|Group|Class [A-C]|Common Stock|Ordinary Shares|American Depositary Shares|New York Registry Shares|ADS|Units?)\b.*$/i, '').trim();
  return (n || String(naam)).slice(0, 80);
}

export async function haalAlles() {
  const uit = { opgehaald: new Date().toISOString(), reeksen: {} };
  for (const r of REEKSEN) {
    try {
      uit.reeksen[r.id] = { bron: r.bron, koersen: await r.haal() };
    } catch (e) {
      uit.reeksen[r.id] = { bron: r.bron, fout: String(e.message ?? e), koersen: [] };
    }
  }
  return uit;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const uit = await haalAlles();
  const doel = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'mvp', 'koersen.json');
  await writeFile(doel, JSON.stringify(uit, null, 1) + '\n');
  for (const [id, r] of Object.entries(uit.reeksen)) console.log(id, r.koersen.length, r.koersen.at(-1), r.fout ?? '');
}
